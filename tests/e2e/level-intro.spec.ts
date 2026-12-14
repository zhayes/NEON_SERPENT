import { expect, test, type Page } from '@playwright/test';

async function openLevel(page: Page, levelId = '1-1') {
  await page.goto('/');
  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await page.getByTestId(`level-node-${levelId}`).click();
  await expect(page.getByTestId('screen-game')).toBeVisible();
}

test('level intro shows level data and does not tick before the countdown ends', async ({
  page,
}) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await openLevel(page);

  const screen = page.getByTestId('screen-game');
  const intro = page.getByTestId('level-intro');

  await expect(intro).toBeVisible();
  await expect(intro).toHaveAttribute('data-stage', 'card');
  await expect(screen).toHaveAttribute('data-phase', 'intro');
  await expect(screen).toHaveAttribute('data-tick', '0');
  await expect(page.getByTestId('level-intro-objective')).toContainText('收集 5 个食物');
  await expect(page.getByTestId('game-title')).toContainText('初次连接');
  await expect(intro).toContainText('方向键 / WASD 转向');

  await page.getByTestId('level-intro-start').click();
  await expect(intro).toHaveAttribute('data-stage', 'countdown');
  await expect(page.getByTestId('level-intro-count')).toHaveText('3');
  await expect(screen).toHaveAttribute('data-phase', 'intro');
  await expect(screen).toHaveAttribute('data-tick', '0');

  // Still inside the 1.2s window: the engine must remain untouched.
  await expect(screen).toHaveAttribute('data-tick', '0');

  await expect(intro).toBeHidden({ timeout: 4_000 });
  await expect(screen).toHaveAttribute('data-phase', 'playing');
  await expect
    .poll(async () => Number(await screen.getAttribute('data-tick')), { timeout: 3_000 })
    .toBeGreaterThan(0);

  expect(messages).toEqual([]);
});

test('Escape cancels the countdown and returns to the chapter screen without listeners', async ({
  page,
}) => {
  await openLevel(page);

  await page.getByTestId('level-intro-start').click();
  await expect(page.getByTestId('level-intro')).toHaveAttribute('data-stage', 'countdown');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await expect(page.getByTestId('screen-game')).toHaveCount(0);

  // Only the campaign Escape listener should remain: it returns to the menu.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-menu')).toBeVisible();
});

test('system reduced motion disables the countdown scale animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLevel(page);

  const intro = page.getByTestId('level-intro');
  await expect(intro).toHaveAttribute('data-reduced-motion', 'true');

  await page.getByTestId('level-intro-start').click();
  const count = page.getByTestId('level-intro-count').locator('span');
  await expect(count).toHaveText('3');
  await expect
    .poll(() => count.evaluate((element) => getComputedStyle(element).animationName))
    .toBe('none');
});

test('in-game reduced motion setting is respected by the intro', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /设置 \/ SETTINGS/ }).click();
  await expect(page.getByTestId('screen-settings')).toBeVisible();
  await page.getByTestId('settings-reduced-motion').click();
  await expect(page.getByTestId('settings-reduced-motion')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /返回主菜单/ }).click();
  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await page.getByTestId('level-node-1-1').click();

  await expect(page.getByTestId('level-intro')).toHaveAttribute('data-reduced-motion', 'true');
  await page.getByTestId('level-intro-start').click();

  const count = page.getByTestId('level-intro-count').locator('span');
  await expect(count).toHaveText('3');
  await expect
    .poll(() => count.evaluate((element) => getComputedStyle(element).animationName))
    .toBe('none');
});
