import {
  FOOD_GROWTH,
  FOOD_LIFETIMES,
  FOOD_MIN_DIST_HEAD,
  FOOD_MIN_DIST_RARE,
} from '../core/config';
import { addCell, cellKey, isInside, manhattan, sameCell } from '../core/grid';
import type { Rng } from '../core/rng';
import type { BoardSize, Direction, Food, FoodKind, Vec } from '../core/types';

export interface FoodPlacementOptions {
  readonly board: BoardSize;
  readonly head: Vec;
  readonly direction: Direction;
  readonly occupied: readonly Vec[];
  readonly rng: Rng;
  readonly minDistance?: number;
}

export function minDistanceFor(kind: FoodKind): number {
  return kind === 'golden' || kind === 'prism' ? FOOD_MIN_DIST_RARE : FOOD_MIN_DIST_HEAD;
}

export function foodLifetime(kind: FoodKind): number | null {
  return FOOD_LIFETIMES[kind];
}

export function foodGrowth(kind: FoodKind): number {
  return FOOD_GROWTH[kind];
}

export function createFood(id: number, kind: FoodKind, cell: Vec, nowSec: number): Food {
  const lifetime = foodLifetime(kind);

  return {
    id,
    kind,
    cell: { x: cell.x, y: cell.y },
    spawnedAtSec: nowSec,
    expiresAtSec: lifetime === null ? null : nowSec + lifetime,
  };
}

export function isFoodExpired(food: Food, nowSec: number): boolean {
  return food.expiresAtSec !== null && nowSec >= food.expiresAtSec;
}

function blockedCells(options: FoodPlacementOptions): Set<string> {
  const blocked = new Set<string>();

  for (const cell of options.occupied) {
    blocked.add(cellKey(cell));
  }

  // Never spawn directly in front of the head; it would feel like a free gift.
  const first = addCell(options.head, options.direction);
  const second = addCell(first, options.direction);
  blocked.add(cellKey(first));
  blocked.add(cellKey(second));

  return blocked;
}

/**
 * Picks a uniformly random free cell. Distance is relaxed from the requested
 * minimum down to 1 before giving up, matching docs/03 §3.1.
 */
export function findFoodCell(options: FoodPlacementOptions): Vec | null {
  const minDistance = options.minDistance ?? FOOD_MIN_DIST_HEAD;
  const blocked = blockedCells(options);
  const candidates: Vec[] = [];

  for (let y = 0; y < options.board.rows; y += 1) {
    for (let x = 0; x < options.board.cols; x += 1) {
      const cell = { x, y };

      if (blocked.has(cellKey(cell))) {
        continue;
      }

      candidates.push(cell);
    }
  }

  for (let distance = Math.max(1, minDistance); distance >= 1; distance -= 1) {
    const eligible = candidates.filter((cell) => manhattan(cell, options.head) >= distance);

    if (eligible.length > 0) {
      return eligible[options.rng.int(0, eligible.length)] ?? null;
    }
  }

  return null;
}

export function findFoodAt(foods: readonly Food[], cell: Vec): Food | undefined {
  return foods.find((food) => sameCell(food.cell, cell));
}

export function isCellFree(
  board: BoardSize,
  foods: readonly Food[],
  occupied: readonly Vec[],
  cell: Vec,
): boolean {
  return (
    isInside(board, cell) &&
    !occupied.some((entry) => sameCell(entry, cell)) &&
    !foods.some((food) => sameCell(food.cell, cell))
  );
}
