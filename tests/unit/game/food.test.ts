import { describe, expect, it } from 'vitest';
import { createRng } from '@/game/core/rng';
import { manhattan } from '@/game/core/grid';
import { createFood, findFoodCell, isFoodExpired } from '@/game/systems/food-system';

const BOARD = { cols: 10, rows: 10 } as const;
const HEAD = { x: 5, y: 5 } as const;

describe('food system', () => {
  it('replays the same spawn cell for the same seed', () => {
    const first = findFoodCell({
      board: BOARD,
      head: HEAD,
      direction: 'right',
      occupied: [],
      rng: createRng('spawn'),
    });
    const second = findFoodCell({
      board: BOARD,
      head: HEAD,
      direction: 'right',
      occupied: [],
      rng: createRng('spawn'),
    });

    expect(first).toEqual(second);
  });

  it('never spawns on occupied cells or in front of the head', () => {
    const occupied = [
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
    ];
    const cell = findFoodCell({
      board: BOARD,
      head: HEAD,
      direction: 'right',
      occupied,
      rng: createRng('occupied'),
    });

    expect(cell).not.toBeNull();
    expect(occupied).not.toContainEqual(cell);
    expect(cell).not.toEqual({ x: 6, y: 5 });
    expect(cell).not.toEqual({ x: 7, y: 5 });
  });

  it('keeps normal food at least three cells from the head when possible', () => {
    const cell = findFoodCell({
      board: BOARD,
      head: HEAD,
      direction: 'right',
      occupied: [],
      rng: createRng('distance'),
      minDistance: 3,
    });

    expect(cell).not.toBeNull();

    if (cell) {
      expect(manhattan(cell, HEAD)).toBeGreaterThanOrEqual(3);
    }
  });

  it('returns null when the board has no legal cell', () => {
    const cell = findFoodCell({
      board: { cols: 1, rows: 3 },
      head: { x: 0, y: 1 },
      direction: 'right',
      occupied: [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: 2 },
      ],
      rng: createRng('full'),
    });

    expect(cell).toBeNull();
  });

  it('expires timed food only after its lifetime', () => {
    const golden = createFood(1, 'golden', { x: 1, y: 1 }, 2);

    expect(isFoodExpired(golden, 2)).toBe(false);
    expect(isFoodExpired(golden, 11.9)).toBe(false);
    expect(isFoodExpired(golden, 12)).toBe(true);

    const apple = createFood(2, 'apple', { x: 2, y: 2 }, 0);
    expect(isFoodExpired(apple, 999)).toBe(false);
  });
});
