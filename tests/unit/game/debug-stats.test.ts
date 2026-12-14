import { describe, expect, it } from 'vitest';
import { RollingStats } from '@/game/core/debug-stats';

describe('RollingStats', () => {
  it('reports zeros for an empty window', () => {
    const stats = new RollingStats(4);

    expect(stats.size).toBe(0);
    expect(stats.capacity).toBe(4);
    expect(stats.mean()).toBe(0);
    expect(stats.peak()).toBe(0);
    expect(stats.max()).toBe(0);
  });

  it('computes the arithmetic mean of the samples', () => {
    const stats = new RollingStats(4);

    stats.push(1);
    stats.push(2);
    stats.push(3);

    expect(stats.size).toBe(3);
    expect(stats.mean()).toBe(2);
  });

  it('tracks the peak and max sample in the window', () => {
    const stats = new RollingStats(4);

    stats.push(0.4);
    stats.push(1.8);
    stats.push(0.9);

    expect(stats.peak()).toBe(1.8);
    expect(stats.max()).toBe(1.8);
  });

  it('evicts the oldest samples when the window rolls over', () => {
    const stats = new RollingStats(3);

    stats.push(10);
    stats.push(20);
    stats.push(30);
    stats.push(40);

    expect(stats.size).toBe(3);
    expect(stats.mean()).toBe(30);
    expect(stats.peak()).toBe(40);

    stats.push(5);

    expect(stats.size).toBe(3);
    expect(stats.mean()).toBe(25);
    expect(stats.peak()).toBe(40);
    expect(stats.max()).toBe(40);
  });

  it('lets a departing peak be replaced by the next highest sample', () => {
    const stats = new RollingStats(3);

    stats.push(100);
    stats.push(2);
    stats.push(3);
    expect(stats.peak()).toBe(100);

    stats.push(4);

    expect(stats.peak()).toBe(4);
    expect(stats.max()).toBe(4);
  });

  it('ignores non-finite samples instead of poisoning the window', () => {
    const stats = new RollingStats(3);

    stats.push(2);
    stats.push(Number.NaN);
    stats.push(Number.POSITIVE_INFINITY);
    stats.push(4);

    expect(stats.size).toBe(2);
    expect(stats.mean()).toBe(3);
    expect(stats.peak()).toBe(4);
  });

  it('clears all samples on reset', () => {
    const stats = new RollingStats(2);

    stats.push(5);
    stats.push(6);
    stats.reset();

    expect(stats.size).toBe(0);
    expect(stats.mean()).toBe(0);
    expect(stats.peak()).toBe(0);
  });

  it('rejects an invalid window size', () => {
    expect(() => new RollingStats(0)).toThrow(RangeError);
    expect(() => new RollingStats(-1)).toThrow(RangeError);
    expect(() => new RollingStats(1.5)).toThrow(RangeError);
  });
});
