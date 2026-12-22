import { expect, test } from '@playwright/test';

test('demo student gets a hint after three wrong answers and earns XP', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Demo Student/ }).click();
  await page.getByRole('button', { name: /Loop Boundary Check/ }).click();

  const support = page.getByRole('complementary', { name: 'Adaptive hints and support' });
  const submit = page.getByRole('button', { name: 'Submit Answer' });

  await page.getByRole('radio', { name: /^B/ }).check();
  // Each attempt is processed asynchronously: wait for its result before the next one.
  for (const count of [1, 2]) {
    await submit.click();
    await expect(support.getByText(`${count} of 3 consecutive`)).toBeVisible();
  }
  await submit.click();
  await expect(support.getByText('Hint #1')).toBeVisible();

  await page.getByRole('radio', { name: /^A/ }).check();
  await submit.click();
  await expect(page.getByText('+50 XP confirmed')).toBeVisible();
  await expect(page.getByRole('banner').getByText('50 XP', { exact: true })).toBeVisible();
});
