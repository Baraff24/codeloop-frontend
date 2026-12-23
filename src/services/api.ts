import { defaultMockBackend, MockApiError } from './mockBackend.ts';
import { cleanTitle } from '../utils/exerciseText.ts';
import {
  EventKind,
  SessionStatus,
  type ApiErrorPayload,
  type Attempt,
  type AuthResponse,
  type ClosedSessionResponse,
  type CreateTelemetryEventRequest,
  type EventAcceptance,
  type Exercise,
  type ExerciseQueryParams,
  type LatencyModeKey,
  type LearningEventDetail,
  type ProgressEntry,
  type ProgressResponse,
  type Session,
  type SimulationSnapshot,
  type SubmitAttemptRequest,
  type SubmitAttemptResponse,
  type User,
} from '../types/index.ts';

export const USE_MOCK = import.meta.env?.VITE_USE_MOCK === 'true';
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

interface DjangoExercise extends Omit<Exercise, 'options' | 'is_active'> {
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
  status: number;
  data: ApiErrorPayload | null;

  constructor(status: number, message: string, data: ApiErrorPayload | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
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
  { method = 'GET', body, signal, token, csrf }: RequestOptions = {}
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
        : 'Unable to read the server response. Check your connection and retry.'
    );
  }

  if (!response.ok) {
    const payload = data && typeof data === 'object' && !Array.isArray(data)
      ? data as ApiErrorPayload
      : null;
    const message = errorMessage(data);
    throw new ApiError(
      response.status,
      message || (response.status >= 500
        ? 'The API is unavailable. Check that the backend is running and retry.'
        : `Request failed with status ${response.status}.`),
      payload
    );
  }

  if (response.status !== 204 && data === undefined) {
    throw new ApiError(response.status, 'Expected a JSON response from the API. Check the proxy configuration.');
  }
  return { data: data as T, status: response.status };
}

function withCookieLock<T>(callback: () => Promise<T>): Promise<T> {
  const operation = pendingCookieOperation.then(() =>
    typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('codeloop-jwt-cookie', callback)
      : callback()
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
  }).finally(() => { refreshInFlight = null; });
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
  return {
    ...exercise,
    title: cleanTitle(exercise.title),
    options: options.map(({ id, text }) => ({ id, label: text })),
  };
}

function runMock<T>(fn: () => T, delayMs = 90): Promise<T> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (error) {
        reject(error instanceof MockApiError
          ? new ApiError(error.status, error.message, error.data)
          : error);
      }
    }, delayMs);
  });
}

function toAuthResponse({ user }: BrowserTokens): AuthResponse {
  const { pk, ...details } = user;
  return { user: { ...details, id: String(pk) }, profile: null };
}

export async function register({ username, email, password, confirmPassword }: {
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

// Public endpoints: no token and no refresh, since an expired token in the header is refused.
export async function requestPasswordReset(email: string): Promise<void> {
  await request('/auth/password-reset/', { method: 'POST', body: { email } });
}

export async function confirmPasswordReset({ uid, token, password1, password2 }: {
  uid: string;
  token: string;
  password1: string;
  password2: string;
}): Promise<void> {
  await request(`/auth/password-reset-confirm/${encodeURIComponent(uid)}/${encodeURIComponent(token)}/`, {
    method: 'POST',
    body: { uid, token, new_password1: password1, new_password2: password2 },
  });
}

/** Sorts a failed reset request into the places the pages show it. */
export function passwordResetProblem(error: unknown) {
  const data = error instanceof ApiError && error.status === 400 ? error.data : null;
  const text = (value: unknown) => Array.isArray(value) ? value.join(' ') : '';
  const problem = {
    invalidLink: Boolean(data?.token || data?.uid),
    email: text(data?.email),
    password1: text(data?.new_password1),
    password2: text(data?.new_password2),
    form: '',
  };
  if (!problem.invalidLink && !problem.email && !problem.password1 && !problem.password2) {
    problem.form = error instanceof Error ? error.message : 'Something went wrong. Please retry.';
  }
  return problem;
}

export async function login(identifier: string, password: string): Promise<AuthResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.login({ username: identifier, password }), 140);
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

/** The 409 of a session that ended elsewhere, not the one of a reused idempotency key. */
export function isSessionClosed(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && /session is closed/i.test(error.message);
}

/** A 401 means there was no sign-in left to end. */
export async function logout(): Promise<void> {
  if (USE_MOCK) {
    await runMock(() => defaultMockBackend.logout(), 80);
    return;
  }
  await withCookieLock(async () => {
    try {
      await postWithCookie<void>('/auth/jwt/logout/');
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    browserTokens = null;
    csrfToken = null;
  });
}

/**
 * Ends whatever sign-in this browser holds, without holding up the page for long.
 * False when one may be left.
 */
export function signOutQuietly(waitMs = 2_000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, waitMs, false);
    void logout()
      .then(() => true, () => false)
      .then((signedOut) => {
        clearTimeout(timer);
        resolve(signedOut);
      });
  });
}

export async function getMe(): Promise<AuthResponse | null> {
  if (USE_MOCK) {
    try {
      return await runMock(() => defaultMockBackend.getMe(), 60);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  }
  const tokens = browserTokens ?? await refreshTokens();
  return tokens ? toAuthResponse(tokens) : null;
}

export async function getProgress(): Promise<ProgressResponse> {
  if (USE_MOCK) return runMock(() => defaultMockBackend.getProgress(), 70);

  const path = '/gamification/me/progress/';
  const first = await get<Page<ProgressEntry> & { total_xp: number }>(path);
  const progress = await collectPages(first, path);
  return {
    total_xp: first.total_xp,
    completed_exercise_ids: [...new Set(progress.map((entry) => entry.exercise_id))],
    progress,
  };
}

export async function getExercises({
  topic = '',
  difficulty = '',
}: ExerciseQueryParams = {}): Promise<Exercise[]> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getExercises({ topic, difficulty }), 70);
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
  if (USE_MOCK) return null;

  const path = '/learning/sessions/';
  const first = await get<Page<Session>>(path);
  return first.results.find((session) => session.status === SessionStatus.ACTIVE)
    ?? (await collectPages(first, path)).find((session) => session.status === SessionStatus.ACTIVE)
    ?? null;
}

export async function createSession(): Promise<Session> {
  if (USE_MOCK) return runMock(() => defaultMockBackend.createSession(), 100);
  return (await post<Session>('/learning/sessions/', {})).data;
}

/** Real API only: the demo keeps no session to read back. */
export function getSession(sessionId: string): Promise<Session> {
  return get<Session>(`/learning/sessions/${encodeURIComponent(sessionId)}/`);
}

export async function getNextExercise(sessionId: string): Promise<{ difficulty: number; exercise: Exercise | null }> {
  const result = await get<{ difficulty: number; exercise: DjangoExercise | null }>(
    `/learning/sessions/${encodeURIComponent(sessionId)}/next-exercise/`
  );
  return { difficulty: result.difficulty, exercise: result.exercise ? toExercise(result.exercise) : null };
}

export async function closeSession(sessionId: string): Promise<ClosedDjangoSession | ClosedSessionResponse> {
  if (USE_MOCK) return runMock(() => defaultMockBackend.closeSession(sessionId), 100);
  return (await post<ClosedDjangoSession>(`/learning/sessions/${encodeURIComponent(sessionId)}/close/`)).data;
}

export async function submitAttempt({
  answer,
  ...ids
}: SubmitAttemptRequest): Promise<SubmitAttemptResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.submitAttempt({ ...ids, answer }), 160);
  }
  const { data, status } = await post<DjangoAttempt>('/learning/attempts/', { ...ids, answer });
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
  if (USE_MOCK) return runMock(() => defaultMockBackend.createTelemetryEvent(event), 120);
  return (await post<EventAcceptance>('/telemetry/events/', event)).data;
}

export function getTelemetryEvent(eventId: string, signal?: AbortSignal): Promise<LearningEventDetail> {
  if (USE_MOCK) return runMock(() => defaultMockBackend.getTelemetryEvent(eventId), 60);
  return get<LearningEventDetail>(`/telemetry/events/${encodeURIComponent(eventId)}/`, signal);
}

export async function getSessionEvents(
  sessionId: string,
  exerciseId?: string,
  signal?: AbortSignal
): Promise<LearningEventDetail[]> {
  const path = '/telemetry/events/';
  const params = new URLSearchParams({ session_id: sessionId });
  if (exerciseId) params.set('exercise_id', exerciseId);
  const first = await get<Page<LearningEventDetail>>(`${path}?${params}`, signal);
  return collectPages(first, path, signal);
}

export function setMockLatencyMode(mode: LatencyModeKey): LatencyModeKey | null {
  return USE_MOCK ? defaultMockBackend.setLatencyMode(mode) : null;
}

export function fastForwardMockCooldown(sessionId?: string | null): boolean {
  return USE_MOCK && defaultMockBackend.fastForwardCooldown(sessionId);
}

export function getMockSimulationSnapshot(activeSessionId: string | null = null): SimulationSnapshot | null {
  return USE_MOCK ? defaultMockBackend.getSimulationSnapshot(activeSessionId) : null;
}

export { LATENCY_MODES } from '../types/index.ts';
