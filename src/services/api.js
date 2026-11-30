import {
  defaultMockBackend,
  MockApiError,
  LATENCY_MODES,
  ExerciseKind,
  SessionStatus,
  AttemptOutcome,
  EventKind,
  EventSource,
  EventStatus,
  AdaptationAction,
} from './mockBackend.js';

/**
 * Single network switch:
 * - true: runs against the stateful in-memory mock engine (mockBackend.js)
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
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function getCookie(name) {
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

async function request(path, { method = 'GET', body = null } = {}) {
  const headers = {
    Accept: 'application/json',
  };

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    const csrfToken = getCookie('csrftoken');
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken;
    }
  }

  let response;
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

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      data?.detail ||
      data?.message ||
      data?.error ||
      `Request failed with status ${response.status}.`;
    throw new ApiError(response.status, detail, data);
  }

  return data;
}

function runMock(fn, delayMs = 90) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (err) {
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
export async function login({ username, password }) {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.login({ username, password }), 140);
  }
  return request('/accounts/login/', {
    method: 'POST',
    body: { username, password },
  });
}

// 2. POST /api/v1/accounts/logout/
export async function logout() {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.logout(), 80);
  }
  return request('/accounts/logout/', { method: 'POST' });
}

// 3. GET /api/v1/accounts/me/
export async function getMe() {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getMe(), 60);
  }
  return request('/accounts/me/');
}

// 4. GET /api/v1/gamification/me/progress/
export async function getProgress() {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getProgress(), 70);
  }
  return request('/gamification/me/progress/');
}

// 5. GET /api/v1/learning/exercises/?topic=&difficulty=
export async function getExercises({ topic = '', difficulty = '' } = {}) {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getExercises({ topic, difficulty }), 70);
  }
  const params = new URLSearchParams();
  if (topic) params.set('topic', topic);
  if (difficulty !== '' && difficulty !== null && difficulty !== undefined) {
    params.set('difficulty', String(difficulty));
  }
  const query = params.toString();
  return request(`/learning/exercises/${query ? `?${query}` : ''}`);
}

// 6. GET /api/v1/learning/exercises/{id}/
export async function getExercise(id) {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getExercise(id), 60);
  }
  return request(`/learning/exercises/${encodeURIComponent(id)}/`);
}

// 7. POST /api/v1/learning/sessions/
export async function createSession() {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.createSession(), 100);
  }
  return request('/learning/sessions/', { method: 'POST', body: {} });
}

// 8. POST /api/v1/learning/sessions/{id}/close/
export async function closeSession(sessionId) {
  const result = USE_MOCK
    ? await runMock(() => defaultMockBackend.closeSession(sessionId), 100)
    : await request(`/learning/sessions/${encodeURIComponent(sessionId)}/close/`, {
        method: 'POST',
        body: {},
      });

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
export async function submitAttempt({ session_id, exercise_id, submission_key, answer }) {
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
  return request('/learning/attempts/', {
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
}) {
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
  return request('/telemetry/events/', {
    method: 'POST',
    body: { session_id, exercise_id, event_key, kind, payload },
  });
}

// 11. GET /api/v1/telemetry/events/{event_id}/
export async function getTelemetryEvent(eventId) {
  if (USE_MOCK) {
    return runMock(() => defaultMockBackend.getTelemetryEvent(eventId), 60);
  }
  return request(`/telemetry/events/${encodeURIComponent(eventId)}/`);
}

// ============ Mock Demo Controls (NO-OP unless USE_MOCK === true) ============
export function setMockLatencyMode(mode) {
  if (!USE_MOCK) return null;
  return defaultMockBackend.setLatencyMode(mode);
}

export function fastForwardMockCooldown(sessionId) {
  if (!USE_MOCK) return false;
  return defaultMockBackend.fastForwardCooldown(sessionId);
}

export function getMockSimulationSnapshot(activeSessionId = null) {
  if (!USE_MOCK) return null;
  return defaultMockBackend.getSimulationSnapshot(activeSessionId);
}
