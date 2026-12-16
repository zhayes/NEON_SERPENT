import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { createSnake } from '@/game/core/snake';
import type { BoardSize, Vec } from '@/game/core/types';
import { levelDefSchema, type LevelDef, type ModifierId } from '@/game/levels/schema';
import { createHazardState, findPortalExit, resolvePortalStep } from '@/game/systems/hazard-system';

/**
 * Portal boundary coverage (docs/06 §2.7, §9): entry/exit, blocked endpoints,
 * cooldown, body follow-through, plus wrap and phase combinations.
 */
const WIDTH = 24;
const HEIGHT = 18;
const SPAWN = { x: 12, y: 9 } as const;

function makeMap(overrides: Readonly<Record<string, string>> = {}): string[] {
  return Array.from({ length: HEIGHT }, (_, y) =>
    Array.from({ length: WIDTH }, (_, x) => {
      if (x === SPAWN.x && y === SPAWN.y) {
        return 'P';
      }

      return overrides[`${x},${y}`] ?? '.';
    }).join(''),
  );
}

function makeLevel(
  overrides: Readonly<Record<string, string>> = {},
  modifiers: readonly ModifierId[] = [],
): LevelDef {
  return levelDefSchema.parse({
    id: '2-2',
    chapter: 2,
    index: 2,
    name: 'Portal Boundary',
    ascii: makeMap(overrides),
    objectives: [{ type: 'collect', target: 5 }],
    hearts: 3,
    speed: { base: 5.0 },
    food: { normalOnBoard: 1 },
    modifiers,
  });
}

function start(level: LevelDef = makeLevel({ '13,9': 'A', '3,3': 'a' })): GameEngine {
  const engine = new GameEngine({ mode: 'campaign', seed: 'portal-boundary', level });
  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  return engine;
}

function portalState(
  a: Vec,
  b: Vec,
  extras: Partial<Parameters<typeof createHazardState>[0]> = {},
) {
  return createHazardState({
    walls: [],
    phaseWalls: [],
    conveyors: [],
    portalPairs: [{ pair: 'A', a, b }],
    mines: [],
    ...extras,
  });
}

const BOARD: BoardSize = { cols: 10, rows: 10 };

describe('portal entry and exit', () => {
  it('teleports through either endpoint of the same pair', () => {
    const forward = start();
    forward.tick();
    expect(forward.state.snake.cells[0]).toEqual({ x: 3, y: 3 });

    const backward = start();
    backward.state.snake = createSnake({ x: 4, y: 3 }, 'left', 4);
    backward.tick();
    expect(backward.state.snake.cells[0]).toEqual({ x: 13, y: 9 });
  });

  it('keeps the body on its real path instead of wrapping it with the head', () => {
    const engine = start();
    engine.tick();

    expect(engine.state.snake.cells).toEqual([
      { x: 3, y: 3 },
      { x: 12, y: 9 },
      { x: 11, y: 9 },
      { x: 10, y: 9 },
    ]);
  });

  it('uses the nearest free neighbour when the pair endpoint is a wall', () => {
    const engine = start();

    // Direct state mutation models a hazard/layout change after parse; the
    // ASCII parser cannot put two entities on the same cell by design.
    engine.state.hazards.walls.push({ x: 3, y: 3 });
    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 2 });
    expect(engine.state.hearts).toBe(3);
  });

  it('falls through the documented up → right order when the first choice is blocked', () => {
    const engine = start();

    engine.state.hazards.walls.push({ x: 3, y: 3 }, { x: 3, y: 2 });
    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 4, y: 3 });
  });

  it('detours around a body cell occupying the exit', () => {
    const engine = start();
    engine.state.snake = {
      cells: [
        { x: 12, y: 9 },
        { x: 3, y: 3 },
        { x: 12, y: 8 },
        { x: 11, y: 8 },
      ],
      direction: 'right',
      growth: 0,
      alive: true,
      invulnUntilSec: 0,
    };

    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 2 });
    expect(engine.state.hearts).toBe(3);
  });

  it('cancels the jump when no free exit exists around the endpoint', () => {
    const walls: Vec[] = [];

    for (let y = 0; y < 3; y += 1) {
      for (let x = 0; x < 3; x += 1) {
        walls.push({ x, y });
      }
    }

    const state = portalState({ x: 1, y: 1 }, { x: 0, y: 0 }, { walls });
    const endpoint = { x: 1, y: 1 };
    const tinyBoard: BoardSize = { cols: 3, rows: 3 };

    expect(findPortalExit(state, tinyBoard, endpoint, [])).toBeNull();

    const step = resolvePortalStep(state, tinyBoard, { x: 0, y: 0 }, [], 1);

    expect(step).toBeNull();
    expect(state.portalCooldownUntilSec).toBe(0);
  });
});

describe('portal cooldown', () => {
  it('blocks the immediate bounce and allows re-entry after 0.3s', () => {
    const state = portalState({ x: 1, y: 1 }, { x: 5, y: 5 });

    expect(resolvePortalStep(state, BOARD, { x: 1, y: 1 }, [], 1)).toMatchObject({
      head: { x: 5, y: 5 },
    });
    expect(state.portalCooldownUntilSec).toBeCloseTo(1.3);
    expect(resolvePortalStep(state, BOARD, { x: 5, y: 5 }, [], 1.1)).toBeNull();
    expect(resolvePortalStep(state, BOARD, { x: 5, y: 5 }, [], 1.29)).toBeNull();
    expect(resolvePortalStep(state, BOARD, { x: 5, y: 5 }, [], 1.3)).toMatchObject({
      head: { x: 1, y: 1 },
    });
  });

  it('redirects a wall endpoint and still arms the cooldown', () => {
    const state = portalState(
      { x: 1, y: 1 },
      { x: 0, y: 0 },
      {
        walls: [{ x: 0, y: 0 }],
      },
    );

    expect(resolvePortalStep(state, BOARD, { x: 1, y: 1 }, [], 1)).toMatchObject({
      head: { x: 1, y: 0 },
    });
    expect(state.portalCooldownUntilSec).toBeCloseTo(1.3);
  });
});

describe('portal and wrap', () => {
  it('teleports a head that wrapped onto an endpoint in the same tick', () => {
    const engine = start(makeLevel({ '0,9': 'A', '20,9': 'a' }, ['wrap']));
    engine.state.snake = createSnake({ x: 23, y: 9 }, 'right', 1);
    engine.activatePhase(5);

    engine.tick();

    expect(engine.state.snake.cells[0]).toEqual({ x: 20, y: 9 });
    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.phaseUntilSec).toBeGreaterThan(engine.state.timeSec);
  });

  it('still resolves the closed edge as a wall while phased', () => {
    const engine = start(makeLevel({ '0,9': '#' }, ['wrap']));
    engine.state.snake = createSnake({ x: 23, y: 9 }, 'right', 1);
    engine.activatePhase(5);

    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.snake.cells[0]).toEqual({ x: 23, y: 9 });
  });

  it('lets phase pass a phase wall at the wrapped destination', () => {
    const engine = start(makeLevel({ '0,9': '=' }, ['wrap']));
    engine.state.snake = createSnake({ x: 23, y: 9 }, 'right', 1);
    engine.activatePhase(5);

    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.snake.cells[0]).toEqual({ x: 0, y: 9 });
  });
});

describe('portal and phase', () => {
  it('carries phase through a portal and keeps the following phase wall passable', () => {
    const engine = start(makeLevel({ '13,9': 'A', '3,3': 'a', '4,3': '=' }));
    engine.activatePhase(5);
    engine.activateShield(5);

    engine.tick();
    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 3 });

    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.snake.cells[0]).toEqual({ x: 4, y: 3 });
    expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
  });

  it('does not let phase tunnel the portal exit onto a blocked phase wall', () => {
    const engine = start();

    engine.state.hazards.phaseWalls.push({ x: 3, y: 3 });
    engine.activatePhase(5);
    engine.tick();

    // "相位无效" for portals: the blocked endpoint is skipped even though the
    // player could normally walk through that phase wall.
    expect(engine.state.snake.cells[0]).toEqual({ x: 3, y: 2 });
    expect(engine.state.hearts).toBe(3);
  });
});
