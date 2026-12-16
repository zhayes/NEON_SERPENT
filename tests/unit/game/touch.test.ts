import { describe, expect, it } from 'vitest';
import { TOUCH_SWIPE_THRESHOLD_PX } from '@/game/core/config';
import { TouchSwipe } from '@/game/input/touch';

describe('TouchSwipe', () => {
  it('keeps the documented 24 CSS px threshold', () => {
    expect(TOUCH_SWIPE_THRESHOLD_PX).toBe(24);
  });

  it('ignores movement below the threshold in every direction', () => {
    const swipe = new TouchSwipe();

    swipe.begin(100, 100);
    expect(swipe.move(100, 77)).toBeNull();
    expect(swipe.move(123, 100)).toBeNull();
    expect(swipe.move(100, 123)).toBeNull();
    expect(swipe.move(77, 100)).toBeNull();
    expect(swipe.active).toBe(true);
  });

  it('registers exactly at 24 px once the dominant axis is reached', () => {
    const swipe = new TouchSwipe();

    swipe.begin(100, 100);
    expect(swipe.move(100, 76)).toBe('up');
    expect(swipe.move(100, 40)).toBeNull();
  });

  it('picks the dominant axis for diagonal flicks', () => {
    const horizontal = new TouchSwipe();
    horizontal.begin(10, 10);
    expect(horizontal.move(50, 30)).toBe('right');

    const vertical = new TouchSwipe();
    vertical.begin(10, 10);
    expect(vertical.move(30, -40)).toBe('up');
  });

  it('resolves a 45-degree tie horizontally', () => {
    const swipe = new TouchSwipe();

    swipe.begin(10, 10);
    expect(swipe.move(34, 34)).toBe('right');
  });

  it('maps all four cardinal directions', () => {
    const directions = [
      { dx: 40, dy: 0, expected: 'right' },
      { dx: -40, dy: 0, expected: 'left' },
      { dx: 0, dy: -40, expected: 'up' },
      { dx: 0, dy: 40, expected: 'down' },
    ] as const;

    for (const { dx, dy, expected } of directions) {
      const swipe = new TouchSwipe();
      swipe.begin(100, 100);
      expect(swipe.move(100 + dx, 100 + dy)).toBe(expected);
    }
  });

  it('emits at most one direction per gesture until the finger lifts', () => {
    const swipe = new TouchSwipe();

    swipe.begin(100, 100);
    expect(swipe.move(100, 60)).toBe('up');
    expect(swipe.move(100, 30)).toBeNull();
    expect(swipe.move(150, 30)).toBeNull();

    swipe.end();
    expect(swipe.active).toBe(false);
    expect(swipe.move(0, 0)).toBeNull();

    swipe.begin(100, 100);
    expect(swipe.move(140, 100)).toBe('right');
  });

  it('can reuse the recogniser with custom thresholds and repeated gestures', () => {
    const swipe = new TouchSwipe(10);

    swipe.begin(0, 0);
    expect(swipe.move(9, 9)).toBeNull();
    expect(swipe.move(0, 10)).toBe('down');

    swipe.end();
    swipe.begin(50, 50);
    expect(swipe.move(40, 50)).toBe('left');
  });
});
