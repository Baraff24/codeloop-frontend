import { expect, test, type Page } from '@playwright/test';

async function openExercise(page: Page, title: RegExp) {
  await page.goto('/login');
  await page.getByRole('button', { name: /Demo Student/ }).click();
  await row(page, title).click();
}

// The main dashboard button also carries a title ("Continue: …"), so rows are picked inside the list.
const row = (page: Page, title: RegExp) => page.getByRole('listitem').getByRole('button', { name: title });

test('demo student gets a hint after three wrong answers and earns XP', async ({ page }) => {
  await openExercise(page, /Loop Boundary Check/);
  const check = page.getByRole('button', { name: 'Check answer' });
  const feedback = page.getByRole('region', { name: 'Feedback' });

  await page.getByRole('radio', { name: '1 2 3 4' }).check();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await check.click();
    await expect(feedback.getByText('Not quite')).toBeVisible();
    await expect(check).toBeEnabled();
  }
  await expect(page.getByRole('heading', { name: 'Hint 1' })).toBeVisible();

  await page.getByRole('radio', { name: '1 2 3', exact: true }).check();
  await check.click();
  await expect(feedback.getByText('+50 XP')).toBeVisible();
  await expect(page.getByRole('banner').getByText('50 XP', { exact: true })).toBeVisible();
});

test('a guided exercise is solved in the code blank with the keyboard only', async ({ page }) => {
  await openExercise(page, /Extract Middle Slice/);
  await expect(page.getByRole('heading', { name: 'Extract Middle Slice' })).toBeFocused();

  const blank = page.getByRole('textbox', { name: 'Your answer' });
  await page.keyboard.press('Tab');
  await expect(blank).toBeFocused();
  await page.keyboard.type('4');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Feedback' }).getByText('+50 XP')).toBeVisible();
  await expect(blank).toBeFocused();

  const next = page.getByRole('button', { name: 'Next exercise' });
  await expect(next).toBeEnabled();
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Extract Middle Slice');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('actions come back quickly when hint decisions are stuck', async ({ page }) => {
  await openExercise(page, /Loop Boundary Check/);
  await page.getByRole('button', { name: 'Mock Demo Controls' }).click();
  await page.getByRole('button', { name: 'Outage >16s' }).click();

  await page.getByRole('radio', { name: '1 2 3 4' }).check();
  const check = page.getByRole('button', { name: 'Check answer' });
  await check.click();
  await expect(check).toBeDisabled();
  // The hold is 3s; the margin is for a loaded machine, far below the 15s polling limit.
  await expect(check).toBeEnabled({ timeout: 6000 });
  await expect(page.getByRole('button', { name: 'Get a hint' })).toBeEnabled();
  await expect(page.getByText('Checking if a hint can help…')).toBeVisible();
});

test('a hint still appears when an answer is sent before it is processed', async ({ page }) => {
  await openExercise(page, /Loop Boundary Check/);
  const controls = page.getByRole('button', { name: 'Mock Demo Controls', exact: true });
  await controls.click();
  await page.getByRole('button', { name: 'Outage >16s' }).click();
  await page.getByRole('button', { name: 'Collapse Mock Demo Controls' }).click();

  await page.getByRole('radio', { name: '1 2 3 4' }).check();
  const check = page.getByRole('button', { name: 'Check answer' });
  await page.getByRole('button', { name: 'Get a hint' }).click();
  await expect(check).toBeDisabled();
  await expect(check).toBeEnabled({ timeout: 6000 });
  await check.click();
  await expect(page.getByRole('region', { name: 'Feedback' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hint 1' })).toBeHidden();

  // Leaving the outage releases both stuck events; only the newer one is being polled.
  await controls.click();
  await page.getByRole('button', { name: 'Normal 1.2s' }).click();
  await expect(page.getByRole('heading', { name: 'Hint 1' })).toBeVisible();
});

test('skipping keeps each hint on its own exercise', async ({ page }) => {
  await openExercise(page, /Loop Boundary Check/);
  const hints = page.getByRole('article');
  const title = page.getByRole('heading', { level: 1 });
  await page.getByRole('button', { name: 'Get a hint' }).click();
  await expect(hints).toContainText('includes start');

  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(title).toHaveText('Extract Middle Slice');
  await expect(title).toBeFocused();
  await page.getByRole('button', { name: 'Get a hint' }).click();
  await expect(hints).toContainText('list indices');
  await expect(hints).toHaveCount(1);

  // After a remount the hint can only come from the history read, so seeing it means the read is done.
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await row(page, /Extract Middle Slice/).click();
  await expect(hints).toContainText('list indices');
  await expect(hints).toHaveCount(1);

  await page.getByRole('button', { name: 'Dashboard' }).click();
  await row(page, /Loop Boundary Check/).click();
  await expect(hints).toContainText('includes start');
  await expect(hints).toHaveCount(1);
});

test('the exercise page does not overflow a 360px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openExercise(page, /Extract Middle Slice/);
  await page.getByRole('textbox', { name: 'Your answer' }).fill('a_very_long_answer'.repeat(6));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const header = await page.getByRole('button', { name: 'End session' }).boundingBox();
  expect(header!.x + header!.width).toBeLessThanOrEqual(360);
});
