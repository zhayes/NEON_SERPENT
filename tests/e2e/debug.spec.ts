import { expect, test } from '@playwright/test';

test('debug overlay shows live stats and survives a menu round trip', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await page.goto('/?debug=1');
  await page.getByRole('button', { name: /开始游戏/ }).click();

  const overlay = page.getByTestId('debug-overlay');
  await expect(overlay).toBeVisible();
  await expect(page.getByTestId('debug-fps')).toHaveText(/^\d+\.\d$/);
  await expect(page.getByTestId('debug-tick-mean')).toHaveText(/^\d+\.\d{2} ms$/);
  await expect(page.getByTestId('debug-tick-peak')).toHaveText(/^\d+\.\d{2} ms$/);
  await expect(page.getByTestId('debug-entities')).toContainText(/蛇 \d+ \/ 食 \d+/);
  await expect(page.getByTestId('debug-seed')).toContainText(/^endless-/);
  await expect(page.getByTestId('debug-phase')).toHaveText('playing');

  await page.keyboard.press('p');
  await expect(page.getByTestId('debug-phase')).toHaveText('paused');
  await page.getByRole('button', { name: /返回菜单/ }).click();
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  await page.getByRole('button', { name: /开始游戏/ }).click();
  await expect(overlay).toBeVisible();
  await expect(page.getByTestId('debug-phase')).toHaveText('playing');

  expect(messages).toEqual([]);
});
