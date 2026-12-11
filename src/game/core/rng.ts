export interface RngSnapshot {
  readonly seedHash: number;
  readonly state: number;
  readonly calls: number;
}

export interface Rng {
  readonly seed: string;
  next(): number;
  int(minInclusive: number, maxExclusive: number): number;
  snapshot(): RngSnapshot;
}

export function hashSeed(seed: string): number {
  let hash = 1779033703 ^ seed.length;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/**
 * Deterministic RNG (xmur3 seed hash + mulberry32). The engine must never use
 * Math.random or wall-clock values, so every random decision goes through this.
 */
export function createRng(seed: string): Rng {
  const seedHash = hashSeed(seed);
  let state = seedHash;
  let calls = 0;

  const next = (): number => {
    calls += 1;
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };

  return {
    seed,
    next,
    int(minInclusive: number, maxExclusive: number): number {
      if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive)) {
        throw new RangeError('Rng.int requires integer bounds');
      }
      if (maxExclusive <= minInclusive) {
        throw new RangeError('Rng.int requires maxExclusive > minInclusive');
      }
      return minInclusive + Math.floor(next() * (maxExclusive - minInclusive));
    },
    snapshot(): RngSnapshot {
      return { seedHash, state, calls };
    },
  };
}
