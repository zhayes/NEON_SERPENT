import { describe, expect, it } from 'vitest';
import { POWERUPS, POWERUP_MAX_ON_BOARD, TRIM_SCORE } from '@/game/core/config';
import { GameEngine } from '@/game/core/engine';
import { createRng } from '@/game/core/rng';
import { createSnake } from '@/game/core/snake';
import type { EffectState } from '@/game/core/types';
import {
  POWER_UP_IDS,
  levelDefSchema,
  type LevelDef,
  type LevelDefInput,
  type PowerUpId,
} from '@/game/levels/schema';
import {
  activePowerUpTimers,
  effectiveComboMultiplier,
  effectiveSpeedTps,
  expireTimedPowerUps,
  pickWeightedPowerUp,
  resolvePowerUpWhitelist,
} from '@/game/systems/powerup-system';

const WIDTH = 24;
const HEIGHT = 18;
const SPAWN = { x: 12, y: 9 } as const;
const TIMED_IDS: readonly PowerUpId[] = [
  'surge',
  'slow',
  'magnet',
  'phase',
  'shield',
  'multiplier',
];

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
  overrides: Partial<LevelDefInput> = {},
  mapOverrides: Readonly<Record<string, string>> = {},
): LevelDef {
  return levelDefSchema.parse({
    id: '2-1',
    chapter: 2,
    index: 1,
    name: 'Power-up Test',
    ascii: makeMap(mapOverrides),
    objectives: [{ type: 'collect', target: 99 }],
    hearts: 3,
    speed: { base: 5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: 'all',
    powerUpSpawn: { minSec: 999, maxSec: 999 },
    ...overrides,
  });
}

function start(
  level: LevelDef = makeLevel(),
  options: { seed?: string; baseSpeedTps?: number } = {},
): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: options.seed ?? 'powerup-test',
    level,
    baseSpeedTps: options.baseSpeedTps,
  });
  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  engine.state.powerUps = [];
  return engine;
}

function headOf(engine: GameEngine) {
  const head = engine.state.snake.cells[0];

  if (!head) {
    throw new Error('missing head');
  }

  return head;
}

function emptyEffects(): EffectState {
  return {
    phaseUntilSec: 0,
    shieldUntilSec: 0,
    surgeUntilSec: 0,
    slowUntilSec: 0,
    magnetUntilSec: 0,
    multiplierUntilSec: 0,
  };
}

describe('power-up catalogue', () => {
  it('contains all nine ids with the documented weights and colours', () => {
    expect(POWER_UP_IDS).toHaveLength(9);
    expect(Object.keys(POWERUPS)).toHaveLength(9);
    expect(Object.values(POWERUPS).reduce((sum, config) => sum + config.weight, 0)).toBe(98);
    expect(new Set(Object.values(POWERUPS).map((config) => config.color)).size).toBe(9);
    expect(new Set(Object.values(POWERUPS).map((config) => config.shortLabel)).size).toBe(9);
    expect(new Set(Object.values(POWERUPS).map((config) => config.shape)).size).toBe(9);
  });

  it('keeps the documented durations and instant flags', () => {
    expect(POWERUPS.surge.durationSec).toBe(6);
    expect(POWERUPS.slow.durationSec).toBe(6);
    expect(POWERUPS.magnet.durationSec).toBe(8);
    expect(POWERUPS.phase.durationSec).toBe(5);
    expect(POWERUPS.shield.durationSec).toBe(45);
    expect(POWERUPS.multiplier.durationSec).toBe(10);

    for (const id of ['trim', 'blast', 'lucky'] as const) {
      expect(POWERUPS[id].durationSec).toBeNull();
    }
  });

  it('resolves level whitelists deterministically', () => {
    expect(resolvePowerUpWhitelist('none')).toEqual([]);
    expect(resolvePowerUpWhitelist(undefined)).toEqual([]);
    expect(resolvePowerUpWhitelist('all')).toEqual([...POWER_UP_IDS]);
    expect(resolvePowerUpWhitelist(['slow', 'surge'])).toEqual(['surge', 'slow']);
  });

  it('draws weights through the injected RNG and clamps to the whitelist', () => {
    const rng = createRng('weighted');
    const draws = Array.from({ length: 40 }, () => pickWeightedPowerUp(['surge', 'slow'], rng));

    expect(draws.every((id) => id === 'surge' || id === 'slow')).toBe(true);
    expect(draws).toContain('surge');
    expect(pickWeightedPowerUp([], rng)).toBeNull();
  });
});

describe('power-up spawner', () => {
  it('spawns only whitelisted pickups at fair cells', () => {
    const level = makeLevel({
      availablePowerUps: ['surge'],
      powerUpSpawn: { minSec: 0, maxSec: 0 },
    });
    const engine = start(level);

    engine.tick();

    expect(engine.state.powerUps).toHaveLength(1);
    const pickup = engine.state.powerUps[0];

    expect(pickup?.powerUpId).toBe('surge');
    expect(pickup?.expiresAtSec).toBeGreaterThan(engine.state.timeSec);
    expect(engine.state.tick).toBe(1);
    expect(engine.drainEvents()).toContainEqual(
      expect.objectContaining({ type: 'powerup:spawned', id: 'surge' }),
    );

    const head = headOf(engine);
    const distance =
      Math.abs((pickup?.cell.x ?? 0) - head.x) + Math.abs((pickup?.cell.y ?? 0) - head.y);
    expect(distance).toBeGreaterThanOrEqual(3);
    expect(pickup?.cell).not.toEqual({ x: head.x + 1, y: head.y });
    expect(pickup?.cell).not.toEqual({ x: head.x + 2, y: head.y });
  });

  it('never spawns when the level whitelist is none', () => {
    const engine = start(makeLevel({ availablePowerUps: 'none' }));

    engine.debug.step(20);

    expect(engine.state.powerUps).toHaveLength(0);
  });

  it('caps uncollected pickups at the documented limit', () => {
    const level = makeLevel({ powerUpSpawn: { minSec: 0, maxSec: 0 } });
    const engine = start(level);

    engine.debug.step(4);

    expect(engine.state.powerUps.length).toBe(POWERUP_MAX_ON_BOARD);
  });
});

describe('timed power-up pickup and HUD timers', () => {
  it.each(TIMED_IDS)('collects %s from the board and exposes a HUD timer', (id) => {
    const engine = start();
    const head = headOf(engine);
    const pickupCell = { x: head.x + 1, y: head.y };
    engine.placePowerUp(id, pickupCell);
    engine.tick();

    expect(engine.state.powerUps).toHaveLength(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'powerup:collected',
      id,
      cell: pickupCell,
    });

    const timer = engine.activePowerUps.find((entry) => entry.id === id);
    expect(timer).toBeDefined();
    expect(timer?.remainingSec).toBeGreaterThan(0);
    expect(timer?.durationSec).toBe(POWERUPS[id].durationSec);
  });

  it('refreshes a timed power-up to full duration instead of stacking', () => {
    const engine = start();
    engine.debug.grantPowerUp('surge');
    const firstUntil = engine.state.effects.surgeUntilSec;
    engine.state.timeSec += 2;
    engine.debug.grantPowerUp('surge');

    expect(engine.state.effects.surgeUntilSec).toBeCloseTo(engine.state.timeSec + 6);
    expect(engine.state.effects.surgeUntilSec).toBeGreaterThan(firstUntil);
  });

  it('ends expired timers, emits one event and restores the base speed', () => {
    const engine = start();
    engine.debug.grantPowerUp('surge');
    expect(engine.state.speedTps).toBeCloseTo(7);
    engine.state.effects.surgeUntilSec = engine.state.timeSec + 0.01;

    engine.tick();

    expect(engine.state.effects.surgeUntilSec).toBe(0);
    expect(engine.state.speedTps).toBe(5);
    expect(engine.drainEvents()).toContainEqual({ type: 'powerup:ended', id: 'surge' });
    expect(engine.activePowerUps.some((entry) => entry.id === 'surge')).toBe(false);
  });

  it('expires an uncollected board pickup and emits one event', () => {
    const engine = start();
    engine.placePowerUp('phase', { x: 1, y: 1 });
    const pickup = engine.state.powerUps[0];

    if (!pickup) {
      throw new Error('missing pickup');
    }

    engine.state.timeSec = pickup.expiresAtSec;
    engine.tick();

    expect(engine.state.powerUps).toHaveLength(0);
    expect(engine.drainEvents()).toContainEqual({ type: 'powerup:expired', id: 'phase' });
  });
});

describe('surge and slow', () => {
  it('multiplies speed by 1.4 and 0.65, then clamps to the engine bounds', () => {
    const effects = emptyEffects();
    effects.surgeUntilSec = 5;
    effects.slowUntilSec = 5;

    expect(effectiveSpeedTps(5, effects, 0)).toBeCloseTo(4.55);
    expect(effectiveSpeedTps(20, effects, 0)).toBeCloseTo(18.2);
    expect(effectiveSpeedTps(2, effects, 6)).toBe(2);
  });

  it('applies surge immediately on pickup and slow cancels most of it', () => {
    const engine = start();
    engine.debug.grantPowerUp('surge');
    expect(engine.state.speedTps).toBeCloseTo(7);
    engine.debug.grantPowerUp('slow');
    expect(engine.state.speedTps).toBeCloseTo(4.55);
  });
});

describe('magnet', () => {
  it('pulls the nearest food one free cell toward the head every 0.25s', () => {
    const engine = start(makeLevel(), { baseSpeedTps: 20 });
    engine.state.foods = [];
    engine.placeFood('apple', { x: 12, y: 5 });
    engine.debug.grantPowerUp('magnet');

    engine.tick();
    expect(engine.state.foods[0]?.cell).toEqual({ x: 12, y: 6 });

    // Keep the head in place so the food stays inside the 4-cell radius while
    // the 0.25s pull cadence is exercised.
    for (let index = 0; index < 6; index += 1) {
      engine.state.snake = createSnake({ x: 12, y: 9 }, 'right', 4);
      engine.tick();
    }

    expect(engine.state.foods[0]?.cell).toEqual({ x: 12, y: 7 });
  });

  it('does not pull through walls or attract data fragments', () => {
    const blocked = start(makeLevel({}, { '12,6': '#' }), { baseSpeedTps: 20 });
    blocked.placeFood('apple', { x: 12, y: 5 });
    blocked.debug.grantPowerUp('magnet');
    blocked.tick();
    expect(blocked.state.foods[0]?.cell).toEqual({ x: 12, y: 5 });

    const fragment = start(makeLevel(), { baseSpeedTps: 20 });
    fragment.placeFood('fragment', { x: 12, y: 5 });
    fragment.debug.grantPowerUp('magnet');
    fragment.tick();
    expect(fragment.state.foods[0]?.cell).toEqual({ x: 12, y: 5 });
  });

  it('moves food without auto-collecting it', () => {
    const engine = start(makeLevel(), { baseSpeedTps: 20 });
    engine.placeFood('apple', { x: 12, y: 5 });
    engine.debug.grantPowerUp('magnet');
    engine.tick();

    expect(engine.state.foods).toHaveLength(1);
    expect(engine.state.stats.foodsEaten).toBe(0);
  });
});

describe('phase and shield through the pickup path', () => {
  it('refreshes shield duration without adding a second layer', () => {
    const engine = start();
    engine.debug.grantPowerUp('shield');
    engine.state.timeSec += 20;
    engine.debug.grantPowerUp('shield');

    expect(engine.state.effects.shieldUntilSec).toBeCloseTo(engine.state.timeSec + 45);
    expect(engine.activePowerUps.filter((entry) => entry.id === 'shield')).toHaveLength(1);

    engine.tick();
    expect(engine.state.hearts).toBe(3);
  });

  it('phase ignores a mine and keeps the shield for a later wall hit', () => {
    const engine = start(makeLevel({}, { '13,9': 'M' }));
    engine.placePowerUp('phase', { x: 11, y: 9 });
    engine.placePowerUp('shield', { x: 10, y: 9 });
    engine.activatePhase(5);
    engine.activateShield(45);

    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
    expect(engine.drainEvents().some((event) => event.type === 'snake:shielded')).toBe(false);
  });

  it('pushes the head out of a phase wall when the phase timer ends', () => {
    const engine = start(makeLevel({}, { '13,9': '=', '14,9': '=', '15,9': '=' }));
    engine.debug.grantPowerUp('phase');
    engine.tick();
    expect(headOf(engine)).toEqual({ x: 13, y: 9 });
    expect(engine.state.hearts).toBe(3);

    engine.state.effects.phaseUntilSec = engine.state.timeSec + 0.01;
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(headOf(engine)).toEqual({ x: 16, y: 9 });
    expect(engine.drainEvents()).toContainEqual({ type: 'powerup:ended', id: 'phase' });
  });

  it('shield absorbs one mine hit without clearing the combo, then expires', () => {
    const engine = start(makeLevel({}, { '13,9': 'M' }));
    engine.debug.grantPowerUp('shield');
    engine.state.combo = { combo: 3, multiplier: 3, remainingSec: 4, maxCombo: 3 };
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.combo.combo).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:shielded',
      cause: 'obstacle',
      heartsLeft: 3,
    });

    engine.debug.step(20);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
  });

  it('uses the one-second post-shield invulnerability to survive consecutive hazards', () => {
    const engine = start(makeLevel({}, { '13,9': 'M', '14,9': 'M' }));
    engine.debug.grantPowerUp('shield');

    engine.tick();
    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
    expect(engine.state.snake.invulnUntilSec).toBeGreaterThan(engine.state.timeSec + 0.9);
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:shielded',
      cause: 'obstacle',
      heartsLeft: 3,
    });

    engine.tick();
    engine.tick();

    const events = engine.drainEvents();

    expect(engine.state.hearts).toBe(3);
    expect(events.some((event) => event.type === 'snake:damaged')).toBe(false);
    expect(events.some((event) => event.type === 'snake:shielded')).toBe(false);
  });

  it('phase + shield still spends the shield on a static wall', () => {
    const engine = start(makeLevel({}, { '13,9': '#' }));
    engine.debug.grantPowerUp('phase');
    engine.debug.grantPowerUp('shield');
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:shielded',
      cause: 'wall',
      heartsLeft: 3,
    });
  });

  it('phase + shield lets phase ignore the mine and preserves the shield timer', () => {
    const engine = start(makeLevel({}, { '13,9': 'M' }));
    engine.debug.grantPowerUp('phase');
    engine.debug.grantPowerUp('shield');
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);
  });
});

describe('trim', () => {
  it('consumes growth first, then removes four body cells and awards 100', () => {
    const engine = start();
    engine.state.snake = createSnake({ x: 12, y: 9 }, 'right', 10);
    engine.state.snake.growth = 2;
    engine.debug.grantPowerUp('trim');

    expect(engine.state.snake.growth).toBe(0);
    expect(engine.state.snake.cells).toHaveLength(8);
    expect(engine.state.score).toBe(TRIM_SCORE);
    expect(engine.state.stats.baseScore).toBe(TRIM_SCORE);
  });

  it('never shortens below three cells', () => {
    const engine = start();
    engine.state.snake = createSnake({ x: 12, y: 9 }, 'right', 4);
    engine.debug.grantPowerUp('trim');
    expect(engine.state.snake.cells).toHaveLength(3);

    engine.debug.grantPowerUp('trim');
    expect(engine.state.snake.cells).toHaveLength(3);
    expect(engine.state.score).toBe(TRIM_SCORE * 2);
  });
});

describe('blast and lucky', () => {
  const block = {
    type: 'moving-block' as const,
    id: 'block-blast',
    length: 3,
    from: { x: 13, y: 9 },
    to: { x: 16, y: 9 },
    axis: 'horizontal' as const,
    periodSec: 6,
  };

  it('blast destroys mines and whole moving walls inside radius 3', () => {
    const engine = start(makeLevel({ hazards: [block] }, { '14,8': 'M' }));
    engine.debug.grantPowerUp('blast');

    expect(engine.state.hazards.mines).toHaveLength(0);
    expect(engine.state.hazards.movingBlocks).toHaveLength(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'powerup:blast',
      center: { x: 12, y: 9 },
      removed: 2,
    });
  });

  it('lucky spawns five apples at Manhattan distance 2–4', () => {
    const engine = start();
    engine.debug.grantPowerUp('lucky');

    expect(engine.state.foods).toHaveLength(5);
    const head = headOf(engine);

    for (const food of engine.state.foods) {
      const distance = Math.abs(food.cell.x - head.x) + Math.abs(food.cell.y - head.y);
      expect(food.kind).toBe('apple');
      expect(distance).toBeGreaterThanOrEqual(2);
      expect(distance).toBeLessThanOrEqual(4);
    }
  });

  it('lucky respects the board-wide cap of eight foods', () => {
    const engine = start();

    for (const [x, y] of [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
      [6, 1],
      [7, 1],
    ] as const) {
      engine.placeFood('apple', { x, y });
    }

    engine.debug.grantPowerUp('lucky');

    expect(engine.state.foods).toHaveLength(8);
  });

  it('lucky is a safe no-op when the board has no room', () => {
    const engine = new GameEngine({ mode: 'endless', seed: 'full', cols: 5, rows: 5 });
    engine.start();
    engine.state.foods = [];

    for (let y = 0; y < 5; y += 1) {
      for (let x = 0; x < 5; x += 1) {
        if (!engine.state.snake.cells.some((cell) => cell.x === x && cell.y === y)) {
          engine.placeFood('apple', { x, y });
        }
      }
    }

    expect(() => engine.grantPowerUp('lucky')).not.toThrow();
    expect(engine.drainEvents()).toContainEqual({ type: 'powerup:lucky', cells: [] });
  });

  it('blast still fires when there is nothing to destroy', () => {
    const engine = start();
    engine.debug.grantPowerUp('blast');
    expect(engine.drainEvents()).toContainEqual({
      type: 'powerup:blast',
      center: { x: 12, y: 9 },
      removed: 0,
    });
  });
});

describe('multiplier', () => {
  it('doubles the combo multiplier while active', () => {
    const engine = start();
    const head = headOf(engine);
    engine.placeFood('apple', { x: head.x + 1, y: head.y });
    engine.tick();
    engine.debug.grantPowerUp('multiplier');
    const nextHead = headOf(engine);
    engine.placeFood('apple', { x: nextHead.x + 1, y: nextHead.y });
    engine.tick();

    expect(engine.state.combo.combo).toBe(2);
    expect(engine.state.combo.multiplier).toBe(2);
    expect(effectiveComboMultiplier(2, engine.state.effects, engine.state.timeSec)).toBe(4);
    expect(engine.state.score).toBe(10 + 40);
  });

  it('caps the final multiplier at 16 and restores after expiry', () => {
    const engine = start();
    engine.state.combo = { combo: 8, multiplier: 8, remainingSec: 4, maxCombo: 8 };
    engine.debug.grantPowerUp('multiplier');
    expect(effectiveComboMultiplier(8, engine.state.effects, engine.state.timeSec)).toBe(16);

    engine.state.effects.multiplierUntilSec = engine.state.timeSec + 0.01;
    engine.tick();
    expect(engine.state.combo.multiplier).toBe(8);
    expect(effectiveComboMultiplier(8, engine.state.effects, engine.state.timeSec)).toBe(8);
  });
});

describe('pickup path interactions', () => {
  it.each(['trim', 'blast', 'lucky'] as const)(
    'applies the instant %s effect when collected from the board',
    (id) => {
      const engine = start();
      const head = headOf(engine);
      const pickupCell = { x: head.x + 1, y: head.y };

      engine.placePowerUp(id, pickupCell);
      engine.tick();

      const events = engine.drainEvents();

      expect(events).toContainEqual({
        type: 'powerup:collected',
        id,
        cell: pickupCell,
      });

      if (id === 'trim') {
        expect(engine.state.snake.cells).toHaveLength(3);
        expect(engine.state.score).toBe(TRIM_SCORE);
      } else if (id === 'blast') {
        expect(events).toContainEqual({
          type: 'powerup:blast',
          center: pickupCell,
          removed: 0,
        });
      } else {
        expect(engine.state.foods).toHaveLength(5);
        expect(events).toContainEqual(expect.objectContaining({ type: 'powerup:lucky' }));
      }
    },
  );

  it('resolves hazard damage before a pickup on the same cell', () => {
    const engine = start(makeLevel({}, { '13,9': '#' }));
    engine.placePowerUp('shield', { x: 13, y: 9 });

    engine.tick();

    const events = engine.drainEvents();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.powerUps).toHaveLength(1);
    expect(events.some((event) => event.type === 'powerup:collected')).toBe(false);
    expect(events).toContainEqual({ type: 'snake:damaged', cause: 'wall', heartsLeft: 2 });
  });

  it('carries a shield collected on the move into the next tick laser hit', () => {
    const engine = start(
      makeLevel({
        hazards: [
          {
            type: 'laser',
            id: 'pickup-laser',
            cells: [
              { x: 14, y: 9 },
              { x: 15, y: 9 },
            ],
            warnSec: 0.75,
            activeSec: 1.5,
            cooldownSec: 2,
            offsetSec: 0.76,
          },
        ],
      }),
    );
    const head = headOf(engine);
    engine.placePowerUp('shield', { x: head.x + 1, y: head.y });

    engine.tick();
    expect(engine.state.effects.shieldUntilSec).toBeGreaterThan(engine.state.timeSec);

    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.effects.shieldUntilSec).toBe(0);
    expect(engine.drainEvents()).toContainEqual({
      type: 'snake:shielded',
      cause: 'obstacle',
      heartsLeft: 3,
    });
  });

  it('carries a phase collected on the move through the next phase wall', () => {
    const engine = start(makeLevel({}, { '14,9': '=' }));
    const head = headOf(engine);
    engine.placePowerUp('phase', { x: head.x + 1, y: head.y });

    engine.tick();
    engine.tick();

    expect(engine.state.hearts).toBe(3);
    expect(engine.state.snake.cells[0]).toEqual({ x: 14, y: 9 });
    expect(engine.state.effects.phaseUntilSec).toBeGreaterThan(engine.state.timeSec);
  });
});

describe('pure timer helpers', () => {
  it('reports only active timers and clears exactly the elapsed ones', () => {
    const effects = emptyEffects();
    effects.surgeUntilSec = 3;
    effects.shieldUntilSec = 10;
    effects.slowUntilSec = 1;

    expect(activePowerUpTimers(effects, 0).map((entry) => entry.id)).toEqual([
      'surge',
      'slow',
      'shield',
    ]);
    expect(expireTimedPowerUps(effects, 1)).toEqual(['slow']);
    expect(activePowerUpTimers(effects, 2).map((entry) => entry.id)).toEqual(['surge', 'shield']);
  });
});
