import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

function collectConsoleMessages(page: Page): string[] {
  const messages: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      messages.push(`${message.type()}: ${message.text()}`);
    }
  });

  return messages;
}

async function readDirection(page: Page): Promise<string | undefined> {
  return page.evaluate(() => window.__NEON__?.debug.snapshot().snake.direction);
}

/**
 * Dispatch a real PointerEvent sequence the same way a touchscreen would.
 * Playwright's touchscreen API only exposes taps, so a swipe is synthesised
 * from the canvas centre with an explicit touch pointerType.
 */
async function swipe(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.getByTestId('game-canvas').boundingBox();

  if (!box) {
    throw new Error('game canvas has no bounding box');
  }

  const startX = Math.round(box.x + box.width / 2);
  const startY = Math.round(box.y + box.height / 2);

  await page.evaluate(
    ({ startX: x, startY: y, dx: deltaX, dy: deltaY }) => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="game-canvas"]');

      if (!canvas) {
        throw new Error('missing canvas');
      }

      const base = {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: 'touch',
        isPrimary: true,
      };

      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          ...base,
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
        }),
      );
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          ...base,
          button: -1,
          buttons: 1,
          clientX: x + deltaX,
          clientY: y + deltaY,
        }),
      );
      canvas.dispatchEvent(
        new PointerEvent('pointerup', {
          ...base,
          button: 0,
          buttons: 0,
          clientX: x + deltaX,
          clientY: y + deltaY,
        }),
      );
    },
    { startX, startY, dx, dy },
  );
}

test('mobile touch: swipe and D-pad share the keyboard input path', async ({ page }) => {
  const messages = collectConsoleMessages(page);

  await page.goto('/?debug=1');
  await page.getByRole('button', { name: /开始游戏/ }).click();

  const game = page.getByTestId('screen-game');
  const canvas = page.getByTestId('game-canvas');
  const dpad = page.getByTestId('game-dpad');

  await expect(game).toHaveAttribute('data-phase', 'playing');
  await expect(canvas).toBeVisible();
  await expect(dpad).toBeVisible();
  await expect(page.getByTestId('dpad-up')).toBeVisible();
  await expect(page.getByTestId('dpad-left')).toBeVisible();
  await expect(page.getByTestId('dpad-right')).toBeVisible();
  await expect(page.getByTestId('dpad-down')).toBeVisible();

  // Gestures must not pan/zoom the page, and the board owns touch entirely.
  expect(await canvas.evaluate((element) => window.getComputedStyle(element).touchAction)).toBe(
    'none',
  );
  expect(
    await page
      .locator('.game__board')
      .evaluate((element) => window.getComputedStyle(element).touchAction),
  ).toBe('none');
  expect(await dpad.evaluate((element) => window.getComputedStyle(element).touchAction)).toBe(
    'none',
  );
  expect(
    await page
      .getByTestId('dpad-up')
      .evaluate((element) => window.getComputedStyle(element).touchAction),
  ).toBe('none');
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain(
    'user-scalable=no',
  );
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain(
    'maximum-scale=1.0',
  );

  const gesturePrevented = await page.evaluate(() => {
    const event = new Event('gesturestart', { bubbles: true, cancelable: true });

    document.dispatchEvent(event);
    return event.defaultPrevented;
  });

  expect(gesturePrevented).toBe(true);

  const viewport = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollY: window.scrollY,
    safeBottom: window
      .getComputedStyle(document.documentElement)
      .getPropertyValue('--safe-bottom')
      .trim(),
  }));

  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.clientWidth);
  expect(viewport.scrollY).toBe(0);
  expect(viewport.safeBottom).not.toBe('');

  // A sub-threshold drag must not turn the snake.
  await expect.poll(() => readDirection(page)).toBe('right');
  await swipe(page, 0, -12);
  await page.waitForTimeout(450);
  expect(await readDirection(page)).toBe('right');

  // A real swipe turns up; keyboard then takes over on the same engine.
  await swipe(page, 0, -48);
  await expect.poll(() => readDirection(page)).toBe('up');

  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => readDirection(page)).toBe('left');

  // The virtual D-pad goes through the exact same pushInput path.
  await page.getByTestId('dpad-down').click();
  await expect.poll(() => readDirection(page)).toBe('down');

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => readDirection(page)).toBe('right');

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(messages).toEqual([]);
});
