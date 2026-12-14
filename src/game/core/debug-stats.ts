const DEFAULT_WINDOW_SIZE = 120;

/**
 * Fixed-window statistics for debug measurements (FPS, tick duration).
 *
 * The sample buffer is allocated once in the constructor and `push` only
 * writes into that buffer, so callers can feed it from a render loop without
 * creating garbage. All readouts describe the current window; old samples are
 * evicted in insertion order.
 */
export class RollingStats {
  private readonly samples: Float64Array;
  private readonly windowSize: number;
  private cursor = 0;
  private filled = 0;
  private sum = 0;

  constructor(windowSize = DEFAULT_WINDOW_SIZE) {
    if (!Number.isInteger(windowSize) || windowSize <= 0) {
      throw new RangeError('RollingStats windowSize must be a positive integer');
    }

    this.windowSize = windowSize;
    this.samples = new Float64Array(windowSize);
  }

  get capacity(): number {
    return this.windowSize;
  }

  get size(): number {
    return this.filled;
  }

  /** Adds one sample, replacing the oldest value once the window is full. */
  push(value: number): void {
    if (!Number.isFinite(value)) {
      return;
    }

    if (this.filled === this.windowSize) {
      this.sum -= this.samples[this.cursor] ?? 0;
    } else {
      this.filled += 1;
    }

    this.samples[this.cursor] = value;
    this.sum += value;
    this.cursor = (this.cursor + 1) % this.windowSize;
  }

  /** Arithmetic mean of the samples currently in the window. */
  mean(): number {
    return this.filled === 0 ? 0 : this.sum / this.filled;
  }

  /** Highest sample currently in the window. */
  peak(): number {
    return this.max();
  }

  /** Alias of `peak`; retained so both names in the debug contract resolve. */
  max(): number {
    if (this.filled === 0) {
      return 0;
    }

    let highest = Number.NEGATIVE_INFINITY;

    for (let index = 0; index < this.filled; index += 1) {
      const sample = this.samples[index] ?? Number.NEGATIVE_INFINITY;

      if (sample > highest) {
        highest = sample;
      }
    }

    return highest;
  }

  reset(): void {
    this.samples.fill(0);
    this.cursor = 0;
    this.filled = 0;
    this.sum = 0;
  }
}
