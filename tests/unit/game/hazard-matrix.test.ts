import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { createSnake } from '@/game/core/snake';
import type { DamageCause } from '@/game/core/types';
import { levelDefSchema, type LevelDef, type LevelDefInput } from '@/game/levels/schema';

/**
 * Cross-cutting collision matrix from docs/06 §4 and docs/05 §6.
 *
 * Each scenario reaches the damaging cell through the real engine tick so the
 * matrix also proves the ordering rules: phase is checked before shield, and
 * invulnerability is checked before both.
 */
const WIDTH = 24;
const HEIGHT = 18;
const SPAWN = { x: 12, y: 9 } as const;

type Status = 'normal' | 'phase' | 'shield' | 'phase-shield' | 'invuln';

interface Scenario {
  readonly id: string;
  readonly cause: DamageCause;
  readonly phasePassable: boolean;
  readonly build: () => GameEngine;
}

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
  hazards: LevelDefInput['hazards'] = [],
): LevelDef {
  return levelDefSchema.parse({
    id: '2-1',
    chapter: 2,
    index: 1,
    name: 'Collision Matrix',
    ascii: makeMap(overrides),
    objectives: [{ type: 'collect', target: 5 }],
    hearts: 3,
    speed: { base: 5.0 },
    food: { normalOnBoard: 1 },
    hazards,
  });
}

function start(level: LevelDef): GameEngine {
  const engine = new GameEngine({ mode: 'campaign', seed: 'hazard-matrix', level });
  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  return engine;
}

function placeSnake(engine: GameEngine): void {
  engine.state.snake = createSnake({ x: 23, y: 9 }, 'right', 4);
}

const LASER = {
  type: 'laser' as const,
  id: 'matrix-laser',
  cells: [
    { x: 13, y: 9 },
    { x: 14, y: 9 },
  ],
  warnSec: 0.75,
  activeSec: 1.5,
  cooldownSec: 2.0,
  offsetSec: 0.76,
};

const MOVING_BLOCK = {
  type: 'moving-block' as const,
  id: 'matrix-block',
  length: 3,
  from: { x: 13, y: 9 },
  to: { x: 18, y: 9 },
  axis: 'horizontal' as const,
  periodSec: 6,
};

const SCENARIOS: readonly Scenario[] = [
  {
    id: 'static wall',
    cause: 'wall',
    phasePassable: false,
    build: () => start(makeLevel({ '13,9': '#' })),
  },
  {
    id: 'phase wall',
    cause: 'obstacle',
    phasePassable: true,
    build: () => start(makeLevel({ '13,9': '=' })),
  },
  {
    id: 'mine',
    cause: 'obstacle',
    phasePassable: true,
    build: () => start(makeLevel({ '13,9': 'M' })),
  },
  {
    id: 'active laser',
    cause: 'obstacle',
    phasePassable: true,
    build: () => start(makeLevel({}, [LASER])),
  },
  {
    id: 'moving wall',
    cause: 'obstacle',
    phasePassable: true,
    build: () => start(makeLevel({}, [MOVING_BLOCK])),
  },
  {
    id: 'own body',
    cause: 'self',
    phasePassable: true,
    build: () => {
      const engine = start(makeLevel());
      engine.state.snake = {
        cells: [
          { x: 12, y: 9 },
          { x: 13, y: 9 },
          { x: 14, y: 9 },
          { x: 15, y: 9 },
        ],
        direction: 'right',
        growth: 0,
        alive: true,
        invulnUntilSec: 0,
      };
      return engine;
    },
  },
  {
    id: 'closed board edge',
    cause: 'wall',
    phasePassable: false,
    build: () => {
      const engine = start(makeLevel());
      placeSnake(engine);
      return engine;
    },
  },
];

function applyStatus(engine: GameEngine, status: Status): void {
  switch (status) {
    case 'normal':
      return;
    case 'phase':
      engine.activatePhase(5);
      return;
    case 'shield':
      engine.activateShield(5);
      return;
    case 'phase-shield':
      engine.activatePhase(5);
      engine.activateShield(5);
      return;
    case 'invuln':
      engine.state.snake.invulnUntilSec = engine.state.timeSec + 5;
      engine.activateShield(5);
      return;
  }
}

function tickWith(status: Status, scenario: Scenario): GameEngine {
  const engine = scenario.build();
  applyStatus(engine, status);
  engine.tick();
  return engine;
}

describe('hazard collision matrix — normal state', () => {
  for (const scenario of SCENARIOS) {
    it(`takes one heart from ${scenario.id}`, () => {
      const engine = tickWith('normal', scenario);

      expect(engine.state.hearts).toBe(2);
      expect(engine.state.snake.alive).toBe(false);
      expect(engine.state.respawn).not.toBeNull();
      expect(engine.drainEvents()).toContainEqual({
        type: 'snake:damaged',
        cause: scenario.cause,
        heartsLeft: 2,
      });
    });
  }
});

describe('hazard collision matrix — phase', () => {
  for (const scenario of SCENARIOS) {
    it(`${scenario.phasePassable ? 'passes' : 'cannot pass'} ${scenario.id}`, () => {
      const engine = tickWith('phase', scenario);
      const events = engine.drainEvents();

      if (scenario.phasePassable) {
        expect(engine.state.hearts).toBe(3);
        expect(engine.state.snake.alive).toBe(true);
        expect(engine.state.respawn).toBeNull();
        expect(events.some((event) => event.type === 'snake:damaged')).toBe(false);
      } else {
        expect(engine.state.hearts).toBe(2);
        expect(events).toContainEqual({
          type: 'snake:damaged',
          cause: scenario.cause,
          heartsLeft: 2,
        });
      }
    });
  }
});

describe('hazard collision matrix — shield', () => {
  for (const scenario of SCENARIOS) {
    it(`absorbs ${scenario.id} once, grants invulnerability and keeps the combo`, () => {
      const engine = scenario.build();
      engine.state.combo = { combo: 3, multiplier: 3, remainingSec: 4, maxCombo: 3 };
      applyStatus(engine, 'shield');
      engine.tick();

      const events = engine.drainEvents();

      expect(engine.state.hearts).toBe(3);
      expect(engine.state.snake.alive).toBe(true);
      expect(engine.state.effects.shieldUntilSec).toBe(0);
      expect(engine.state.snake.invulnUntilSec).toBeGreaterThan(engine.state.timeSec);
      expect(engine.state.combo.combo).toBe(3);
      expect(events).toContainEqual({
        type: 'snake:shielded',
        cause: scenario.cause,
        heartsLeft: 3,
      });
      expect(events.some((event) => event.type === 'snake:damaged')).toBe(false);
    });
  }
});

describe('hazard collision matrix — phase + shield', () => {
  for (const scenario of SCENARIOS) {
    it(`${scenario.phasePassable ? 'keeps' : 'spends'} the shield on ${scenario.id}`, () => {
      const engine = tickWith('phase-shield', scenario);
      const events = engine.drainEvents();

      expect(engine.state.hearts).toBe(3);

      if (scenario.phasePassable) {
        expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
        expect(events.some((event) => event.type === 'snake:shielded')).toBe(false);
      } else {
        expect(engine.state.effects.shieldUntilSec).toBe(0);
        expect(events).toContainEqual({
          type: 'snake:shielded',
          cause: scenario.cause,
          heartsLeft: 3,
        });
      }
    });
  }
});

describe('hazard collision matrix — invulnerability frames', () => {
  for (const scenario of SCENARIOS) {
    it(`ignores ${scenario.id} without spending the shield`, () => {
      const engine = tickWith('invuln', scenario);
      const events = engine.drainEvents();

      expect(engine.state.hearts).toBe(3);
      expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
      expect(events.some((event) => event.type === 'snake:damaged')).toBe(false);
      expect(events.some((event) => event.type === 'snake:shielded')).toBe(false);
    });
  }
});

describe('hazard collision matrix — last heart failure', () => {
  it('fails the campaign with the hearts reason and latches the result', () => {
    const engine = start(makeLevel({ '13,9': '#' }));
    engine.state.hearts = 1;

    engine.tick();

    expect(engine.state.hearts).toBe(0);
    expect(engine.state.phase).toBe('failed');
    expect(engine.state.snake.alive).toBe(false);
    expect(engine.state.respawn).toBeNull();
    expect(engine.state.objective.failed).toBe(true);
    expect(engine.state.objective.failureReason).toBe('hearts');
    expect(engine.drainEvents()).toContainEqual({ type: 'level:failed', reason: 'hearts' });

    const tickAtFailure = engine.state.tick;

    engine.tick();

    expect(engine.state.tick).toBe(tickAtFailure);
    expect(engine.state.phase).toBe('failed');
  });
});
