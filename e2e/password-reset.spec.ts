import { expect, test, type Page } from '@playwright/test';

// The app in real-API mode, with every request answered here.
test.use({ baseURL: 'http://localhost:3101' });

interface Call { path: string; authorization: string | undefined; body: unknown }

/** Answers each request with the next reply; a null reply is a lost connection. */
async function stubApi(page: Page, ...replies: ([number, unknown] | null)[]) {
  const calls: Call[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    calls.push({
      path: new URL(request.url()).pathname.replace('/api/v1', ''),
      authorization: request.headers().authorization,
      body: request.postDataJSON(),
    });
    const reply = replies.shift();
    if (!reply) return route.abort();
    return route.fulfill({ status: reply[0], json: reply[1] });
  });
  return calls;
}

const title = (page: Page) => page.getByRole('heading', { level: 1 });

async function choosePassword(page: Page) {
  await page.getByLabel('New password', { exact: true }).fill('not-a-real-password');
  await page.getByLabel('Confirm new password').fill('not-a-real-password');
  await page.getByRole('button', { name: 'Set new password' }).click();
}

test('the sign-in page leads to the reset request, which can be corrected and retried', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 401, json: { detail: 'Signed out.' } }));
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(title(page)).toHaveText('Reset your password');
  await page.unrouteAll();
  const calls = await stubApi(page, null, [400, { email: ['Enter a valid email address.'] }], [200, { detail: 'sent' }]);

  const email = page.getByLabel('Email address');
  const send = page.getByRole('button', { name: 'Send reset link' });
  await email.fill('ada@example.test');
  await send.click();
  await expect(page.getByRole('alert')).toBeFocused();
  await send.click();
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription('Enter a valid email address.');
  await send.click();

  await expect(title(page)).toBeFocused();
  await expect(page.getByText('If an account exists for that address, we sent a link.')).toBeVisible();
  expect(calls.at(-1)).toEqual({ path: '/auth/password-reset/', authorization: undefined, body: { email: 'ada@example.test' } });
  expect(calls).toHaveLength(3);
});

test('a reset link sets the password after a field error, and leaves the address bar', async ({ page }) => {
  const calls = await stubApi(page,
    [400, { new_password2: ['This password is too common.'] }],
    [200, { detail: 'done' }],
    [200, { csrf_token: 'csrf' }],
    [200, { detail: 'signed out' }],
  );
  await page.goto('/reset-password/MQ/abc-123');
  await expect(page).toHaveURL(/\/reset-password$/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');

  await choosePassword(page);
  const confirm = page.getByLabel('Confirm new password');
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAccessibleDescription('This password is too common.');
  await page.getByRole('button', { name: 'Set new password' }).click();

  await expect(title(page)).toHaveText('Password changed');
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login');
  expect(calls.map(({ path, authorization }) => [path, authorization])).toEqual([
    ['/auth/password-reset-confirm/MQ/abc-123/', undefined],
    ['/auth/password-reset-confirm/MQ/abc-123/', undefined],
    ['/auth/jwt/csrf/', undefined],
    ['/auth/jwt/logout/', undefined],
  ]);
  await expect(page.getByText('may still be signed in')).toHaveCount(0);
  expect(calls[0].body).toEqual({
    uid: 'MQ', token: 'abc-123', new_password1: 'not-a-real-password', new_password2: 'not-a-real-password',
  });
});

test('a used, broken or reloaded link is explained', async ({ page }) => {
  const calls = await stubApi(page, [400, { token: ['Invalid value'] }]);
  await page.goto('/reset-password/MQ/used-1');
  await choosePassword(page);
  await expect(title(page)).toHaveText('This link is invalid or has expired');
  await expect(page.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password');

  await page.reload();
  await expect(title(page)).toHaveText('Open the link from the email again');

  for (const path of ['/reset-password/MQ', '/reset-password/a%2Fb/x', '/reset-password/MQ/x/y']) {
    await page.goto(path);
    await expect(title(page), path).toHaveText('This link is invalid or has expired');
  }
  expect(calls).toHaveLength(1);
});

test('a lost reply and a failed sign-out are explained', async ({ page }) => {
  await stubApi(page, null, [400, { token: ['Invalid value'] }]);
  await page.goto('/reset-password/MQ/lost-1');
  await choosePassword(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(title(page)).toHaveText('This link is invalid or has expired');
  await expect(page.getByText('may already have been changed')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try signing in' })).toHaveAttribute('href', '/login');

  await page.unrouteAll();
  await stubApi(page, [200, { detail: 'done' }], [200, { csrf_token: 'csrf' }], [500, { detail: 'broken' }]);
  await page.goto('/reset-password/MQ/ok-1');
  await choosePassword(page);
  await expect(title(page)).toHaveText('Password changed');
  await expect(page.getByText('may still be signed in')).toBeVisible();
});

test('both password pages fit a 360px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubApi(page);
  for (const path of ['/forgot-password', '/reset-password/MQ/abc-1']) {
    await page.goto(path);
    await expect(title(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(360);
  }
});

test('a link found used after a lost reply signs out before offering the sign-in', async ({ page }) => {
  const calls = await stubApi(page,
    null,
    [400, { token: ['Invalid value'] }],
    [200, { csrf_token: 'csrf' }],
    [200, { detail: 'signed out' }],
  );
  await page.goto('/reset-password/MQ/abc-123');
  await choosePassword(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('link', { name: 'Try signing in' })).toBeVisible();
  expect(calls.map(({ path }) => path).slice(2)).toEqual(['/auth/jwt/csrf/', '/auth/jwt/logout/']);
});
