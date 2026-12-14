import { expect, test, type Page } from '@playwright/test';

async function openCampaign(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
}

async function tabToLevelNode(page: Page, levelId: string): Promise<boolean> {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  for (let attempt = 0; attempt < 12; attempt += 1) {
    await page.keyboard.press('Tab');
    const focusedTestId = await page.evaluate(
      () => document.activeElement?.getAttribute('data-testid') ?? '',
    );

    if (focusedTestId === `level-node-${levelId}`) {
      return true;
    }
  }

  return false;
}

test('campaign selection shows five chapters and unlocks only 1-1', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await openCampaign(page);

  for (let chapter = 1; chapter <= 5; chapter += 1) {
    await expect(page.getByTestId(`chapter-tab-${chapter}`)).toBeVisible();
  }

  await expect(page.getByTestId('chapter-tab-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('chapter-tab-2')).toHaveAttribute('data-locked', 'true');
  await expect(page.getByTestId('chapter-tab-1')).toHaveAttribute('data-locked', 'false');

  const firstLevel = page.getByTestId('level-node-1-1');
  const lockedLevel = page.getByTestId('level-node-1-2');

  await expect(firstLevel).toBeEnabled();
  await expect(firstLevel).toContainText('初次连接');
  await expect(firstLevel).toContainText('0 / 3 星');
  await expect(firstLevel).toContainText('最佳 0');
  await expect(firstLevel).toHaveAttribute('aria-label', /初次连接.*可进入.*0 \/ 3 星/);

  await expect(lockedLevel).toBeDisabled();
  await expect(lockedLevel).toHaveAttribute('aria-disabled', 'true');
  await expect(lockedLevel).toContainText('锁定');
  await expect(lockedLevel).toHaveAttribute('aria-label', /数据流.*已锁定.*0 \/ 3 星/);

  // Locked chapters can be inspected, but every node inside stays locked.
  await page.getByTestId('chapter-tab-2').click();
  await expect(page.getByTestId('chapter-tab-2')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('level-node-2-1')).toBeDisabled();
  await expect(page.getByTestId('campaign-chapter-hint')).toContainText('完成上一章全部 6 关');

  await page.getByTestId('chapter-tab-1').click();

  expect(messages).toEqual([]);
});

test('campaign is keyboard playable and Escape returns to the menu', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await openCampaign(page);

  expect(await tabToLevelNode(page, '1-1')).toBe(true);
  await expect(page.getByTestId('level-node-1-1')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('screen-game')).toBeVisible();
  await expect(page.getByTestId('level-intro')).toBeVisible();

  await page.getByTestId('level-intro-start').click();
  await expect(page.getByTestId('level-intro')).toBeHidden({ timeout: 4_000 });

  await page.keyboard.press('p');
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();
  await page.getByRole('button', { name: /返回菜单/ }).click();
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  expect(messages).toEqual([]);
});

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1920, height: 1080 },
]) {
  test(`campaign does not overflow horizontally at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openCampaign(page);

    const size = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth);
    await expect(page.getByTestId('chapter-tab-5')).toBeVisible();
    await expect(page.getByTestId('level-node-1-1')).toBeVisible();
  });
}
