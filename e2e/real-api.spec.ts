import { expect, test, type Page, type Route } from '@playwright/test';

// The app in real-API mode, with every request answered here.
test.use({ baseURL: 'http://localhost:3101' });

const exercise = {
  id: 'ex-1', title: 'Print a value', topic: 'python-basics', kind: 'GUIDED_COMPLETION',
  difficulty: 1, prompt: 'Fill it.\n\nprint(___)', options: [], base_xp: 10,
};
const session = (id: string, status: 'ACTIVE' | 'CLOSED') => ({
  id, status, topic: '', initial_difficulty: 1, current_difficulty: 1,
  started_at: '2026-01-10T12:00:00Z', ended_at: status === 'CLOSED' ? '2026-01-10T12:05:00Z' : null,
});
const pageOf = (results: unknown[]) => ({ next: null, results });

interface Stub {
  sessions?: ReturnType<typeof session>[];
  signedIn?: boolean;
  /** Held until the test releases it. */
  closeGate?: Promise<void>;
  logoutGate?: Promise<void>;
  eventsFail?: boolean;
  exercises?: (typeof exercise)[];
  solved?: string[];
  /** Status and body of the next attempts; without any, the sign-in expires. */
  attempts?: [number, unknown][];
  /** What the next-exercise and hint requests answer; unset, they are not stubbed. */
  next?: [number, unknown];
  hint?: [number, unknown];
  logoutStatus?: number;
  progressFails?: boolean;
  /** Statuses of the next reads of one session, before the normal reply. */
  sessionFailures?: number[];
  calls: string[];
}

async function stubApi(page: Page, stub: Stub) {
  let signedIn = stub.signedIn ?? true;
  const tokens = { access: 'token', session_id: 'login-1', user: { pk: 1, username: 'ada', email: 'ada@example.test' } };
  const reply = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const key = `${route.request().method()} ${url.pathname.replace('/api/v1', '')}`;
    stub.calls.push(key);
    const id = /sessions\/([\w-]+)\//.exec(key)?.[1];
    if (key === 'GET /auth/jwt/csrf/') return reply(route, { csrf_token: 'csrf' });
    if (key === 'POST /auth/jwt/refresh/') return signedIn ? reply(route, tokens) : reply(route, { detail: 'Signed out.' }, 401);
    if (key === 'POST /auth/jwt/login/') { signedIn = true; return reply(route, tokens); }
    if (key === 'GET /gamification/me/progress/') {
      if (stub.progressFails) return reply(route, { detail: 'Progress is down.' }, 500);
      return reply(route, { total_xp: 0, ...pageOf((stub.solved ?? []).map((exercise_id) => ({ exercise_id }))) });
    }
    if (key === 'GET /learning/exercises/') return reply(route, pageOf(stub.exercises ?? [exercise]));
    if (key === 'GET /learning/sessions/') return reply(route, pageOf(stub.sessions ?? []));
    if (key === 'POST /learning/sessions/') return reply(route, session('new', 'ACTIVE'), 201);
    if (id && stub.next && key.endsWith('/next-exercise/')) return reply(route, stub.next[1], stub.next[0]);
    if (stub.hint && key === 'POST /telemetry/events/') return reply(route, stub.hint[1], stub.hint[0]);
    if (key === 'POST /auth/jwt/logout/') {
      await stub.logoutGate;
      signedIn = false;
      return reply(route, {}, stub.logoutStatus);
    }
    if (key === 'GET /telemetry/events/') {
      if (stub.eventsFail) return reply(route, { detail: 'History is down.' }, 500);
      return reply(route, pageOf(url.searchParams.has('exercise_id') ? [] : [{
        id: 'evt-1', session_id: 'done', exercise_id: 'ex-1', sequence_number: 1, kind: 'ATTEMPT_INCORRECT',
        status: 'PROCESSED', decision: null,
      }]));
    }
    if (id && key === `GET /learning/sessions/${id}/`) {
      const failure = stub.sessionFailures?.shift();
      if (failure) return reply(route, { detail: 'Try later.' }, failure);
      return id === 'gone' ? reply(route, { detail: 'Not found.' }, 404)
        : reply(route, session(id, id === 'done' ? 'CLOSED' : 'ACTIVE'));
    }
    if (id && key.endsWith('/close/')) {
      await stub.closeGate;
      return reply(route, { ...session(id, 'CLOSED'), session_xp_earned: 0 });
    }
    if (key.startsWith('GET /telemetry/events/')) return reply(route, { id: 'evt-2', status: 'PROCESSED', decision: null });
    if (key === 'POST /learning/attempts/') {
      const attempt = stub.attempts?.shift();
      if (attempt) {
        const sent = route.request().postDataJSON();
        if ((attempt[1] as { outcome?: string }).outcome === 'CORRECT') (stub.solved ??= []).push(sent.exercise_id);
        return reply(route, attempt[1], attempt[0]);
      }
      // The access token is refused and the refresh cookie is gone: the sign-in has expired.
      signedIn = false;
      return reply(route, { detail: 'Token expired.' }, 401);
    }
    return reply(route, { detail: `Not stubbed: ${key}` }, 500);
  });
}

const title = (page: Page) => page.getByRole('heading', { level: 1 });
async function signIn(page: Page) {
  await page.getByLabel('Email address').fill('ada@example.test');
  await page.getByLabel('Password').fill('not-a-real-password');
  await page.getByRole('button', { name: 'Sign in with credentials' }).click();
}

function gate() {
  let release = () => {};
  const closed = new Promise<void>((resolve) => { release = resolve; });
  return { closed, release: () => release() };
}

const closes = (stub: Stub) => stub.calls.filter((call) => call.endsWith('/close/'));

test('a refreshed recap reads the closed session and its events', async ({ page }) => {
  const stub: Stub = { calls: [] };
  await stubApi(page, stub);
  await page.goto('/app/recap/done');
  await expect(title(page)).toHaveText('You solved 0 exercises and earned 0 XP');
  await expect(page.getByRole('region', { name: 'To try again' })).toContainText('Print a value');
  expect(closes(stub)).toEqual(['POST /learning/sessions/done/close/']);
  expect(stub.calls.indexOf('GET /learning/sessions/done/')).toBeLessThan(stub.calls.indexOf(closes(stub)[0]));
});

test('a recap address never closes an open session, and an unknown one is explained', async ({ page }) => {
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')] };
  await stubApi(page, stub);
  await page.goto('/app/recap/open');
  await expect(title(page)).toHaveText('Your path');
  await expect(page.getByRole('alert')).toContainText('still open');
  await expect(page).toHaveURL(/\/app$/);

  await page.goto('/app/recap/gone');
  await expect(page.getByRole('alert')).toContainText('could not be found');
  expect(closes(stub)).toEqual([]);
});

test('a refreshed exercise reopens in the open session and an unknown one is explained', async ({ page }) => {
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')] };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await expect(title(page)).toHaveText('Print a value');
  await page.reload();
  await expect(title(page)).toHaveText('Print a value');

  await page.goto('/app/exercise/nope');
  await expect(title(page)).toHaveText('Your path');
  await expect(page.getByRole('alert')).toContainText('could not be found');
  expect(stub.calls).not.toContain('POST /learning/sessions/');
});

test('an exercise address with no open session starts none', async ({ page }) => {
  const stub: Stub = { calls: [] };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await expect(page.getByRole('button', { name: 'Start: Print a value' })).toBeVisible();
  expect(stub.calls).not.toContain('POST /learning/sessions/');
});

test('an expired sign-in returns to the exercise after signing in again', async ({ page }) => {
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')] };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await page.getByRole('textbox', { name: 'Your answer' }).fill('1');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page);
  await expect(title(page)).toHaveText('Print a value');
  await expect(page).toHaveURL(/\/app\/exercise\/ex-1$/);
});

test('a session that closes late does not pull the student away', async ({ page }) => {
  let release = () => {};
  const stub: Stub = {
    calls: [],
    sessions: [session('open', 'ACTIVE')],
    closeGate: new Promise<void>((resolve) => { release = resolve; }),
  };
  await stubApi(page, stub);
  await page.goto('/app');
  await page.getByRole('listitem').getByRole('button', { name: /Print a value/ }).click();
  await page.getByRole('button', { name: 'End session' }).click();
  await page.goBack();
  await expect(title(page)).toHaveText('Your path');

  const refreshed = page.waitForResponse((response) => response.url().endsWith('/progress/'));
  release();
  await refreshed;
  await expect(page.getByRole('button', { name: 'Start practising' })).toBeEnabled();
  await expect(title(page)).toHaveText('Your path');
  await expect(page).toHaveURL(/\/app$/);
});

test('nothing opens in a session that is closing', async ({ page }) => {
  const close = gate();
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')], closeGate: close.closed };
  await stubApi(page, stub);
  await page.goto('/app');
  const row = page.getByRole('listitem').getByRole('button', { name: /Print a value/ });
  await row.click();
  await page.getByRole('button', { name: 'End session' }).click();
  await page.goBack();
  await expect(title(page)).toHaveText('Your path');
  await expect(row).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();

  close.release();
  await expect(row).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Start practising' })).toBeEnabled();
});

test('without the history the recap claims only what close said', async ({ page }) => {
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')], eventsFail: true };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(title(page)).toHaveText('You earned 0 XP this session');
  await expect(page.getByRole('status')).toContainText('list of your exercises could not be loaded');
});

test('an exercise address does not survive an explicit sign-out', async ({ page }) => {
  const logout = gate();
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')], logoutGate: logout.closed };
  await stubApi(page, stub);
  await page.goto('/app');
  await page.getByRole('listitem').getByRole('button', { name: /Print a value/ }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  // Back while the sign-out is in flight: the address is an exercise when it completes.
  await page.goBack();
  await expect(title(page)).toHaveText('Print a value');
  logout.release();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page);
  await expect(title(page)).toHaveText('Your path');
  await expect(page).toHaveURL(/\/app$/);
});

const numbered = (n: number) => ({ ...exercise, id: `ex-${n}`, title: `Exercise ${n}`, difficulty: n === 1 ? 1 : 2 });
const graded = (outcome: 'CORRECT' | 'INCORRECT'): [number, unknown] => [201, {
  id: 'att', outcome, feedback: 'Checked.', explanation: outcome === 'CORRECT' ? 'Because it prints.' : '',
  first_completion: outcome === 'CORRECT', xp_awarded: 0, event_id: 'evt-2',
}];
async function answer(page: Page, text = '1') {
  await page.getByRole('textbox', { name: 'Your answer' }).fill(text);
  await page.getByRole('button', { name: 'Check answer' }).click();
}

test('a level with nothing left still opens unsolved exercises until all are solved', async ({ page }) => {
  const stub: Stub = {
    calls: [],
    exercises: [numbered(1), numbered(2), numbered(3)],
    solved: ['ex-1'],
    attempts: [graded('CORRECT'), graded('CORRECT')],
    next: [200, { difficulty: 1, exercise: null }],
  };
  await stubApi(page, stub);
  await page.goto('/app');
  await page.getByRole('button', { name: 'Continue practising' }).or(page.getByRole('button', { name: 'Start practising' })).click();
  await expect(title(page)).toHaveText('Exercise 2');
  await answer(page);
  await expect(page.getByRole('heading', { name: 'Why it works' })).toBeVisible();
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await expect(title(page)).toHaveText('Exercise 3');
  await answer(page);
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await expect(page.getByText('You solved every exercise.')).toBeVisible();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Continue practising' }).click();
  await expect(page.getByRole('alert')).toContainText('You solved every exercise.');
});

test('a 401 from sign-out ends the sign-in in this tab', async ({ page }) => {
  const stub: Stub = { calls: [], logoutStatus: 401 };
  await stubApi(page, stub);
  await page.goto('/app');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const closed: [number, unknown] = [409, { detail: 'The session is closed.' }];
for (const action of ['answer', 'hint', 'next exercise'] as const) {
  test(`a session closed elsewhere is dropped on ${action}`, async ({ page }) => {
    const stub: Stub = {
      calls: [],
      sessions: [session('open', 'ACTIVE')],
      attempts: [action === 'answer' ? closed : graded('CORRECT')],
      hint: closed,
      next: closed,
    };
    await stubApi(page, stub);
    await page.goto('/app/exercise/ex-1');
    if (action === 'hint') await page.getByRole('button', { name: 'Get a hint' }).click();
    else await answer(page);
    if (action === 'next exercise') await page.getByRole('button', { name: 'Next exercise' }).click();

    await expect(title(page)).toHaveText('Your path');
    await expect(page.getByRole('alert')).toContainText('That session was closed.');
    await expect(page.getByRole('button', { name: /^Continue:/ })).toHaveCount(0);
    expect(stub.calls).not.toContain('POST /learning/sessions/');

    stub.next = [200, { difficulty: 1, exercise }];
    await page.getByRole('button', { name: /^(Start|Continue) practising$/ }).click();
    await expect(title(page)).toHaveText('Print a value');
    expect(stub.calls).toContain('POST /learning/sessions/');
  });
}

test('a reused submission key keeps the session', async ({ page }) => {
  const stub: Stub = {
    calls: [],
    sessions: [session('open', 'ACTIVE')],
    attempts: [[409, { detail: 'This submission key was already used with different input.' }]],
  };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await answer(page);
  await expect(page.getByRole('button', { name: 'Send as a new answer' })).toBeVisible();
  await expect(title(page)).toHaveText('Print a value');
});

test('the error message never keeps the next button out of reach', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const stub: Stub = { calls: [], sessions: [session('open', 'ACTIVE')], attempts: [graded('CORRECT')] };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await expect(title(page)).toHaveText('Print a value');
  stub.progressFails = true;
  await answer(page);
  await expect(page.getByRole('alert')).toContainText('could not be refreshed');
  // The page scrolls smoothly: jump, so that the boxes are read at the very end.
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  const next = (await page.getByRole('button', { name: 'Next exercise' }).boundingBox())!;
  const alert = (await page.getByRole('alert').boundingBox())!;
  expect(next.y + next.height).toBeLessThanOrEqual(alert.y);
  await expect(page.getByRole('alert')).toBeInViewport();
});

test('a failed new answer does not keep the previous verdict', async ({ page }) => {
  const stub: Stub = {
    calls: [],
    sessions: [session('open', 'ACTIVE')],
    attempts: [graded('INCORRECT'), [500, { detail: 'Broken.' }]],
  };
  await stubApi(page, stub);
  await page.goto('/app/exercise/ex-1');
  await answer(page);
  await expect(page.getByRole('region', { name: 'Feedback' })).toContainText('Not quite');
  await answer(page, '2');
  await expect(page.getByRole('alert')).toContainText('Broken.');
  await expect(page.getByRole('region', { name: 'Feedback' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check answer' })).toBeFocused();
});

test('continuing a session that ended elsewhere drops it and offers a new one', async ({ page }) => {
  const stub: Stub = {
    calls: [],
    sessions: [session('open', 'ACTIVE')],
    next: [409, { detail: 'The session is closed.' }],
  };
  await stubApi(page, stub);
  await page.goto('/app');
  await page.getByRole('button', { name: 'Continue practising' }).click();
  await expect(page.getByRole('alert')).toContainText('That session was closed');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('button', { name: 'Start practising' })).toBeVisible();
  expect(stub.calls).not.toContain('POST /learning/sessions/');
});

test('a refreshed history hands focus to the recap heading', async ({ page }) => {
  const stub: Stub = { calls: [], eventsFail: true };
  await stubApi(page, stub);
  await page.goto('/app/recap/done');
  const refresh = page.getByRole('button', { name: 'Refresh history' });
  // The button is there from the start: wait for the failure, or the first read may succeed.
  await expect(page.getByRole('status')).toContainText('could not be loaded');
  stub.eventsFail = false;
  await refresh.press('Enter');
  await expect(refresh).toHaveCount(0);
  await expect(title(page)).toBeFocused();
});

test('a recap that fails to load for a moment keeps its address and can be retried', async ({ page }) => {
  const stub: Stub = { calls: [], sessionFailures: [503] };
  await stubApi(page, stub);
  await page.goto('/app/recap/done');
  await expect(page.getByRole('alert')).toContainText('Try later.');
  await expect(page).toHaveURL(/\/app\/recap\/done$/);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(title(page)).toHaveText('You solved 0 exercises and earned 0 XP');
});
