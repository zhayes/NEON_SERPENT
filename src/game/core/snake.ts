import { collidesWithSelf, type CollisionKind } from './collision';
import {
  addCell,
  directionVector,
  isInside,
  isOpposite,
  manhattan,
  sameCell,
  wrapCell,
} from './grid';
import type { BoardSize, Direction, Snake, Vec } from './types';

export interface SnakeStepOutcome {
  readonly snake: Snake;
  readonly head: Vec;
  readonly grew: boolean;
  readonly collision: CollisionKind | null;
}

export function createSnake(head: Vec, direction: Direction, length: number): Snake {
  const backward = directionVector(
    direction === 'up'
      ? 'down'
      : direction === 'down'
        ? 'up'
        : direction === 'left'
          ? 'right'
          : 'left',
  );
  const cells: Vec[] = [];

  for (let index = 0; index < Math.max(1, length); index += 1) {
    cells.push({ x: head.x + backward.x * index, y: head.y + backward.y * index });
  }

  return {
    cells,
    direction,
    growth: 0,
    alive: true,
    invulnUntilSec: 0,
  };
}

export function nextHead(snake: Snake, direction: Direction): Vec {
  const head = snake.cells[0];

  if (!head) {
    throw new Error('Snake has no head cell');
  }

  return addCell(head, direction);
}

export function resolveDirection(snake: Snake, requested: Direction): Direction {
  return isOpposite(snake.direction, requested) ? snake.direction : requested;
}

/**
 * Advances one logic tick. This is the primitive used by the engine; it does
 * not know about food, scoring or rendering.
 */
export function advanceSnake(
  snake: Snake,
  requestedDirection: Direction,
  board: BoardSize,
  wrap = false,
): SnakeStepOutcome {
  const direction = resolveDirection(snake, requestedDirection);
  const rawHead = nextHead(snake, direction);
  const willGrow = snake.growth > 0;

  if (!isInside(board, rawHead) && !wrap) {
    return {
      snake: { ...snake, direction, alive: false },
      head: rawHead,
      grew: false,
      collision: 'wall',
    };
  }

  const head = wrap ? wrapCell(board, rawHead) : rawHead;

  if (collidesWithSelf(snake.cells, head, willGrow)) {
    return {
      snake: { ...snake, direction, alive: false },
      head,
      grew: false,
      collision: 'self',
    };
  }

  const cells = [head, ...snake.cells];
  let growth = snake.growth;

  if (growth > 0) {
    growth -= 1;
  } else {
    cells.pop();
  }

  return {
    snake: { ...snake, cells, direction, growth, alive: true },
    head,
    grew: willGrow,
    collision: null,
  };
}

/** Convenience wrapper matching the docs' `stepSnake(snake, dir, board)` shape. */
export function stepSnake(
  snake: Snake,
  requestedDirection: Direction,
  board: BoardSize,
  wrap = false,
): Snake {
  return advanceSnake(snake, requestedDirection, board, wrap).snake;
}

export function isOccupied(cells: readonly Vec[], cell: Vec): boolean {
  return cells.some((entry) => sameCell(entry, cell));
}

/**
 * Finds a horizontal spawn of `length` cells (head on the right) nearest to the
 * board centre. Used by respawn; occupied cells are skipped.
 */
export function findRespawnHead(
  board: BoardSize,
  occupied: readonly Vec[],
  length: number,
): Vec | null {
  const span = Math.max(1, length);
  const centreX = board.cols / 2;
  const centreY = board.rows / 2;
  let best: Vec | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let y = 0; y < board.rows; y += 1) {
    for (let x = span - 1; x < board.cols; x += 1) {
      let free = true;

      for (let offset = 0; offset < span; offset += 1) {
        const candidate = { x: x - offset, y };

        if (!isInside(board, candidate) || isOccupied(occupied, candidate)) {
          free = false;
          break;
        }
      }

      if (!free) {
        continue;
      }

      const candidate = { x, y };
      const distance = manhattan(candidate, { x: Math.floor(centreX), y: Math.floor(centreY) });

      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }

  return best;
}
