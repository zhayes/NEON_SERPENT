import type { BoardSize, Direction, Vec } from './types';

export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export function sameCell(a: Vec, b: Vec): boolean {
  return a.x === b.x && a.y === b.y;
}

export function isInside(board: BoardSize, cell: Vec): boolean {
  return cell.x >= 0 && cell.x < board.cols && cell.y >= 0 && cell.y < board.rows;
}

/** Positive modulo; maps an off-board step onto the opposite edge (docs/03 §1). */
function wrapAxis(value: number, size: number): number {
  return ((value % size) + size) % size;
}

/**
 * The `wrap` modifier only relocates the head. Bodies remain a normal history
 * of cells, so this helper is deliberately independent from tail handling.
 */
export function wrapCell(board: BoardSize, cell: Vec): Vec {
  return { x: wrapAxis(cell.x, board.cols), y: wrapAxis(cell.y, board.rows) };
}

export function manhattan(a: Vec, b: Vec): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function directionVector(direction: Direction): Vec {
  switch (direction) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

export function isOpposite(a: Direction, b: Direction): boolean {
  const delta = directionVector(a);
  const other = directionVector(b);
  return delta.x === -other.x && delta.y === -other.y;
}

export function addCell(cell: Vec, direction: Direction): Vec {
  const delta = directionVector(direction);
  return { x: cell.x + delta.x, y: cell.y + delta.y };
}

export function cellKey(cell: Vec): string {
  return `${cell.x},${cell.y}`;
}

export function cellsEqual(a: readonly Vec[], b: readonly Vec[]): boolean {
  if (a.length !== b.length) {
    return false;
  }

  return a.every((cell, index) => {
    const other = b[index];
    return other !== undefined && sameCell(cell, other);
  });
}
