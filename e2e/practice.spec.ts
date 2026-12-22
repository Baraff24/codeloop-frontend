import { expect, test, type Page } from '@playwright/test';

async function openExercise(page: Page, title: RegExp) {
  await page.goto('/login');
  await page.getByRole('button', { name: /Demo Student/ }).click();
  await page.getByRole('button', { name: title }).click();
}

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

test('a hint of a skipped exercise is still there after coming back', async ({ page }) => {
  await openExercise(page, /Loop Boundary Check/);
  await page.getByRole('button', { name: 'Get a hint' }).click();
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: /Extract Middle Slice/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Extract Middle Slice');
  await expect(page.getByRole('heading', { name: 'Hint 1' })).toBeHidden();

  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByRole('button', { name: /Loop Boundary Check/ }).click();
  await expect(page.getByRole('heading', { name: 'Hint 1' })).toBeVisible();
});

test('the exercise page does not overflow a 360px screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openExercise(page, /Extract Middle Slice/);
  await page.getByRole('textbox', { name: 'Your answer' }).fill('a_very_long_answer'.repeat(6));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const header = await page.getByRole('button', { name: 'End session' }).boundingBox();
  expect(header!.x + header!.width).toBeLessThanOrEqual(360);
});
