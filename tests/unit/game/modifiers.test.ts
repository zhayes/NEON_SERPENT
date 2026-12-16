import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { createSnake, advanceSnake } from '@/game/core/snake';
import type { Direction } from '@/game/core/types';
import {
  levelDefSchema,
  resolveLevelModifiers,
  type LevelDef,
  type LevelDefInput,
} from '@/game/levels/schema';
import { validateLevel } from '@/game/levels/validate';

const WIDTH = 24;
const HEIGHT = 18;
const SPAWN = { x: 12, y: 9 } as const;

type Overrides = Readonly<Record<string, string>>;

function makeMap(overrides: Overrides = {}): string[] {
  return Array.from({ length: HEIGHT }, (_, y) =>
    Array.from({ length: WIDTH }, (_, x) => {
      if (x === SPAWN.x && y === SPAWN.y) {
        return 'P';
      }

      return overrides[`${x},${y}`] ?? '.';
    }).join(''),
  );
}

function makeLevel(overrides: Partial<LevelDefInput> = {}): LevelDef {
  return levelDefSchema.parse({
    id: '5-1',
    chapter: 5,
    index: 1,
    name: 'Modifier Test',
    ascii: makeMap(),
    objectives: [{ type: 'collect', target: 99 }],
    hearts: 3,
    speed: { base: 5 },
    food: { normalOnBoard: 1 },
    modifiers: [],
    ...overrides,
  });
}

function wrapLevel(overrides: Partial<LevelDefInput> = {}): LevelDef {
  return makeLevel({ modifiers: ['wrap'], ...overrides });
}

function start(level: LevelDef, seed = 'modifier-test'): GameEngine {
  const engine = new GameEngine({ mode: 'campaign', seed, level });
  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  return engine;
}

function placeSnake(
  engine: GameEngine,
  head: { x: number; y: number },
  direction: Direction,
): void {
  engine.state.snake = createSnake(head, direction, 4);
}

describe('wrap modifier', () => {
  it.each([
    ['right', { x: 23, y: 9 }, { x: 0, y: 9 }],
    ['left', { x: 0, y: 9 }, { x: 23, y: 9 }],
    ['up', { x: 12, y: 0 }, { x: 12, y: 17 }],
    ['down', { x: 12, y: 17 }, { x: 12, y: 0 }],
  ] as const)(
    'moves the head off the %s edge to the opposite side',
    (direction, head, expected) => {
      const engine = start(wrapLevel());

      placeSnake(engine, head, direction);
      engine.tick();

      expect(engine.state.phase).toBe('playing');
      expect(engine.state.hearts).toBe(3);
      expect(engine.state.snake.cells[0]).toEqual(expected);
    },
  );

  it('does not wrap the body — only the head crosses the boundary', () => {
    const engine = start(wrapLevel());

    placeSnake(engine, { x: 23, y: 9 }, 'right');
    engine.tick();

    expect(engine.state.snake.cells).toEqual([
      { x: 0, y: 9 },
      { x: 23, y: 9 },
      { x: 22, y: 9 },
      { x: 21, y: 9 },
    ]);
  });

  it('still treats the closed board edge as a wall without the modifier', () => {
    const engine = start(makeLevel());

    placeSnake(engine, { x: 23, y: 9 }, 'right');
    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.snake.cells[0]).toEqual({ x: 23, y: 9 });
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:damaged',
      cause: 'wall',
      heartsLeft: 2,
    });
  });

  it('wraps into a static wall and takes normal wall damage', () => {
    const engine = start(wrapLevel({ ascii: makeMap({ '0,9': '#' }) }));

    placeSnake(engine, { x: 23, y: 9 }, 'right');
    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.drainEvents().some((event) => event.type === 'snake:damaged')).toBe(true);
  });

  it('resolves a portal at the wrapped destination in the same tick', () => {
    const engine = start(wrapLevel({ ascii: makeMap({ '0,9': 'A', '20,9': 'a' }) }));

    engine.state.snake = {
      cells: [{ x: 23, y: 9 }],
      direction: 'right',
      growth: 0,
      alive: true,
      invulnUntilSec: 0,
    };
    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 20, y: 9 });
  });

  it('detects self collision at the wrapped destination', () => {
    const engine = start(wrapLevel());

    engine.state.snake = {
      cells: [
        { x: 23, y: 9 },
        { x: 0, y: 9 },
        { x: 1, y: 9 },
        { x: 2, y: 9 },
      ],
      direction: 'right',
      growth: 0,
      alive: true,
      invulnUntilSec: 0,
    };

    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.drainEvents().some((event) => event.type === 'snake:damaged')).toBe(true);
  });

  it('keeps the pure snake step primitive consistent with the engine', () => {
    const snake = createSnake({ x: 23, y: 9 }, 'right', 4);
    const outcome = advanceSnake(snake, 'right', { cols: WIDTH, rows: HEIGHT }, true);

    expect(outcome.collision).toBeNull();
    expect(outcome.head).toEqual({ x: 0, y: 9 });
    expect(outcome.snake.cells[0]).toEqual({ x: 0, y: 9 });
    expect(outcome.snake.cells[1]).toEqual({ x: 23, y: 9 });
  });

  it('lets the validator treat a modifier-driven wrap as an open boundary', () => {
    const ascii = ['....#....', '...P#..o.', '....#....', '....#....', '....#....'];

    expect(validateLevel(makeLevel({ ascii, modifiers: [] }))).toContainEqual(
      expect.objectContaining({ code: 'unreachable-food' }),
    );
    expect(validateLevel(makeLevel({ ascii, modifiers: ['wrap'] }))).toEqual([]);
    expect(validateLevel(makeLevel({ ascii, wrap: true }))).toEqual([]);
  });
});

describe('darkness modifier', () => {
  it('is exposed to the renderer through state and snapshot', () => {
    const level = makeLevel({ modifiers: ['darkness'] });
    const engine = start(level);

    expect(engine.activeModifiers).toEqual(['darkness']);
    expect(engine.state.modifiers).toEqual(['darkness']);
    expect(engine.snapshot().modifiers).toEqual(['darkness']);
    expect(engine.state.modifiers).not.toContain('wrap');
  });

  it('does not open the board edge when darkness is the only modifier', () => {
    const engine = start(makeLevel({ modifiers: ['darkness'] }));

    placeSnake(engine, { x: 23, y: 9 }, 'right');
    engine.tick();

    expect(engine.state.hearts).toBe(2);
  });

  it('can be enabled by either the canonical list or the boolean alias', () => {
    const canonical = makeLevel({ modifiers: ['darkness'] });
    const alias = makeLevel({ modifiers: [], darkness: true });
    const bothAliases = makeLevel({ modifiers: [], wrap: true, darkness: true });

    expect(canonical.modifiers).toEqual(['darkness']);
    expect(resolveLevelModifiers(alias)).toEqual(['darkness']);
    expect(resolveLevelModifiers(bothAliases)).toEqual(['wrap', 'darkness']);
    expect(resolveLevelModifiers(canonical)).toEqual(['darkness']);
  });
});

describe('modifier level data', () => {
  it('resolves aliases once and in canonical order', () => {
    expect(
      resolveLevelModifiers({
        modifiers: ['darkness', 'wrap'],
        wrap: true,
        darkness: true,
      }),
    ).toEqual(['wrap', 'darkness']);
    expect(resolveLevelModifiers({ modifiers: [], wrap: false, darkness: false })).toEqual([]);
  });

  it('rejects unknown modifier ids at parse time', () => {
    expect(() =>
      makeLevel({ modifiers: ['time-rift'] as unknown as LevelDefInput['modifiers'] }),
    ).toThrow();
  });

  it('defaults to no modifiers', () => {
    const level = makeLevel({ modifiers: undefined });

    expect(level.modifiers).toEqual([]);
    expect(resolveLevelModifiers(level)).toEqual([]);
  });

  it('keeps snapshots deterministic for identical seed and inputs', () => {
    const level = makeLevel({ modifiers: ['wrap', 'darkness'] });
    const script: readonly Direction[] = ['up', 'left', 'down', 'right', 'up', 'right'];

    const run = () => {
      const engine = start(level, 'modifier-replay');

      for (let index = 0; index < 24; index += 1) {
        const direction = script[index % script.length];

        if (direction) {
          engine.pushInput(direction);
        }

        engine.tick();
      }

      return engine.snapshot();
    };

    expect(run()).toEqual(run());
  });
});
