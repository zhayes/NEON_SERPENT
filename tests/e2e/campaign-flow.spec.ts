import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 720 } });

interface CountdownProbe {
  readonly seen: string[];
  readonly observer: MutationObserver;
}

type ProbeWindow = Window & { __countdownProbe?: CountdownProbe };

function collectConsoleMessages(page: Page): string[] {
  const messages: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  return messages;
}

/**
 * Record the count text as React swaps 3 → 2 → 1. Polling a locator can miss
 * one of the 400ms steps on a busy CI machine, so observe mutations instead.
 */
async function installCountdownProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    const read = (): void => {
      const node = document.querySelector('[data-testid="level-intro-count"]');
      const value = node?.textContent?.trim() ?? '';

      if (value && seen[seen.length - 1] !== value) {
        seen.push(value);
      }
    };
    const observer = new MutationObserver(read);

    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    read();
    (window as ProbeWindow).__countdownProbe = { seen, observer };
  });
}

async function readCountdownProbe(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const probe = (window as ProbeWindow).__countdownProbe;

    probe?.observer.disconnect();
    return probe?.seen ?? [];
  });
}

test('campaign flow: menu → 1-1 intro/countdown → pause → chapters → menu', async ({ page }) => {
  const messages = collectConsoleMessages(page);

  await page.goto('/');
  await expect(page.getByTestId('screen-menu')).toBeVisible();

  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await expect(page.getByTestId('chapter-tab-1')).toHaveAttribute('aria-pressed', 'true');

  const firstLevel = page.getByTestId('level-node-1-1');
  const lockedNext = page.getByTestId('level-node-1-2');

  await expect(firstLevel).toBeEnabled();
  await expect(lockedNext).toBeDisabled();
  await expect(lockedNext).toHaveAttribute('data-locked', 'true');
  await expect(lockedNext).toContainText('锁定');

  await firstLevel.click();
  await expect(page.getByTestId('screen-game')).toBeVisible();

  const intro = page.getByTestId('level-intro');

  await expect(intro).toHaveAttribute('data-stage', 'card');
  await expect(page.getByTestId('game-title')).toContainText('初次连接');

  await installCountdownProbe(page);
  await page.getByTestId('level-intro-start').click();
  await expect(intro).toHaveAttribute('data-stage', 'countdown');
  await expect(page.getByTestId('level-intro-count')).toHaveText('3');

  await expect(intro).toBeHidden({ timeout: 4_000 });

  const game = page.getByTestId('screen-game');

  await expect(game).toHaveAttribute('data-phase', 'playing');
  await expect
    .poll(async () => Number(await game.getAttribute('data-tick')), { timeout: 3_000 })
    .toBeGreaterThan(0);

  const seen = await readCountdownProbe(page);

  expect(seen).toEqual(expect.arrayContaining(['3', '2', '1']));
  expect(seen.indexOf('3')).toBeLessThan(seen.indexOf('2'));
  expect(seen.indexOf('2')).toBeLessThan(seen.indexOf('1'));

  await page.keyboard.press('p');
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();

  const chaptersButton = page.getByTestId('game-chapters-button');

  await expect(chaptersButton).toBeVisible();
  await expect(chaptersButton).toHaveAccessibleName(/返回章节 \/ CHAPTERS/);
  await chaptersButton.click();

  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await expect(page.getByTestId('screen-game')).toHaveCount(0);

  // The run was never cleared, so 1-2 must stay locked after the round trip.
  await expect(page.getByTestId('level-node-1-2')).toBeDisabled();
  await expect(page.getByTestId('level-node-1-2')).toHaveAttribute('data-locked', 'true');

  await page.getByTestId('campaign-back-button').click();
  await expect(page.getByTestId('screen-menu')).toBeVisible();
  await expect(page.getByTestId('screen-game')).toHaveCount(0);
  await expect(page.getByTestId('game-canvas')).toHaveCount(0);

  // A stale key listener must not resurrect the unmounted game screen.
  await page.keyboard.press('p');
  await expect(page.getByTestId('screen-game')).toHaveCount(0);

  expect(messages).toEqual([]);
});

test('endless pause keeps its existing actions without the chapter return', async ({ page }) => {
  const messages = collectConsoleMessages(page);

  await page.goto('/');
  await page.getByRole('button', { name: /开始游戏/ }).click();

  const game = page.getByTestId('screen-game');

  await expect(game).toBeVisible();
  await expect(game).toHaveAttribute('data-phase', 'playing');

  await page.keyboard.press('p');
  await expect(page.getByTestId('game-pause-overlay')).toBeVisible();
  await expect(page.getByTestId('game-chapters-button')).toHaveCount(0);
  await expect(page.getByTestId('game-resume-button')).toBeVisible();
  await expect(page.getByRole('button', { name: /重开 \/ RESTART/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /返回菜单 \/ MENU/ })).toBeVisible();

  await page.getByTestId('game-resume-button').click();
  await expect(page.getByTestId('game-pause-overlay')).toBeHidden();

  expect(messages).toEqual([]);
});
