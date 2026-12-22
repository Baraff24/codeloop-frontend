import { expect, test } from '@playwright/test';

test('the demo explains a solution only after a correct answer', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveCount(0);
  await page.getByRole('button', { name: /Demo Student/ }).click();
  await page.getByRole('listitem').getByRole('button', { name: /Loop Boundary Check/ }).click();
  const feedback = page.getByRole('region', { name: 'Feedback' });
  const why = feedback.getByRole('heading', { name: 'Why it works' });

  await page.getByRole('radio', { name: '1 2 3 4' }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(feedback.getByText('Not quite')).toBeVisible();
  await expect(why).toHaveCount(0);

  await page.getByRole('radio', { name: '1 2 3', exact: true }).check();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(why).toBeVisible();
  await expect(page.getByText('Preparing your next exercise…')).toBeVisible();
  await expect(feedback).toContainText('stops before 4');
});
