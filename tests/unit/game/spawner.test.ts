import { describe, expect, it } from 'vitest';
import { MAX_MINES_PER_BOARD, MAX_MOVING_BLOCKS, MOVING_BLOCK_LENGTH } from '@/game/core/config';
import { GameEngine } from '@/game/core/engine';
import { manhattan } from '@/game/core/grid';
import { createRng } from '@/game/core/rng';
import type { BoardSize, Vec } from '@/game/core/types';
import { levelDefSchema, type LevelDef } from '@/game/levels/schema';
import {
  findPowerUpSpawnCell,
  generateHazardLayout,
  generateMineLayout,
  generateMovingBlockLayout,
  isFairSpawnCell,
  listFairSpawnCells,
  type SpawnContext,
} from '@/game/systems/spawner';

const BOARD: BoardSize = { cols: 24, rows: 18 };
const SPAWN: Vec = { x: 12, y: 9 };
const SNAKE: readonly Vec[] = [
  { x: 12, y: 9 },
  { x: 11, y: 9 },
  { x: 10, y: 9 },
  { x: 9, y: 9 },
];

function makeContext(overrides: Partial<SpawnContext> = {}): SpawnContext {
  return {
    board: BOARD,
    head: SPAWN,
    direction: 'right',
    spawn: SPAWN,
    snake: SNAKE,
    foods: [
      { x: 5, y: 4 },
      { x: 18, y: 13 },
    ],
    powerUps: [],
    blocked: [],
    ...overrides,
  };
}

function bandCells(block: { axis: 'horizontal' | 'vertical'; from: Vec; to: Vec }): Vec[] {
  const cells: Vec[] = [];

  if (block.axis === 'horizontal') {
    for (let x = block.from.x; x <= block.to.x; x += 1) {
      cells.push({ x, y: block.from.y });
    }
  } else {
    for (let y = block.from.y; y <= block.to.y; y += 1) {
      cells.push({ x: block.from.x, y });
    }
  }

  return cells;
}

function isFrontCell(cell: Vec): boolean {
  return (
    (cell.x === SPAWN.x + 1 && cell.y === SPAWN.y) || (cell.x === SPAWN.x + 2 && cell.y === SPAWN.y)
  );
}

describe('spawner — deterministic layouts', () => {
  it('returns the same mines and moving walls for the same seed', () => {
    const context = makeContext();
    const request = { mines: 4, movingBlocks: 2 };

    const first = generateHazardLayout(context, request, createRng('layout-seed'));
    const second = generateHazardLayout(context, request, createRng('layout-seed'));

    expect(first).toEqual(second);
    expect(first.mines).toHaveLength(4);
    expect(first.movingBlocks).toHaveLength(2);
    expect(new Set(first.mines.map((mine) => mine.id)).size).toBe(4);
    expect(new Set(first.movingBlocks.map((block) => block.id)).size).toBe(2);
  });

  it('keeps the existing Rng stream untouched by the separate layout helper', () => {
    const rng = createRng('shared-seed');
    const expected = rng.next();
    const context = makeContext();

    generateHazardLayout(context, { mines: 2, movingBlocks: 1 }, createRng('shared-seed'));
    const fresh = createRng('shared-seed');

    expect(fresh.next()).toBe(expected);
  });

  it('honours the documented mine and moving-wall caps', () => {
    const layout = generateHazardLayout(
      makeContext(),
      { mines: 999, movingBlocks: 999 },
      createRng('cap-seed'),
    );

    expect(layout.mines.length).toBeLessThanOrEqual(MAX_MINES_PER_BOARD);
    expect(layout.movingBlocks.length).toBeLessThanOrEqual(MAX_MOVING_BLOCKS);

    const empty = generateHazardLayout(
      makeContext(),
      { mines: -2, movingBlocks: -1 },
      createRng('cap-seed'),
    );
    expect(empty.mines).toHaveLength(0);
    expect(empty.movingBlocks).toHaveLength(0);
  });
});

describe('spawner — fairness constraints', () => {
  it('never places mines on the snake, walls, items, spawn radius or front cells', () => {
    const blocked = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ];
    const context = makeContext({ blocked });
    const layout = generateHazardLayout(context, { mines: 8 }, createRng('mine-fairness'));
    const occupied = new Set([
      ...SNAKE.map((cell) => `${cell.x},${cell.y}`),
      ...blocked.map((cell) => `${cell.x},${cell.y}`),
      ...(context.foods?.map((cell) => `${cell.x},${cell.y}`) ?? []),
    ]);

    expect(layout.mines).toHaveLength(8);

    for (const mine of layout.mines) {
      expect(occupied.has(`${mine.cell.x},${mine.cell.y}`)).toBe(false);
      expect(manhattan(mine.cell, SPAWN)).toBeGreaterThanOrEqual(3);
      expect(manhattan(mine.cell, SPAWN)).toBeGreaterThan(3);
      expect(isFrontCell(mine.cell)).toBe(false);
      for (const food of context.foods ?? []) {
        expect(manhattan(food, mine.cell)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('keeps the whole swept band of a moving wall on fair, free cells', () => {
    const blocked = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ];
    const context = makeContext({ blocked });
    const layout = generateHazardLayout(
      context,
      { mines: 3, movingBlocks: 2 },
      createRng('block-fairness'),
    );
    const occupied = new Set([
      ...SNAKE.map((cell) => `${cell.x},${cell.y}`),
      ...blocked.map((cell) => `${cell.x},${cell.y}`),
      ...(context.foods?.map((cell) => `${cell.x},${cell.y}`) ?? []),
      ...layout.mines.map((mine) => `${mine.cell.x},${mine.cell.y}`),
    ]);
    const seen = new Set<string>();

    expect(layout.movingBlocks).toHaveLength(2);

    for (const block of layout.movingBlocks) {
      expect(block.length).toBe(MOVING_BLOCK_LENGTH);
      expect(bandCells(block).length).toBeGreaterThan(MOVING_BLOCK_LENGTH);

      for (const cell of bandCells(block)) {
        const key = `${cell.x},${cell.y}`;

        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThan(BOARD.cols);
        expect(cell.y).toBeLessThan(BOARD.rows);
        expect(occupied.has(key)).toBe(false);
        expect(seen.has(key)).toBe(false);
        expect(manhattan(cell, SPAWN)).toBeGreaterThan(3);
        expect(isFrontCell(cell)).toBe(false);
        seen.add(key);
      }
    }
  });

  it('never seals the only route to the remaining food', () => {
    const corridor = Array.from({ length: BOARD.cols }, (_, x) => x).flatMap((x) =>
      Array.from({ length: BOARD.rows }, (_, y) => ({ x, y })),
    );
    const blocked = corridor.filter((cell) => cell.y !== 1 || cell.x === 9);
    const context = makeContext({
      board: { cols: 10, rows: 3 },
      head: { x: 1, y: 1 },
      spawn: { x: 1, y: 1 },
      direction: 'right',
      snake: [{ x: 1, y: 1 }],
      foods: [
        { x: 7, y: 1 },
        { x: 8, y: 1 },
      ],
      blocked,
    });

    // The only fair mine cell is (5,1); placing it would cut the corridor.
    expect(listFairSpawnCells(context, 'mine')).toEqual([{ x: 5, y: 1 }]);
    expect(generateMineLayout(context, 1, createRng('corridor'))).toHaveLength(0);
  });

  it('uses a row-major deterministic order for fair cells', () => {
    const cells = listFairSpawnCells(makeContext({ snake: [] }), 'mine');
    const sorted = [...cells].sort((a, b) => a.y - b.y || a.x - b.x);

    expect(cells).toEqual(sorted);
  });
});

describe('spawner — power-up placement', () => {
  it('returns a fair cell that respects distance, front clearance and occupancy', () => {
    const context = makeContext({
      blocked: [{ x: 4, y: 4 }],
      powerUps: [],
    });

    for (let index = 0; index < 12; index += 1) {
      const rng = createRng(`powerup-${index}`);
      const cell = findPowerUpSpawnCell(context, rng);

      expect(cell).not.toBeNull();
      expect(cell && isFairSpawnCell(context, cell, 'powerup')).toBe(true);
      expect(cell && isFrontCell(cell)).toBe(false);
    }
  });

  it('force mode still refuses occupied cells', () => {
    const snake = Array.from({ length: BOARD.cols }, (_, x) => ({ x, y: 9 }));
    const context = makeContext({ snake });

    const cell = findPowerUpSpawnCell(context, createRng('force'), { force: true });

    expect(cell).not.toBeNull();
    expect(snake.some((entry) => entry.x === cell?.x && entry.y === cell?.y)).toBe(false);
  });

  it('returns null when the board has no free cell', () => {
    const snake = Array.from({ length: BOARD.cols * BOARD.rows }, (_, index) => ({
      x: index % BOARD.cols,
      y: Math.floor(index / BOARD.cols),
    }));

    expect(findPowerUpSpawnCell(makeContext({ snake }), createRng('full'))).toBeNull();
  });
});

function makeLevel(overrides: Partial<LevelDef> = {}): LevelDef {
  const rows = Array.from({ length: 18 }, (_, y) =>
    Array.from({ length: 24 }, (_, x) => {
      if (x === 12 && y === 9) {
        return 'P';
      }
      return '.';
    }).join(''),
  );

  return levelDefSchema.parse({
    id: '2-1',
    chapter: 2,
    index: 1,
    name: 'Spawner Test',
    ascii: rows,
    objectives: [{ type: 'collect', target: 99 }],
    hearts: 3,
    speed: { base: 5 },
    food: { normalOnBoard: 1 },
    hazardLayout: { mines: 3, movingBlocks: 1 },
    ...overrides,
  });
}

describe('spawner — engine integration', () => {
  it('generates the same layout at match start for the same seed', () => {
    const level = makeLevel();
    const first = new GameEngine({ mode: 'campaign', seed: 'engine-layout', level });
    const second = new GameEngine({ mode: 'campaign', seed: 'engine-layout', level });
    first.start();
    second.start();

    expect(first.state.hazards.mines).toEqual(second.state.hazards.mines);
    expect(first.state.hazards.movingBlocks).toEqual(second.state.hazards.movingBlocks);
    expect(first.state.hazards.mines).toHaveLength(3);
    expect(first.state.hazards.movingBlocks).toHaveLength(1);
  });

  it('generated hazards avoid the snake, static walls and spawn safety radius', () => {
    const rows = Array.from({ length: 18 }, (_, y) =>
      Array.from({ length: 24 }, (_, x) => {
        if (x === 12 && y === 9) {
          return 'P';
        }
        if (x < 4 && y < 4) {
          return '#';
        }
        return '.';
      }).join(''),
    );
    const engine = new GameEngine({
      mode: 'campaign',
      seed: 'engine-fair',
      level: makeLevel({ ascii: rows }),
    });
    engine.start();

    for (const mine of engine.state.hazards.mines) {
      expect(
        engine.state.snake.cells.some((cell) => cell.x === mine.cell.x && cell.y === mine.cell.y),
      ).toBe(false);
      expect(mine.cell.x < 4 && mine.cell.y < 4).toBe(false);
      expect(manhattan(mine.cell, SPAWN)).toBeGreaterThan(3);
    }

    for (const block of engine.state.hazards.movingBlocks) {
      for (const cell of bandCells(block)) {
        expect(
          engine.state.snake.cells.some((entry) => entry.x === cell.x && entry.y === cell.y),
        ).toBe(false);
        expect(cell.x < 4 && cell.y < 4).toBe(false);
        expect(manhattan(cell, SPAWN)).toBeGreaterThan(3);
      }
    }
  });

  it('exposes convenient single-kind helpers', () => {
    const mines = generateMineLayout(makeContext(), 3, createRng('mines-only'));
    const blocks = generateMovingBlockLayout(makeContext(), 1, createRng('blocks-only'));

    expect(mines).toHaveLength(3);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.axis === 'horizontal' || blocks[0]?.axis === 'vertical').toBe(true);
  });
});
