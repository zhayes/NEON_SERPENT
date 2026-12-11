import { describe, expect, it } from 'vitest';
import { advanceSnake, createSnake, findRespawnHead, stepSnake } from '@/game/core/snake';
import type { Snake } from '@/game/core/types';

const BOARD = { cols: 24, rows: 18 } as const;

function snakeAt(cells: Snake['cells'], direction: Snake['direction'], growth = 0): Snake {
  return {
    cells,
    direction,
    growth,
    alive: true,
    invulnUntilSec: 0,
  };
}

describe('snake', () => {
  it('moves one cell and keeps its length', () => {
    const snake = createSnake({ x: 5, y: 5 }, 'right', 4);
    const next = stepSnake(snake, 'right', BOARD);

    expect(next.cells[0]).toEqual({ x: 6, y: 5 });
    expect(next.cells).toHaveLength(4);
    expect(next.direction).toBe('right');
  });

  it('ignores a 180 degree turn', () => {
    const snake = createSnake({ x: 5, y: 5 }, 'right', 4);
    const next = stepSnake(snake, 'left', BOARD);

    expect(next.direction).toBe('right');
    expect(next.cells[0]).toEqual({ x: 6, y: 5 });
  });

  it('consumes pending growth one cell at a time', () => {
    const snake = { ...createSnake({ x: 5, y: 5 }, 'right', 4), growth: 2 };
    const first = stepSnake(snake, 'right', BOARD);
    const second = stepSnake(first, 'right', BOARD);

    expect(first.cells).toHaveLength(5);
    expect(first.growth).toBe(1);
    expect(second.cells).toHaveLength(6);
    expect(second.growth).toBe(0);
  });

  it('allows entering the tail cell when not growing', () => {
    const snake = snakeAt(
      [
        { x: 2, y: 2 },
        { x: 2, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ],
      'up',
    );
    const outcome = advanceSnake(snake, 'left', BOARD);

    expect(outcome.collision).toBeNull();
    expect(outcome.head).toEqual({ x: 1, y: 2 });
  });

  it('detects self collision when the tail will not move', () => {
    const snake = snakeAt(
      [
        { x: 2, y: 2 },
        { x: 2, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ],
      'up',
      1,
    );
    const outcome = advanceSnake(snake, 'up', BOARD);

    expect(outcome.collision).toBe('self');
    expect(outcome.snake.alive).toBe(false);
  });

  it('detects wall collision', () => {
    const snake = snakeAt(
      [
        { x: 23, y: 2 },
        { x: 22, y: 2 },
        { x: 21, y: 2 },
        { x: 20, y: 2 },
      ],
      'right',
    );
    const outcome = advanceSnake(snake, 'right', BOARD);

    expect(outcome.collision).toBe('wall');
    expect(outcome.snake.alive).toBe(false);
  });

  it('finds a horizontal respawn near the board centre', () => {
    const head = findRespawnHead(BOARD, [], 4);

    expect(head).not.toBeNull();
    expect(head?.y).toBe(9);
    expect(head?.x).toBe(12);
  });
});
