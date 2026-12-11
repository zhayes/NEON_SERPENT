import { expect, test } from '@playwright/test';

test('main menu enters settings and returns without console errors', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await page.goto('/');

  await expect(page.getByTestId('screen-menu')).toBeVisible();
  await expect(page.locator('canvas.neon-backdrop')).toBeVisible();
  await expect(page.getByText('★ 0 / 90')).toBeVisible();

  await page.getByRole('button', { name: /设置 \/ SETTINGS/ }).click();
  await expect(page.getByTestId('screen-settings')).toBeVisible();

  await page.getByRole('button', { name: /返回主菜单/ }).click();
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  expect(messages).toEqual([]);
});

test('menu does not overflow horizontally at 360x640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');

  const size = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));

  expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth);
  await expect(page.getByTestId('screen-menu')).toBeVisible();
});
