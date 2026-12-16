import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { createSnake } from '@/game/core/snake';
import type { LevelDef, LevelDefInput } from '@/game/levels/schema';
import { levelDefSchema } from '@/game/levels/schema';
import { validateLevel } from '@/game/levels/validate';
import {
  advanceMovingBlocks,
  blastHazards,
  contactAt,
  createEmptyHazardState,
  createHazardState,
  findPortalExit,
  isMovingBlockWarning,
  laserCycleAt,
  movingBlockCellsAt,
  resolvePortalStep,
} from '@/game/systems/hazard-system';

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

function makeLevel(overrides: Overrides = {}, hazards: LevelDefInput['hazards'] = []): LevelDef {
  return levelDefSchema.parse({
    id: '2-1',
    chapter: 2,
    index: 1,
    name: 'Hazard Test',
    ascii: makeMap(overrides),
    objectives: [{ type: 'collect', target: 5 }],
    hearts: 3,
    speed: { base: 5.0 },
    food: { normalOnBoard: 1 },
    hazards,
  });
}

function start(level: LevelDef, seed = 'hazard-test'): GameEngine {
  const engine = new GameEngine({ mode: 'campaign', seed, level });
  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  return engine;
}

function laser(overrides: { id?: string; offsetSec?: number } = {}) {
  return {
    type: 'laser' as const,
    id: overrides.id ?? 'laser-1',
    cells: [
      { x: 13, y: 9 },
      { x: 14, y: 9 },
    ],
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: overrides.offsetSec ?? 0,
  };
}

describe('hazard system — lasers', () => {
  it('cycles warn → active → cooldown and only active damages', () => {
    const state = createHazardState(
      {
        walls: [],
        phaseWalls: [],
        conveyors: [],
        portalPairs: [],
        mines: [],
      },
      [laser({ offsetSec: 0 })],
    );
    const def = state.lasers[0];

    if (!def) {
      throw new Error('missing laser');
    }

    expect(laserCycleAt(def, 0).mode).toBe('warn');
    expect(laserCycleAt(def, 0.76).mode).toBe('active');
    expect(laserCycleAt(def, 2.3).mode).toBe('cooldown');
    expect(contactAt(state, { x: 13, y: 9 }, 0.2)).toBeNull();
    expect(contactAt(state, { x: 13, y: 9 }, 1.0)).toMatchObject({
      kind: 'laser',
      phasePassable: true,
    });
    expect(contactAt(state, { x: 13, y: 9 }, 2.5)).toBeNull();
  });

  it('damages a normal snake but phase passes through an active beam', () => {
    const warnFree = start(makeLevel({}, [laser({ offsetSec: 0 })]));
    warnFree.tick();
    expect(warnFree.state.hearts).toBe(3);

    const hit = start(makeLevel({}, [laser({ offsetSec: 0.76 })]));
    hit.tick();
    expect(hit.state.hearts).toBe(2);
    expect(hit.drainEvents().some((event) => event.type === 'snake:damaged')).toBe(true);

    const phased = start(makeLevel({}, [laser({ offsetSec: 0.76 })]));
    phased.activatePhase(5);
    phased.tick();
    expect(phased.state.hearts).toBe(3);
    expect(phased.state.snake.cells[0]).toEqual({ x: 13, y: 9 });
  });
});

describe('hazard system — static and phase walls', () => {
  it('static walls always damage, even while phased', () => {
    const engine = start(makeLevel({ '13,9': '#' }));
    engine.activatePhase(5);
    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.snake.alive).toBe(false);
  });

  it('phase walls damage normally and are passable while phased', () => {
    const normal = start(makeLevel({ '13,9': '=' }));
    normal.tick();
    expect(normal.state.hearts).toBe(2);

    const phased = start(makeLevel({ '13,9': '=' }));
    phased.activatePhase(5);
    phased.tick();
    expect(phased.state.hearts).toBe(3);
    expect(phased.state.snake.cells[0]).toEqual({ x: 13, y: 9 });
  });
});

describe('hazard system — mines', () => {
  it('damages on contact and phase crosses without consuming', () => {
    const hit = start(makeLevel({ '13,9': 'M' }));
    hit.tick();
    expect(hit.state.hearts).toBe(2);

    const phased = start(makeLevel({ '13,9': 'M' }));
    phased.activatePhase(5);
    phased.tick();
    expect(phased.state.hearts).toBe(3);
  });

  it('is absorbed by a shield without losing a heart or clearing combo', () => {
    const engine = start(makeLevel({ '13,9': 'M' }));
    engine.activateShield(45);
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
    expect(engine.state.respawn).toBeNull();
    expect(engine.state.combo.combo).toBe(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:shielded',
      cause: 'obstacle',
      heartsLeft: 3,
    });
  });

  it('keeps the shield when phase ignores the mine first', () => {
    const engine = start(makeLevel({ '13,9': 'M' }));
    engine.activatePhase(5);
    engine.activateShield(45);
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
  });
});

describe('hazard system — moving walls', () => {
  const block = {
    type: 'moving-block' as const,
    id: 'block-1',
    length: 3,
    from: { x: 13, y: 9 },
    to: { x: 18, y: 9 },
    axis: 'horizontal' as const,
    periodSec: 6,
  };

  it('occupies a 3-cell span and damages on contact', () => {
    const state = createHazardState(
      { walls: [], phaseWalls: [], conveyors: [], portalPairs: [], mines: [] },
      [block],
    );
    const runtime = state.movingBlocks[0];

    if (!runtime) {
      throw new Error('missing moving block');
    }

    expect(movingBlockCellsAt(runtime, 0)).toEqual([
      { x: 13, y: 9 },
      { x: 14, y: 9 },
      { x: 15, y: 9 },
    ]);
    expect(isMovingBlockWarning(runtime)).toBe(false);
    runtime.position = 3 - 0.05;
    expect(isMovingBlockWarning(runtime)).toBe(true);
    runtime.position = 0;
    expect(contactAt(state, { x: 14, y: 9 }, 0)).toMatchObject({
      kind: 'moving-block',
      phasePassable: true,
    });

    const engine = start(makeLevel({}, [block]));
    engine.tick();
    expect(engine.state.hearts).toBe(2);
  });

  it('holds position instead of crushing a snake already in the target cells', () => {
    const state = createHazardState(
      { walls: [], phaseWalls: [], conveyors: [], portalPairs: [], mines: [] },
      [block],
    );
    const runtime = state.movingBlocks[0];

    if (!runtime) {
      throw new Error('missing moving block');
    }

    const before = runtime.position;
    advanceMovingBlocks(state.movingBlocks, 0.3, [{ x: 14, y: 9 }]);
    expect(runtime.position).toBe(before);
  });

  it('phase passes and blast destroys the whole block', () => {
    const phased = start(makeLevel({}, [block]));
    phased.activatePhase(5);
    phased.tick();
    expect(phased.state.hearts).toBe(3);

    const blast = start(makeLevel({}, [block]));
    const removed = blast.blast({ x: 13, y: 9 });
    expect(removed.map((entry) => entry.kind)).toContain('moving-block');
    expect(blast.state.hazards.movingBlocks).toHaveLength(0);
  });
});

describe('hazard system — conveyors', () => {
  it('forces the next tick direction even against buffered input', () => {
    const engine = start(makeLevel({ '13,9': 'v' }));
    engine.tick();
    expect(engine.state.snake.cells[0]).toEqual({ x: 13, y: 9 });

    engine.pushInput('up');
    engine.tick();
    expect(engine.state.snake.cells[0]).toEqual({ x: 13, y: 10 });
  });

  it('safety valve ignores a reverse arrow that would hit the neck', () => {
    const engine = start(makeLevel({ '13,9': '<' }));
    engine.tick();
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.snake.cells[0]).toEqual({ x: 14, y: 9 });
    expect(engine.state.snake.direction).toBe('right');
  });
});

describe('hazard system — portals', () => {
  it('teleports the head to the paired endpoint', () => {
    const engine = start(makeLevel({ '13,9': 'A', '3,3': 'a' }));
    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 3 });
    expect(engine.state.hazards.portalCooldownUntilSec).toBeGreaterThan(engine.state.timeSec);
  });

  it('uses the nearest free neighbour when the endpoint is blocked', () => {
    const engine = start(
      makeLevel({ '13,9': 'A', '3,3': 'a' }, [
        { type: 'mine', id: 'exit-mine', cell: { x: 3, y: 3 } },
      ]),
    );
    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 2 });
  });

  it('cancels the jump when no free exit exists', () => {
    const state = createEmptyHazardState();
    state.walls.push({ x: 0, y: 0 });

    expect(findPortalExit(state, { cols: 1, rows: 1 }, { x: 0, y: 0 }, [])).toBeNull();
  });

  it('respects the cooldown so endpoints do not ping-pong', () => {
    const state = createHazardState({
      walls: [],
      phaseWalls: [],
      conveyors: [],
      portalPairs: [{ pair: 'A', a: { x: 1, y: 1 }, b: { x: 5, y: 5 } }],
      mines: [],
    });

    expect(resolvePortalStep(state, { cols: 10, rows: 10 }, { x: 1, y: 1 }, [], 1)).toMatchObject({
      head: { x: 5, y: 5 },
    });
    expect(resolvePortalStep(state, { cols: 10, rows: 10 }, { x: 5, y: 5 }, [], 1.1)).toBeNull();
  });
});

describe('hazard system — blast and data driven layout', () => {
  it('clears mines/moving walls in radius but never walls, lasers or portals', () => {
    const state = createHazardState(
      {
        walls: [{ x: 1, y: 0 }],
        phaseWalls: [{ x: 2, y: 0 }],
        conveyors: [],
        portalPairs: [{ pair: 'A', a: { x: 3, y: 0 }, b: { x: 9, y: 9 } }],
        mines: [{ x: 1, y: 1 }],
      },
      [
        laser(),
        {
          type: 'moving-block',
          id: 'block-blast',
          length: 1,
          from: { x: 2, y: 2 },
          to: { x: 5, y: 2 },
          axis: 'horizontal',
          periodSec: 6,
        },
      ],
    );

    const removed = blastHazards(state, { x: 1, y: 1 }, 3);

    expect(removed.map((entry) => entry.kind).sort()).toEqual(['mine', 'moving-block']);
    expect(state.mines).toHaveLength(0);
    expect(state.movingBlocks).toHaveLength(0);
    expect(state.walls).toHaveLength(1);
    expect(state.phaseWalls).toHaveLength(1);
    expect(state.lasers).toHaveLength(1);
    expect(state.portals).toHaveLength(1);
  });

  it('builds all seven hazard kinds from level data', () => {
    const level = makeMapLevelWithAllHazards();
    expect(validateLevel(level)).toEqual([]);
    const engine = start(level);
    const hazards = engine.state.hazards;

    expect(hazards.walls.length).toBeGreaterThan(0);
    expect(hazards.phaseWalls.length).toBeGreaterThan(0);
    expect(hazards.mines.length).toBeGreaterThan(0);
    expect(hazards.lasers.length).toBeGreaterThan(0);
    expect(hazards.movingBlocks.length).toBeGreaterThan(0);
    expect(hazards.conveyors.length).toBeGreaterThan(0);
    expect(hazards.portals.length).toBeGreaterThan(0);
  });
});

function makeMapLevelWithAllHazards(): LevelDef {
  const overrides: Record<string, string> = {
    '4,4': '#',
    '5,4': '=',
    '6,4': '>',
    '10,4': 'A',
    '18,14': 'a',
    '8,8': 'M',
  };

  return makeLevel(overrides, [
    {
      type: 'laser',
      id: 'layout-laser',
      cells: [
        { x: 16, y: 4 },
        { x: 17, y: 4 },
      ],
      warnSec: 0.75,
      activeSec: 1.5,
      cooldownSec: 2,
    },
    {
      type: 'moving-block',
      id: 'layout-block',
      length: 3,
      from: { x: 6, y: 14 },
      to: { x: 15, y: 14 },
      axis: 'horizontal',
      periodSec: 6,
    },
  ]);
}

describe('hazard engine — determinism', () => {
  it('produces identical snapshots for the same seed and inputs', () => {
    const level = makeLevel({ '4,4': '#', '5,4': '=' }, [
      {
        type: 'moving-block',
        id: 'det-block',
        length: 3,
        from: { x: 6, y: 14 },
        to: { x: 15, y: 14 },
        axis: 'horizontal',
        periodSec: 6,
      },
    ]);

    const run = () => {
      const engine = start(level, 'hazard-det');
      engine.state.snake = createSnake({ x: 3, y: 3 }, 'right', 4);

      for (let index = 0; index < 60; index += 1) {
        if (index % 5 === 0) {
          engine.pushInput(index % 10 === 0 ? 'down' : 'right');
        }

        engine.tick();
      }

      return engine.snapshot();
    };

    expect(run()).toEqual(run());
  });
});
