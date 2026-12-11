import { expect, test } from '@playwright/test';

test('endless run renders, pauses on keyboard/blur and returns to menu', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: /开始游戏/ }).click();

  await expect(page.getByTestId('screen-game')).toBeVisible();
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await expect(page.getByTestId('hud-score')).toHaveText('0');
  await expect(page.getByTestId('hud-hearts')).toContainText('♥');

  await page.keyboard.press('p');
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();
  await page.getByTestId('game-resume-button').click();
  await expect(page.getByTestId('game-pause-overlay')).toBeHidden();

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();
  await page.getByTestId('game-resume-button').click();
  await expect(page.getByTestId('game-pause-overlay')).toBeHidden();

  await page.keyboard.press('p');
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();
  await page.getByRole('button', { name: /返回菜单/ }).click();
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  expect(messages).toEqual([]);
});

test('wall collision ends the run and retry starts a fresh game', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /开始游戏/ }).click();
  await expect(page.getByTestId('screen-game')).toBeVisible();

  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('screen-result')).toBeVisible({ timeout: 6_000 });
  await expect(page.getByTestId('result-score')).toHaveText('0');
  await expect(page.getByTestId('result-best')).toContainText('0');

  await page.getByTestId('result-retry-button').click();
  await expect(page.getByTestId('screen-game')).toBeVisible();
  await expect(page.getByTestId('hud-score')).toHaveText('0');
});
