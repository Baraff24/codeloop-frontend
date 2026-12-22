import { expect, test, type Page } from '@playwright/test';

const SLICE = '/app/exercise/ex-l1-lists-middle-slice';
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const row = (page: Page, name: RegExp) => page.getByRole('listitem').getByRole('button', { name });
const path = (page: Page) => new URL(page.url()).pathname;

async function signIn(page: Page) {
  await page.getByRole('button', { name: /Demo Student/ }).click();
}

async function openDashboard(page: Page) {
  await page.goto('/login');
  await signIn(page);
  await expect(title(page)).toHaveText('Your path');
}

async function fitsWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

test('Back and Forward walk the dashboard, two exercises and the recap', async ({ page }) => {
  await openDashboard(page);
  await row(page, /Loop Boundary Check/).click();
  await expect(title(page)).toHaveText('Loop Boundary Check');
  await expect(page).toHaveTitle('Loop Boundary Check · CodeLoop');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(title(page)).toHaveText('Extract Middle Slice');
  expect(path(page)).toBe(SLICE);

  await page.goBack();
  await expect(title(page)).toHaveText('Loop Boundary Check');
  await expect(title(page)).toBeFocused();
  await page.goBack();
  await expect(title(page)).toHaveText('Your path');
  await expect(title(page)).toBeFocused();
  await page.goForward();
  await page.goForward();
  await expect(title(page)).toHaveText('Extract Middle Slice');

  await page.getByRole('button', { name: 'End session' }).click();
  await expect(title(page)).toHaveText(/You solved 0 exercises/);
  await expect(title(page)).toBeFocused();
  await expect(page).toHaveTitle('Session recap · CodeLoop');
  expect(path(page)).toMatch(/^\/app\/recap\//);

  // The ended session's exercise pages are skipped, and no session is started for them.
  await page.goBack();
  await expect(title(page)).toHaveText('Your path');
  await expect(page.getByRole('button', { name: 'Start practising' })).toBeVisible();
  expect(path(page)).toBe('/app');
  await page.goForward();
  await expect(title(page)).toHaveText(/You solved 0 exercises/);

  // One dashboard visit, not one per exercise: the next Back leaves the app.
  await page.goBack();
  await expect(title(page)).toHaveText('Your path');
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('a signed-out exercise address continues after sign-in through the main button', async ({ page }) => {
  await page.goto(SLICE);
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page);
  await expect(title(page)).toHaveText('Your path');
  await page.getByRole('button', { name: 'Start: Extract Middle Slice' }).click();
  await expect(title(page)).toHaveText('Extract Middle Slice');
  expect(path(page)).toBe(SLICE);
});

test('Back after an explicit sign-out stays on sign-in, then lands on the dashboard', async ({ page }) => {
  await page.goto(SLICE);
  await signIn(page);
  await page.getByRole('button', { name: 'Start: Extract Middle Slice' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(title(page)).toBeFocused();

  // Back while signed out stays on the sign-in page.
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page);
  await expect(title(page)).toHaveText('Your path');
  expect(path(page)).toBe('/app');
  await expect(page.getByRole('button', { name: /^Start:/ })).toBeHidden();
});

test('the dashboard shows the levels in order with one main action', async ({ page }) => {
  await openDashboard(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Level 1', 'Level 2', 'Level 3']);
  await expect(page.getByText('You are here')).toHaveCount(1);
  await expect(page.getByRole('progressbar', { name: 'Level 1 exercises solved' })).toHaveAttribute('aria-valuenow', '0');
  await expect(row(page, /Loop Boundary Check/)).toContainText('50 XP to earn');
  await expect(row(page, /Accumulate Even Numbers/)).toBeHidden();
  await page.getByRole('heading', { name: 'Level 2' }).click();
  await expect(row(page, /Accumulate Even Numbers/)).toBeEnabled();

  const start = page.getByRole('button', { name: 'Start practising' });
  await expect(start).toBeVisible();
  await expect(page.getByRole('button', { name: /practising|^Continue|^Resume/ })).toHaveCount(1);
  await start.click();
  await expect(title(page)).toHaveText('Loop Boundary Check');
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByRole('button', { name: 'Continue: Loop Boundary Check' })).toBeVisible();

  await page.getByLabel('Topic').selectOption('Loops & Ranges');
  await expect(page.getByText('0 of 3 solved in Loops & Ranges')).toBeVisible();
});

test('the recap lists what was solved and what to try again, with the log closed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openDashboard(page);
  await fitsWidth(page);
  await row(page, /Loop Boundary Check/).click();
  await page.getByRole('radio', { name: '1 2 3 4' }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('region', { name: 'Feedback' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.getByRole('textbox', { name: 'Your answer' }).fill('4');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('region', { name: 'Feedback' }).getByText('+50 XP')).toBeVisible();
  await page.getByRole('button', { name: 'End session' }).click();

  await expect(title(page)).toHaveText('You solved 1 exercise and earned 50 XP');
  await expect(page.getByRole('region', { name: 'Solved' })).toContainText('Extract Middle Slice');
  const retry = page.getByRole('region', { name: 'To try again' });
  await expect(retry.getByRole('listitem')).toHaveCount(1);
  await expect(retry).toContainText('Loop Boundary Check');

  const log = page.locator('details');
  await expect(log).not.toHaveAttribute('open');
  await log.getByText('How CodeLoop adapted your exercises').click();
  await expect(log).toContainText('R0');
  await fitsWidth(page);

  await retry.getByRole('button', { name: 'Try again: Loop Boundary Check' }).click();
  await expect(title(page)).toHaveText('Loop Boundary Check');
  await page.goBack();
  await expect(title(page)).toHaveText('You solved 1 exercise and earned 50 XP');
});
