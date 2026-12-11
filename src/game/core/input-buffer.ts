import { INPUT_BUFFER_SIZE } from './config';
import { isOpposite } from './grid';
import type { Direction } from './types';

/**
 * A movement queue capped at two entries. Pushes are compared with the queue
 * tail (or the snake's current direction when empty); ticks consume one entry.
 */
export class InputBuffer {
  private readonly queue: Direction[] = [];
  private readonly capacity: number;

  constructor(capacity: number = INPUT_BUFFER_SIZE) {
    this.capacity = Math.max(1, capacity);
  }

  get length(): number {
    return this.queue.length;
  }

  get pending(): readonly Direction[] {
    return [...this.queue];
  }

  push(direction: Direction, currentDirection?: Direction): boolean {
    const reference = this.queue[this.queue.length - 1] ?? currentDirection;

    if (reference === direction) {
      return false;
    }

    if (reference !== undefined && isOpposite(reference, direction)) {
      return false;
    }

    if (this.queue.length >= this.capacity) {
      this.queue.shift();
    }

    this.queue.push(direction);
    return true;
  }

  next(currentDirection: Direction): Direction | undefined {
    while (this.queue.length > 0) {
      const direction = this.queue.shift();

      if (direction !== undefined && !isOpposite(currentDirection, direction)) {
        return direction;
      }
    }

    return undefined;
  }

  clear(): void {
    this.queue.length = 0;
  }
}
