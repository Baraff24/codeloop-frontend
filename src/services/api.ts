import {
  EventKind,
  SessionStatus,
  type ApiErrorPayload,
  type Attempt,
  type AttemptAnswer,
  type AuthResponse,
  type NextExercise,
  type CreateTelemetryEventRequest,
  type EventAcceptance,
  type Exercise,
  type ExerciseQueryParams,
  type LearningEventDetail,
  type ProgressEntry,
  type ProgressResponse,
  type Session,
  type SubmitAttemptRequest,
  type SubmitAttemptResponse,
  type User,
} from '../types/index.ts';

export const USE_MOCK = import.meta.env?.DEV === true && import.meta.env?.VITE_USE_MOCK === 'true';
export async function simulation() {
  if (!USE_MOCK) throw new Error('Development simulator disabled');
  return (await import('./mockBackend.ts')).defaultMockBackend;
}
const API_BASE = '/api/v1';
export const AUTH_EXPIRED_EVENT = 'codeloop:auth-expired';

interface BrowserTokens {
  access: string;
  session_id: string;
  user: Omit<User, 'id'> & { pk: number };
}

let browserTokens: BrowserTokens | null = null;
let csrfToken: string | null = null;
let refreshInFlight: Promise<BrowserTokens | null> | null = null;
let pendingCookieOperation: Promise<unknown> = Promise.resolve();

interface Page<T> {
  next: string | null;
  results: T[];
}

interface DjangoExercise extends Omit<Exercise, 'options' | 'code_snippet' | 'slots' | 'is_active'> {
  options: { id: string; text: string }[];
}

interface DjangoAttempt extends Attempt {
  first_completion: boolean;
  xp_awarded: number;
  event_id: string;
}

interface ClosedDjangoSession extends Session {
  session_xp_earned: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: ApiErrorPayload | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function errorMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value || undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const message = errorMessage(item);
      if (message) return message;
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const details = value as ApiErrorPayload;
    const messages = [details.detail, details.message, details.error, details.non_field_errors];
    for (const item of [...messages, ...Object.values(details)]) {
      const message = errorMessage(item);
      if (message) return message;
    }
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
  token?: string;
  csrf?: string;
}

async function request<T>(
  path: string,
  { method = 'GET', body, signal, token, csrf }: RequestOptions = {},
): Promise<{ data: T; status: number }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (csrf) headers['X-CSRFToken'] = csrf;

  const timeout = AbortSignal.timeout(10_000);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.headers.get('content-type')?.includes('application/json')) {
      data = await response.json();
    }
  } catch {
    throw new ApiError(
      0,
      timeout.aborted
        ? 'The server took too long to respond. Please retry.'
        : 'Unable to read the server response. Check your connection and retry.',
    );
  }

  if (!response.ok) {
    const payload =
      data && typeof data === 'object' && !Array.isArray(data) ? (data as ApiErrorPayload) : null;
    const message = errorMessage(data);
    throw new ApiError(
      response.status,
      message ||
        (response.status >= 500
          ? 'The API is unavailable. Check that the backend is running and retry.'
          : `Request failed with status ${response.status}.`),
      payload,
    );
  }

  if (response.status !== 204 && data === undefined) {
    throw new ApiError(
      response.status,
      'Expected a JSON response from the API. Check the proxy configuration.',
    );
  }
  return { data: data as T, status: response.status };
}

function withCookieLock<T>(callback: () => Promise<T>): Promise<T> {
  const operation = pendingCookieOperation.then(() =>
    typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('codeloop-jwt-cookie', callback)
      : callback(),
  );
  pendingCookieOperation = operation.catch(() => undefined);
  return operation;
}

async function readCsrfToken(): Promise<string> {
  const { data } = await request<{ csrf_token: string }>('/auth/jwt/csrf/');
  return data.csrf_token;
}

async function postWithCookie<T>(path: string, body?: unknown) {
  csrfToken ??= await readCsrfToken();
  try {
    return await request<T>(path, { method: 'POST', body, csrf: csrfToken });
  } catch (error) {
    // Another tab may have rotated the CSRF cookie during login.
    if (!(error instanceof ApiError) || error.status !== 403 || error.data) throw error;
    csrfToken = await readCsrfToken();
    return request<T>(path, { method: 'POST', body, csrf: csrfToken });
  }
}

function expireSignIn() {
  const hadTokens = browserTokens !== null;
  browserTokens = null;
  if (hadTokens && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
}

function refreshTokens(): Promise<BrowserTokens | null> {
  if (refreshInFlight) return refreshInFlight;

  const expectedSession = browserTokens?.session_id;
  refreshInFlight = withCookieLock(async () => {
    if (browserTokens?.session_id !== expectedSession) return null;
    try {
      const { data } = await postWithCookie<BrowserTokens>('/auth/jwt/refresh/');
      // A stale tab must never retry its requests against a different browser login.
      if (!data.session_id || (expectedSession && expectedSession !== data.session_id)) {
        expireSignIn();
        return null;
      }
      browserTokens = data;
      return data;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      expireSignIn();
      return null;
    }
  }).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function authorizedRequest<T>(path: string, options: RequestOptions = {}) {
  const original = browserTokens;
  if (!original) throw new ApiError(401, 'Sign in to continue.');

  let result: { data: T; status: number };
  try {
    result = await request<T>(path, { ...options, token: original.access });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || options.signal?.aborted) throw error;
    const current = browserTokens;
    if (!current || current.session_id !== original.session_id) throw error;
    const refreshed = original.access === current.access ? await refreshTokens() : current;
    if (!refreshed || refreshed.session_id !== original.session_id) throw error;
    result = await request<T>(path, { ...options, token: refreshed.access });
  }

  if (browserTokens?.session_id !== original.session_id) {
    throw new ApiError(401, 'Your sign-in has changed.');
  }
  return result;
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await authorizedRequest<T>(path, { signal })).data;
}

function post<T>(path: string, body?: unknown) {
  return authorizedRequest<T>(path, { method: 'POST', body });
}

async function collectPages<T>(first: Page<T>, pathname: string, signal?: AbortSignal): Promise<T[]> {
  const results = [...first.results];
  const visited = new Set<string>();
  let next = first.next;
  while (next) {
    const nextUrl = new URL(next, `${window.location.origin}${API_BASE}${pathname}`);
    const path = nextUrl.pathname + nextUrl.search;
    // Django can supply absolute URLs. Keep requests on the browser's API origin and resource.
    if (nextUrl.pathname !== `${API_BASE}${pathname}` || visited.has(path)) {
      throw new ApiError(0, 'The API returned an invalid pagination link.');
    }
    visited.add(path);
    const page = await get<Page<T>>(path.slice(API_BASE.length), signal);
    results.push(...page.results);
    next = page.next;
  }
  return results;
}

function toExercise({ options, ...exercise }: DjangoExercise): Exercise {
  return { ...exercise, options: options.map(({ id, text }) => ({ id, label: text })) };
}

function toAuthResponse({ user }: BrowserTokens): AuthResponse {
  const { pk, ...details } = user;
  return { user: { ...details, id: String(pk) }, profile: null };
}

export async function requestPasswordReset(email: string): Promise<void> {
  await request('/auth/password-reset/', { method: 'POST', body: { email: email.trim() } });
}

export async function register({
  username,
  email,
  password,
  confirmPassword,
}: {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<void> {
  await request('/auth/registration/', {
    method: 'POST',
    body: { username, email, password1: password, password2: confirmPassword },
  });
}

export async function login(identifier: string, password: string): Promise<AuthResponse> {
  if (USE_MOCK) {
    return (await simulation()).login();
  }
  return withCookieLock(async () => {
    const { data } = await postWithCookie<BrowserTokens>('/auth/jwt/login/', {
      email: identifier,
      password,
    });
    if (!data.session_id) {
      throw new ApiError(502, 'The API did not return a sign-in session.');
    }
    browserTokens = data;
    return toAuthResponse(data);
  });
}

export async function logout(): Promise<void> {
  if (USE_MOCK) {
    (await simulation()).logout();
    return;
  }
  await withCookieLock(async () => {
    await postWithCookie<void>('/auth/jwt/logout/');
    browserTokens = null;
    csrfToken = null;
  });
}

export async function getMe(): Promise<AuthResponse | null> {
  if (USE_MOCK) return (await simulation()).getMe();
  const tokens = browserTokens ?? (await refreshTokens());
  return tokens ? toAuthResponse(tokens) : null;
}

export async function getProgress(): Promise<ProgressResponse> {
  if (USE_MOCK) return (await simulation()).getProgress();

  const path = '/gamification/me/progress/';
  const first = await get<Page<ProgressEntry> & { total_xp: number }>(path);
  const progress = await collectPages(first, path);
  return {
    total_xp: first.total_xp,
    completed_exercise_ids: [...new Set(progress.map((entry) => entry.exercise_id))],
    progress,
  };
}

export async function getExercises({ topic = '', difficulty = '' }: ExerciseQueryParams = {}): Promise<
  Exercise[]
> {
  if (USE_MOCK) {
    return (await simulation()).getExercises({ topic, difficulty });
  }
  const path = '/learning/exercises/';
  const params = new URLSearchParams();
  if (topic) params.set('topic', topic);
  if (difficulty !== '') params.set('difficulty', String(difficulty));
  const query = params.size ? `?${params}` : '';
  const first = await get<Page<DjangoExercise>>(`${path}${query}`);
  return (await collectPages(first, path)).map(toExercise);
}

export async function getActiveSession(): Promise<Session | null> {
  if (USE_MOCK) return (await simulation()).getActiveSession();

  const path = '/learning/sessions/';
  const first = await get<Page<Session>>(path);
  return (
    first.results.find((session) => session.status === SessionStatus.ACTIVE) ??
    (await collectPages(first, path)).find((session) => session.status === SessionStatus.ACTIVE) ??
    null
  );
}

export async function createSession(topic = '', starting_exercise_id?: string): Promise<Session> {
  if (USE_MOCK) return (await simulation()).createSession(topic, starting_exercise_id);
  return (await post<Session>('/learning/sessions/', { topic, starting_exercise_id })).data;
}

export async function getSession(id: string, signal?: AbortSignal): Promise<Session> {
  if (USE_MOCK) return (await simulation()).getSession(id);
  return get<Session>('/learning/sessions/' + encodeURIComponent(id) + '/', signal);
}

export async function getNextExercise(sessionId: string, current?: string): Promise<NextExercise> {
  if (USE_MOCK) return (await simulation()).next(sessionId, current);
  const suffix = current ? '?current_exercise_id=' + encodeURIComponent(current) : '';
  const data = await get<{
    difficulty: number;
    exercise: DjangoExercise | null;
    alternatives?: DjangoExercise[];
    reason_code: string;
  }>('/learning/sessions/' + encodeURIComponent(sessionId) + '/next-exercise/' + suffix);
  return {
    ...data,
    exercise: data.exercise ? toExercise(data.exercise) : null,
    alternatives: (data.alternatives ?? []).map(toExercise),
  };
}

export async function respond(id: string, choice: 'ACCEPT' | 'DECLINE'): Promise<Session> {
  if (USE_MOCK) return (await simulation()).respond(id, choice);
  return (await post<Session>('/adaptation/decisions/' + encodeURIComponent(id) + '/respond/', { choice }))
    .data;
}

export async function chooseLevel(id: string, difficulty: number): Promise<Session> {
  if (USE_MOCK) return (await simulation()).chooseLevel(id, difficulty);
  return (await post<Session>('/learning/sessions/' + encodeURIComponent(id) + '/level/', { difficulty }))
    .data;
}

export async function closeSession(id: string): Promise<ClosedDjangoSession> {
  if (USE_MOCK) return (await simulation()).closeSession(id);
  return (await post<ClosedDjangoSession>('/learning/sessions/' + encodeURIComponent(id) + '/close/')).data;
}

export async function submitAttempt({
  answer,
  ...ids
}: SubmitAttemptRequest<AttemptAnswer | string>): Promise<SubmitAttemptResponse> {
  const value = typeof answer === 'string' ? answer : answer.selected_option_id;
  if (USE_MOCK) return (await simulation()).submitAttempt({ ...ids, answer: value });
  const { data, status } = await post<DjangoAttempt>('/learning/attempts/', { ...ids, answer: value });
  return {
    attempt: data,
    first_completion: data.first_completion,
    xp_awarded: data.xp_awarded,
    event: { id: data.event_id },
    idempotent_replay: status === 200,
  };
}

export async function createTelemetryEvent({
  kind = EventKind.HINT_REQUESTED,
  payload = {},
  ...ids
}: CreateTelemetryEventRequest): Promise<EventAcceptance> {
  const event = { ...ids, kind, payload };
  if (USE_MOCK) return (await simulation()).createTelemetryEvent(event);
  return (await post<EventAcceptance>('/telemetry/events/', event)).data;
}

export async function getSessionEvents(
  sessionId: string,
  exerciseId?: string,
  signal?: AbortSignal,
): Promise<LearningEventDetail[]> {
  if (USE_MOCK) return (await simulation()).events(sessionId, exerciseId);
  const path = '/telemetry/events/';
  const params = new URLSearchParams({ session_id: sessionId });
  if (exerciseId) params.set('exercise_id', exerciseId);
  const first = await get<Page<LearningEventDetail>>(`${path}?${params}`, signal);
  return collectPages(first, path, signal);
}
