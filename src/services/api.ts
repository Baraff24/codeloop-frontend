import { defaultMockBackend, MockApiError } from './mockBackend.ts';
import {
  AdaptationAction,
  AttemptOutcome,
  EventKind,
  EventSource,
  EventStatus,
  ExerciseKind,
  LATENCY_MODES,
  SessionStatus,
  type ApiErrorPayload,
  type AuthResponse,
  type ClosedSessionResponse,
  type CreateTelemetryEventRequest,
  type Exercise,
  type ExerciseQueryParams,
  type LatencyModeKey,
  type LearningEventDetail,
  type LearningEventSummary,
  type LoginCredentials,
  type LogoutResponse,
  type ProgressResponse,
  type Session,
  type SimulationSnapshot,
  type SubmitAttemptRequest,
  type SubmitAttemptResponse,
} from '../types/index.ts';

/**
 * Single network switch:
 * - true: runs against the stateful in-memory mock engine (mockBackend.ts)
 * - false: calls the real Django REST Framework backend under /api/v1/
 */
export const USE_MOCK = true;

const API_BASE = '/api/v1';

export {
  LATENCY_MODES,
  ExerciseKind,
  SessionStatus,
  AttemptOutcome,
  EventKind,
  EventSource,
  EventStatus,
  AdaptationAction,
};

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

export function getCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const cookies = document.cookie.split(';');
  for (let i = 0; i < cookies.length; i += 1) {
    const cookie = cookies[i].trim();
    if (cookie.startsWith(`${name}=`)) {
      return decodeURIComponent(cookie.slice(name.length + 1));
    }
  }
  return null;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
  body?: unknown;
}

function isErrorPayload(value: unknown): value is ApiErrorPayload {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function request<T>(path: string, { method = 'GET', body = null }: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken;
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the server. Check your connection and retry.');
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = (await response.json()) as unknown;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errorPayload = isErrorPayload(data) ? data : null;
    const detail =
      (typeof errorPayload?.detail === 'string' && errorPayload.detail) ||
      (typeof errorPayload?.message === 'string' && errorPayload.message) ||
      (typeof errorPayload?.error === 'string' && errorPayload.error) ||
      `Request failed with status ${response.status}.`;
    throw new ApiError(response.status, detail, errorPayload);
  }

  return data as T;
}

function runMock<T>(fn: () => T, delayMs = 90): Promise<T> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (err: unknown) {
        if (err instanceof MockApiError) {
          reject(new ApiError(err.status, err.message, err.data));
        } else {
          reject(err);
        }
      }
    }, delayMs);
  });
}

// 1. POST /api/v1/accounts/login/
export async function login({ username, password }: LoginCredentials): Promise<AuthResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.login({ username, password }), 140);
  }
  return request<AuthResponse>('/accounts/login/', {
    method: 'POST',
    body: { username, password },
  });
}

// 2. POST /api/v1/accounts/logout/
export async function logout(): Promise<LogoutResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.logout(), 80);
  }
  return request<LogoutResponse>('/accounts/logout/', { method: 'POST' });
}

// 3. GET /api/v1/accounts/me/
export async function getMe(): Promise<AuthResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getMe(), 60);
  }
  return request<AuthResponse>('/accounts/me/');
}

// 4. GET /api/v1/gamification/me/progress/
export async function getProgress(): Promise<ProgressResponse> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getProgress(), 70);
  }
  return request<ProgressResponse>('/gamification/me/progress/');
}

// 5. GET /api/v1/learning/exercises/?topic=&difficulty=
export async function getExercises({
  topic = '',
  difficulty = '',
}: ExerciseQueryParams = {}): Promise<Exercise[]> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getExercises({ topic, difficulty }), 70);
  }
  const params = new URLSearchParams();
  if (topic) params.set('topic', topic);
  if (difficulty !== '' && difficulty !== null && difficulty !== undefined) {
    params.set('difficulty', String(difficulty));
  }
  const query = params.toString();
  return request<Exercise[]>(`/learning/exercises/${query ? `?${query}` : ''}`);
}

// 6. GET /api/v1/learning/exercises/{id}/
export async function getExercise(id: string): Promise<Exercise> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getExercise(id), 60);
  }
  return request<Exercise>(`/learning/exercises/${encodeURIComponent(id)}/`);
}

// 7. POST /api/v1/learning/sessions/
export async function createSession(): Promise<Session> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.createSession(), 100);
  }
  return request<Session>('/learning/sessions/', { method: 'POST', body: {} });
}

// 8. POST /api/v1/learning/sessions/{id}/close/
export async function closeSession(sessionId: string): Promise<ClosedSessionResponse> {
  const result = USE_MOCK
    ? await runMock(() => defaultMockBackend.closeSession(sessionId), 100)
    : await request<ClosedSessionResponse>(
        `/learning/sessions/${encodeURIComponent(sessionId)}/close/`,
        {
          method: 'POST',
          body: {},
        }
      );

  if (result && Array.isArray(result.decisions)) {
    return {
      ...result,
      decisions: result.decisions
        .slice()
        .sort((a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0)),
    };
  }

  return result;
}

// 9. POST /api/v1/learning/attempts/
export async function submitAttempt({
  session_id,
  exercise_id,
  submission_key,
  answer,
}: SubmitAttemptRequest): Promise<SubmitAttemptResponse> {
  if (USE_MOCK) {
    return runMock(
      () =>
        defaultMockBackend.submitAttempt({
          session_id,
          exercise_id,
          submission_key,
          answer,
        }),
      160
    );
  }
  return request<SubmitAttemptResponse>('/learning/attempts/', {
    method: 'POST',
    body: { session_id, exercise_id, submission_key, answer },
  });
}

// 10. POST /api/v1/telemetry/events/
export async function createTelemetryEvent({
  session_id,
  exercise_id,
  event_key,
  kind = EventKind.HINT_REQUESTED,
  payload = {},
}: CreateTelemetryEventRequest): Promise<LearningEventSummary> {
  if (USE_MOCK) {
    return runMock(
      () =>
        defaultMockBackend.createTelemetryEvent({
          session_id,
          exercise_id,
          event_key,
          kind,
          payload,
        }),
      120
    );
  }
  return request<LearningEventSummary>('/telemetry/events/', {
    method: 'POST',
    body: { session_id, exercise_id, event_key, kind, payload },
  });
}

// 11. GET /api/v1/telemetry/events/{event_id}/
export async function getTelemetryEvent(eventId: string): Promise<LearningEventDetail> {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getTelemetryEvent(eventId), 60);
  }
  return request<LearningEventDetail>(`/telemetry/events/${encodeURIComponent(eventId)}/`);
}

// ============ Mock Demo Controls (NO-OP unless USE_MOCK === true) ============
export function setMockLatencyMode(mode: LatencyModeKey): LatencyModeKey | null {
  if (!USE_MOCK) return null;
  return defaultMockBackend.setLatencyMode(mode);
}

export function fastForwardMockCooldown(sessionId?: string | null): boolean {
  if (!USE_MOCK) return false;
  return defaultMockBackend.fastForwardCooldown(sessionId);
}

export function getMockSimulationSnapshot(
  activeSessionId: string | null = null
): SimulationSnapshot | null {
  if (!USE_MOCK) return null;
  return defaultMockBackend.getSimulationSnapshot(activeSessionId);
}
