import { TOUCH_SWIPE_THRESHOLD_PX } from '../core/config';
import type { Direction } from '../core/types';

/**
 * Pure swipe recogniser shared by the canvas touch layer and its unit tests.
 * It never reads the DOM: the caller feeds pointer coordinates and forwards
 * the returned direction to the engine input buffer, so keyboard and touch
 * share exactly the same queue (docs/02 §8).
 */
export class TouchSwipe {
  private tracking = false;
  private emitted = false;
  private originX = 0;
  private originY = 0;
  private readonly thresholdPx: number;

  constructor(thresholdPx: number = TOUCH_SWIPE_THRESHOLD_PX) {
    this.thresholdPx = Math.max(1, thresholdPx);
  }

  get active(): boolean {
    return this.tracking;
  }

  begin(x: number, y: number): void {
    this.tracking = true;
    this.emitted = false;
    this.originX = x;
    this.originY = y;
  }

  /**
   * Emits at most one direction per gesture. The dominant axis wins; a tie
   * resolves horizontally so a plain 24px horizontal flick is never lost.
   */
  move(x: number, y: number): Direction | null {
    if (!this.tracking || this.emitted) {
      return null;
    }

    const dx = x - this.originX;
    const dy = y - this.originY;

    if (Math.abs(dx) < this.thresholdPx && Math.abs(dy) < this.thresholdPx) {
      return null;
    }

    this.emitted = true;

    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx >= 0 ? 'right' : 'left';
    }

    return dy >= 0 ? 'down' : 'up';
  }

  end(): void {
    this.tracking = false;
    this.emitted = false;
  }
}
