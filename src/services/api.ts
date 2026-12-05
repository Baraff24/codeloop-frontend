import { defaultMockBackend, MockApiError } from './mockBackend.ts';
import {
  EventKind,
  SessionStatus,
  type ApiErrorPayload,
  type Attempt,
  type AttemptAnswer,
  type AuthResponse,
  type ClosedSessionResponse,
  type CreateTelemetryEventRequest,
  type EventAcceptance,
  type Exercise,
  type ExerciseQueryParams,
  type LatencyModeKey,
  type LearningEventDetail,
  type LoginCredentials,
  type ProgressEntry,
  type ProgressResponse,
  type Session,
  type SimulationSnapshot,
  type SubmitAttemptRequest,
  type SubmitAttemptResponse,
} from '../types/index.ts';

export const USE_MOCK = import.meta.env?.VITE_USE_MOCK === 'true';
const API_BASE = '/api/v1';
let csrfToken: string | null = null;

interface BrowserSession {
  authenticated: boolean;
  csrf_token: string;
}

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

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: ApiErrorPayload | null = null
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
}

async function request<T>(
  path: string,
  { method = 'GET', body, signal }: RequestOptions = {}
): Promise<{ data: T; status: number }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method === 'POST' && csrfToken) headers['X-CSRFToken'] = csrfToken;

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

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await request<T>(path, { signal })).data;
}

async function getBrowserSession(): Promise<BrowserSession> {
  const session = await get<BrowserSession>('/auth/session/');
  csrfToken = session.csrf_token;
  return session;
}

async function post<T>(path: string, body?: unknown) {
  try {
    return await request<T>(path, { method: 'POST', body });
  } catch (error) {
    // Django rejected this write before processing it. A new tab may have rotated the token.
    if (!(error instanceof ApiError) || error.status !== 403 || !/^CSRF Failed:/i.test(error.message)) {
      throw error;
    }
    await getBrowserSession();
    return request<T>(path, { method: 'POST', body });
  }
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

export async function login({ username, password }: LoginCredentials): Promise<AuthResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.login({ username, password }), 140);
  }
  await getBrowserSession();
  const credentials = username.includes('@') ? { email: username, password } : { username, password };
  const { data } = await post<BrowserSession>('/auth/session/login/', credentials);
  csrfToken = data.csrf_token;
  return { user: null, profile: null };
}

export async function logout(): Promise<void> {
  if (USE_MOCK) {
    await runMock(() => defaultMockBackend.logout(), 80);
    return;
  }
  await post<void>('/auth/session/logout/');
  csrfToken = null;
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
  const session = await getBrowserSession();
  return session.authenticated ? { user: null, profile: null } : null;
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

export async function getNextExercise(sessionId: string): Promise<{ difficulty: number; exercise: Exercise | null }> {
  const result = await get<{ difficulty: number; exercise: DjangoExercise | null }>(
    `/learning/sessions/${encodeURIComponent(sessionId)}/next-exercise/`
  );
  return { difficulty: result.difficulty, exercise: result.exercise ? toExercise(result.exercise) : null };
}

export async function closeSession(sessionId: string): Promise<Session | ClosedSessionResponse> {
  if (USE_MOCK) return runMock(() => defaultMockBackend.closeSession(sessionId), 100);
  return (await post<Session>(`/learning/sessions/${encodeURIComponent(sessionId)}/close/`)).data;
}

export async function submitAttempt({
  answer,
  ...ids
}: SubmitAttemptRequest<AttemptAnswer | string>): Promise<SubmitAttemptResponse> {
  if (USE_MOCK && typeof answer !== 'string') {
    return runMock(() => defaultMockBackend.submitAttempt({ ...ids, answer }), 160);
  }
  if (typeof answer !== 'string' && 'slots' in answer) {
    throw new ApiError(400, 'Enter the answer as Python text.');
  }
  const value = typeof answer === 'string' ? answer : answer.selected_option_id;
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
