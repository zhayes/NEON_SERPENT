import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from '@/game/core/rng';

describe('rng', () => {
  it('replays the same sequence for the same seed', () => {
    const first = createRng('neon-serpent');
    const second = createRng('neon-serpent');

    const firstSequence = [first.next(), first.next(), first.next(), first.next()];
    const secondSequence = [second.next(), second.next(), second.next(), second.next()];

    expect(firstSequence).toEqual(secondSequence);
  });

  it('produces a different sequence for a different seed', () => {
    const first = createRng('seed-a');
    const second = createRng('seed-b');

    expect(first.next()).not.toBe(second.next());
    expect(hashSeed('seed-a')).not.toBe(hashSeed('seed-b'));
  });

  it('keeps integer draws inside the requested half-open range', () => {
    const rng = createRng('bounds');
    const draws = Array.from({ length: 500 }, () => rng.int(3, 11));

    expect(draws.every((value) => Number.isInteger(value) && value >= 3 && value < 11)).toBe(true);
  });

  it('rejects invalid integer bounds', () => {
    const rng = createRng('invalid');

    expect(() => rng.int(5, 5)).toThrow(RangeError);
    expect(() => rng.int(1.5, 3)).toThrow(RangeError);
  });

  it('exposes a replayable snapshot', () => {
    const rng = createRng('snapshot');
    rng.next();
    rng.next();

    expect(rng.snapshot()).toEqual({
      seedHash: hashSeed('snapshot'),
      state: rng.snapshot().state,
      calls: 2,
    });
  });
});
