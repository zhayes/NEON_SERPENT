import { expect, test, type Page } from '@playwright/test';

async function openLevel(page: Page, levelId = '1-1') {
  await page.goto('/');
  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await page.getByTestId(`level-node-${levelId}`).click();
  await expect(page.getByTestId('screen-game')).toBeVisible();
  await page.getByTestId('level-intro-start').click();
  await expect(page.getByTestId('level-intro')).toBeHidden({ timeout: 4_000 });
}

async function forceFailure(page: Page) {
  await page.evaluate(() => {
    for (let hit = 0; hit < 3; hit += 1) {
      window.__NEON__?.debug.damage('wall');
    }
  });
  await expect(page.getByTestId('screen-result')).toBeVisible();
}

function scoreValue(text: string | null): number {
  return Number((text ?? '0').replace(/,/g, ''));
}

test('victory shows stars, four reconciling score rows and unlocks the next level', async ({
  page,
}) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await openLevel(page);
  await page.evaluate(() => window.__NEON__?.debug.completeLevel());

  await expect(page.getByTestId('screen-result')).toBeVisible();
  const result = page.getByTestId('screen-result');
  await expect(result).toHaveAttribute('data-outcome', 'complete');
  await expect(result).toHaveAttribute('data-level-id', '1-1');
  await expect(page.getByTestId('result-stars')).toHaveAttribute('data-stars', '3');
  await expect(page.getByTestId('result-stars')).toHaveAttribute('aria-label', '3 / 3 星');

  const ids = [
    'result-breakdown-base',
    'result-breakdown-combo',
    'result-breakdown-time',
    'result-breakdown-extra',
  ] as const;
  const rows = await Promise.all(
    ids.map((id) => page.getByTestId(id).textContent().then(scoreValue)),
  );
  const total = scoreValue(await page.getByTestId('result-score').textContent());
  const best = scoreValue(await page.getByTestId('result-best-score').textContent());

  expect(rows.reduce((sum, value) => sum + value, 0)).toBe(total);
  expect(total).toBeGreaterThan(0);
  expect(best).toBe(total);
  await expect(page.getByTestId('result-new-best')).toBeVisible();

  const next = page.getByTestId('result-next-button');
  await expect(next).toBeEnabled();
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  await next.click();

  await expect(page.getByTestId('screen-game')).toBeVisible();
  await expect(page.getByTestId('game-title')).toContainText('数据流');

  // Cancel the 1-2 intro and inspect the shared progress source on the map.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-campaign')).toBeVisible();
  await expect(page.getByTestId('level-node-1-1')).toContainText('3 / 3 星');
  await expect(page.getByTestId('level-node-1-2')).toBeEnabled();

  expect(messages).toEqual([]);
});

test('failure uses typed copy, disables NEXT with a described hint, and Escape returns to the map', async ({
  page,
}) => {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  await openLevel(page);
  await forceFailure(page);

  await expect(page.getByTestId('screen-result')).toHaveAttribute('data-outcome', 'failed');
  await expect(page.getByTestId('result-stars')).toHaveAttribute('data-stars', '0');
  await expect(page.getByTestId('result-fail-reason')).toHaveAttribute(
    'data-fail-reason',
    'hearts',
  );
  await expect(page.getByTestId('result-fail-reason')).toContainText('生命耗尽');

  const next = page.getByTestId('result-next-button');
  await expect(next).toBeDisabled();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toHaveAttribute('aria-describedby', 'result-next-hint');
  await expect(page.getByTestId('result-next-hint')).not.toBeEmpty();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('screen-campaign')).toBeVisible();

  expect(messages).toEqual([]);
});

test('failure supports Tab to the chapter action and Enter to retry', async ({ page }) => {
  await openLevel(page);
  await forceFailure(page);

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });

  let focused = '';
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');

    if (focused === 'result-chapters-button') {
      break;
    }
  }

  expect(focused).toBe('result-chapters-button');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('screen-campaign')).toBeVisible();

  await page.getByTestId('level-node-1-1').click();
  await expect(page.getByTestId('screen-game')).toBeVisible();
  await page.getByTestId('level-intro-start').click();
  await expect(page.getByTestId('level-intro')).toBeHidden({ timeout: 4_000 });
  await forceFailure(page);

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('screen-game')).toBeVisible();
  await expect(page.getByTestId('screen-result')).toHaveCount(0);
});

test('unlock progress survives a full page reload', async ({ page }) => {
  await openLevel(page);
  await page.evaluate(() => window.__NEON__?.debug.completeLevel());
  await expect(page.getByTestId('screen-result')).toHaveAttribute('data-outcome', 'complete');

  // Wait for the debounced save v1 write instead of sleeping a fixed duration.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('neon-snake.save.v1')))
    .toContain('"1-1"');

  await page.reload();
  await page.getByRole('button', { name: /战役 \/ CAMPAIGN/ }).click();
  await expect(page.getByTestId('screen-campaign')).toBeVisible();

  await expect(page.getByTestId('level-node-1-1')).toContainText('3 / 3 星');
  await expect(page.getByTestId('level-node-1-2')).toBeEnabled();
  await expect(page.getByTestId('level-node-1-2')).toHaveAttribute('data-locked', 'false');
  // Chapter 2 still needs all six chapter-1 clears, even after a reload.
  await expect(page.getByTestId('chapter-tab-2')).toHaveAttribute('data-locked', 'true');
});
