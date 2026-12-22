import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ApiError, confirmPasswordReset, getExercises, getMe, login, logout, passwordResetProblem,
  requestPasswordReset, submitAttempt,
} from './api.ts';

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
  answer: 'b',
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

test('password reset calls send no token and never refresh, even while signed in', async (t) => {
  const calls: string[] = [];
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    if (url === '/api/v1/auth/jwt/csrf/') return json({ csrf_token: 'csrf' });
    if (url === '/api/v1/auth/jwt/refresh/' && !calls.length) return json(jwt('sign-in', 'old-access'));
    assert.equal(headers.get('Authorization'), null);
    calls.push(`${url} ${String(options.body)}`);
    return json({ detail: 'ok' }, status);
  });

  // Leaves an access token in memory.
  await getMe();
  await requestPasswordReset(user.email);
  await confirmPasswordReset({ uid: 'u/1', token: 't?2', password1: 'one', password2: 'two' });
  assert.deepEqual(calls, [
    `/api/v1/auth/password-reset/ {"email":"${user.email}"}`,
    '/api/v1/auth/password-reset-confirm/u%2F1/t%3F2/ {"uid":"u/1","token":"t?2","new_password1":"one","new_password2":"two"}',
  ]);
  status = 401;
  await assert.rejects(requestPasswordReset(user.email), { status: 401 });
  assert.equal(calls.length, 3);
});

test('a failed password reset is sorted into link, field and form problems', () => {
  const bad = (data: Record<string, unknown>) => passwordResetProblem(new ApiError(400, 'Bad request', data));
  const none = { invalidLink: false, email: '', password1: '', password2: '', form: '' };

  assert.deepEqual(bad({ token: ['Invalid value'] }), { ...none, invalidLink: true });
  assert.deepEqual(bad({ uid: ['Invalid value'] }), { ...none, invalidLink: true });
  assert.deepEqual(bad({ email: ['Enter a valid email address.'] }), { ...none, email: 'Enter a valid email address.' });
  assert.deepEqual(bad({ new_password1: ['Too long.'], new_password2: ['Too short.', 'Too common.'] }),
    { ...none, password1: 'Too long.', password2: 'Too short. Too common.' });
  assert.deepEqual(bad({ detail: 'Nope.' }), { ...none, form: 'Bad request' });
  assert.deepEqual(passwordResetProblem(new ApiError(0, 'Offline.')), { ...none, form: 'Offline.' });
});
