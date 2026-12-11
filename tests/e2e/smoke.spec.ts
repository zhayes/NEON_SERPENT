import { expect, test } from '@playwright/test';

test('app shell boots without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });

  await page.goto('/');

  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.getByTestId('app-title')).toContainText('NEON SERPENT');
  expect(errors).toEqual([]);
});
