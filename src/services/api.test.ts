import assert from 'node:assert/strict';
import test from 'node:test';
import { getExercises, getMe, login, logout, requestPasswordReset, submitAttempt } from './api.ts';

const user = { id: '1', username: 'student', email: 'student@example.test' };
const { id, ...userDetails } = user;
const djangoUser = { ...userDetails, pk: Number(id) };
const jwt = (session_id: string, access: string) => ({
  session_id,
  access,
  user: djangoUser,
});
const json = (body: unknown, status = 200) => Response.json(body, { status });
const payload = {
  session_id: 'learning-session',
  exercise_id: 'quiz',
  submission_key: 'original-key',
  answer: { selected_option_id: 'b' },
};

test('retries concurrent expired requests after one refresh and preserves the submission body', async (t) => {
  let refreshes = 0;
  let submissions = 0;

  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    switch (url) {
      case '/api/v1/auth/jwt/csrf/':
        return json({ csrf_token: 'csrf-before-login' });
      case '/api/v1/auth/jwt/login/':
        assert.equal(headers.get('X-CSRFToken'), 'csrf-before-login');
        assert.equal(headers.get('Authorization'), null);
        assert.deepEqual(JSON.parse(String(options.body)), {
          email: user.email,
          password: 'test-password',
        });
        return json({ ...jwt('same-sign-in', 'access-original'), refresh: '' });
      case '/api/v1/auth/jwt/refresh/':
        assert.equal(headers.get('X-CSRFToken'), 'csrf-before-login');
        assert.equal(headers.get('Authorization'), null);
        refreshes += 1;
        return json(jwt('same-sign-in', 'access-renewed'));
      case '/api/v1/learning/exercises/':
        return headers.get('Authorization') === 'Bearer access-original'
          ? json({ detail: 'Expired' }, 401)
          : json({ results: [], next: null });
      case '/api/v1/learning/attempts/':
        assert.equal(headers.get('X-CSRFToken'), null);
        assert.deepEqual(JSON.parse(String(options.body)), { ...payload, answer: 'b' });
        submissions += 1;
        return headers.get('Authorization') === 'Bearer access-original'
          ? json({ detail: 'Expired' }, 401)
          : json({ id: 'attempt', outcome: 'CORRECT', event_id: 'event' }, 201);
      case '/api/v1/auth/jwt/logout/':
        return json({ detail: 'Successfully logged out.' });
      default:
        assert.fail(`Unexpected request to ${url}`);
    }
  });

  assert.deepEqual((await login(user.email, 'test-password')).user, user);
  try {
    const [submission, exercises] = await Promise.all([submitAttempt(payload), getExercises()]);
    assert.equal(submission.event.id, 'event');
    assert.deepEqual(exercises, []);
    assert.equal(refreshes, 1);
    assert.equal(submissions, 2);
  } finally {
    await logout();
  }
});

test('rejects a stale request if a different account signed in in another tab', async (t) => {
  let refreshes = 0;
  let submissions = 0;

  t.mock.method(globalThis, 'fetch', async (url: string) => {
    switch (url) {
      case '/api/v1/auth/jwt/csrf/':
        return json({ csrf_token: 'csrf-before-login' });
      case '/api/v1/auth/jwt/refresh/':
        refreshes += 1;
        return refreshes === 1
          ? json(jwt('old-sign-in', 'old-access'))
          : json({ ...jwt('other-sign-in', 'other-access'), user: { ...djangoUser, pk: 2 } });
      case '/api/v1/learning/attempts/':
        submissions += 1;
        return json({ detail: 'Revoked' }, 401);
      default:
        assert.fail(`Unexpected request to ${url}`);
    }
  });

  assert.deepEqual((await getMe())?.user, user);
  // A new cookie can belong to a different sign-in while the old tab holds an access token.
  await assert.rejects(submitAttempt(payload), { status: 401 });
  assert.equal(refreshes, 2);
  assert.equal(submissions, 1);
});

test('returns the original 401 if the refresh cookie was cleared in another tab', async (t) => {
  let refreshes = 0;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    switch (url) {
      case '/api/v1/auth/jwt/csrf/':
        return json({ csrf_token: 'csrf-before-login' });
      case '/api/v1/auth/jwt/refresh/':
        refreshes += 1;
        return refreshes === 1
          ? json(jwt('sign-in', 'old-access'))
          : json({ detail: 'No valid refresh token found.' }, 401);
      case '/api/v1/learning/exercises/':
        return json({ detail: 'Expired' }, 401);
      default:
        assert.fail(`Unexpected request to ${url}`);
    }
  });

  assert.deepEqual((await getMe())?.user, user);
  await assert.rejects(getExercises(), { name: 'ApiError', status: 401, message: 'Expired' });
  assert.equal(await getMe(), null);
});

test('targeted sessions, excluded exercise and explicit choice use the Django contract', async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const path = url.slice('/api/v1/'.length);
    if (path === 'auth/jwt/csrf/') return json({ csrf_token: 'token' });
    if (path === 'auth/jwt/login/') return json(jwt('session', 'access'));
    if (path === 'auth/jwt/logout/') return json({});
    assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer access');
    seen.push(path);
    const input = options.body && JSON.parse(String(options.body));
    if (path === 'learning/sessions/')
      assert.deepEqual(input, { topic: 'python-basics', starting_exercise_id: 'open' });
    if (path.includes('next-exercise'))
      return json({
        difficulty: 1,
        exercise: null,
        reason_code: 'LEVEL_COMPLETE',
        alternatives: [{ id: 'next', code_snippet: 'print(1)', options: [{ id: 'a', text: '1' }] }],
      });
    if (path.includes('respond')) assert.deepEqual(input, { choice: 'DECLINE' });
    if (path.endsWith('/level/')) assert.deepEqual(input, { difficulty: 2 });
    return json({ id: 's', current_difficulty: 1, pending_proposal: null });
  });
  const api = await import('./api.ts');
  await login(user.email, 'test-password');
  try {
    await api.createSession('python-basics', 'open');
    const next = await api.getNextExercise('s', 'open');
    assert.equal(next.alternatives[0].code_snippet, 'print(1)');
    assert.equal(next.alternatives[0].options?.[0].label, '1');
    await api.respond('decision', 'DECLINE');
    await api.chooseLevel('s', 2);
    assert.deepEqual(seen, [
      'learning/sessions/',
      'learning/sessions/s/next-exercise/?current_exercise_id=open',
      'adaptation/decisions/decision/respond/',
      'learning/sessions/s/level/',
    ]);
  } finally {
    await logout();
  }
});

test('requests a password reset with only the email and no bearer token', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => json({ detail: 'Sent' }));
  await requestPasswordReset(' student@example.test ');
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, '/api/v1/auth/password-reset/');
  assert.equal(options?.method, 'POST');
  assert.equal(new Headers(options?.headers).get('Authorization'), null);
  assert.deepEqual(JSON.parse(String(options?.body)), { email: user.email });
});

test('rejects a failed password reset request', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => json({ detail: 'Too many requests' }, 429));
  await assert.rejects(requestPasswordReset(user.email), /Too many requests/);
});
