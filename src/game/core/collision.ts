import { sameCell } from './grid';
import type { Vec } from './types';

export type CollisionKind = 'wall' | 'self';

export interface CollisionResult {
  readonly kind: CollisionKind | null;
  readonly cell: Vec;
}

export function collidesWithSelf(cells: readonly Vec[], head: Vec, willGrow: boolean): boolean {
  // The tail vacates its cell this tick when growth is zero, so entering it is safe.
  const lastIndex = willGrow ? cells.length : cells.length - 1;

  for (let index = 0; index < lastIndex; index += 1) {
    const cell = cells[index];

    if (cell && sameCell(cell, head)) {
      return true;
    }
  }

  return false;
}
