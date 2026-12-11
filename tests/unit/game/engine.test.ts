import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { createSnake } from '@/game/core/snake';
import type { GameEvent } from '@/game/core/types';

function endless(seed = 'engine-test'): GameEngine {
  const engine = new GameEngine({ mode: 'endless', seed });
  engine.start();
  return engine;
}

function clearFoods(engine: GameEngine): void {
  engine.state.foods = [];
}

describe('GameEngine', () => {
  it('advances exactly one fixed tick with no wall-clock dependency', () => {
    const engine = endless('tick');
    clearFoods(engine);
    const startHead = engine.state.snake.cells[0];

    expect(engine.state.phase).toBe('playing');
    expect(engine.tick()).toBe(true);

    expect(engine.state.tick).toBe(1);
    expect(engine.state.timeSec).toBeCloseTo(1 / 5);
    expect(engine.state.snake.cells[0]).toEqual({
      x: (startHead?.x ?? 0) + 1,
      y: startHead?.y ?? 0,
    });
  });

  it('freezes while paused and clears buffered input on resume', () => {
    const engine = endless('pause');
    clearFoods(engine);
    engine.pushInput('up');

    expect(engine.pause()).toBe(true);
    const tick = engine.state.tick;
    const time = engine.state.timeSec;

    expect(engine.tick()).toBe(false);
    expect(engine.state.tick).toBe(tick);
    expect(engine.state.timeSec).toBe(time);

    expect(engine.resume()).toBe(true);
    expect(engine.pendingInputs).toHaveLength(0);
    expect(engine.tick()).toBe(true);
  });

  it('ignores reverse input and applies queued turns in order', () => {
    const engine = endless('input');
    clearFoods(engine);

    expect(engine.pushInput('left')).toBe(false);
    expect(engine.pushInput('up')).toBe(true);
    expect(engine.pushInput('left')).toBe(true);
    expect(engine.pendingInputs).toHaveLength(2);

    engine.tick();
    expect(engine.state.snake.direction).toBe('up');

    engine.tick();
    expect(engine.state.snake.direction).toBe('left');
  });

  it('eats food, grows, scores with the combo multiplier and emits events', () => {
    const engine = endless('eat');
    clearFoods(engine);
    const head = engine.state.snake.cells[0];

    if (!head) {
      throw new Error('missing head');
    }

    engine.placeFood('apple', { x: head.x + 1, y: head.y });
    engine.tick();

    expect(engine.state.score).toBe(10);
    expect(engine.state.stats.foodsEaten).toBe(1);
    expect(engine.state.combo.combo).toBe(1);
    expect(engine.state.combo.multiplier).toBe(1);
    expect(engine.state.snake.cells).toHaveLength(5);

    const events = engine.drainEvents();
    expect(events).toContainEqual({
      type: 'food:eaten',
      kind: 'apple',
      cell: { x: head.x + 1, y: head.y },
      score: 10,
      combo: 1,
    });
  });

  it('refills apples on the tick after one is eaten', () => {
    const engine = endless('refill');
    clearFoods(engine);
    const head = engine.state.snake.cells[0];

    if (!head) {
      throw new Error('missing head');
    }

    engine.placeFood('apple', { x: 0, y: 0 });
    engine.placeFood('apple', { x: head.x + 1, y: head.y });
    engine.tick();

    const applesAfterEat = engine.state.foods.filter((food) => food.kind === 'apple');
    expect(applesAfterEat).toHaveLength(1);

    engine.tick();
    const applesAfterRefill = engine.state.foods.filter((food) => food.kind === 'apple');
    expect(applesAfterRefill).toHaveLength(2);
  });

  it('uses the combo multiplier on consecutive food', () => {
    const engine = endless('combo');
    clearFoods(engine);

    const firstHead = engine.state.snake.cells[0];

    if (!firstHead) {
      throw new Error('missing head');
    }

    engine.placeFood('apple', { x: firstHead.x + 1, y: firstHead.y });
    engine.tick();

    engine.placeFood('apple', { x: firstHead.x + 2, y: firstHead.y });
    engine.tick();

    expect(engine.state.combo.combo).toBe(2);
    expect(engine.state.combo.multiplier).toBe(2);
    expect(engine.state.score).toBe(10 + 20);
  });

  it('expires the combo window without food', () => {
    const engine = new GameEngine({
      mode: 'endless',
      seed: 'expire',
      cols: 200,
      rows: 50,
      baseSpeedTps: 20,
    });
    engine.start();
    clearFoods(engine);
    const head = engine.state.snake.cells[0];

    if (!head) {
      throw new Error('missing head');
    }

    engine.placeFood('apple', { x: head.x + 1, y: head.y });
    engine.tick();
    expect(engine.state.combo.combo).toBe(1);

    engine.debug.step(90);

    expect(engine.state.phase).toBe('playing');
    expect(engine.state.combo.combo).toBe(0);
    expect(engine.state.combo.multiplier).toBe(1);
  });

  it('dies on wall collision with one heart in endless', () => {
    const engine = endless('wall');
    clearFoods(engine);
    engine.state.snake = createSnake({ x: 23, y: 2 }, 'right', 4);

    engine.tick();

    expect(engine.state.hearts).toBe(0);
    expect(engine.state.phase).toBe('failed');
    expect(engine.state.score).toBe(0);

    const events: GameEvent[] = engine.drainEvents();
    expect(events.some((event) => event.type === 'snake:damaged')).toBe(true);
    expect(events.some((event) => event.type === 'snake:died')).toBe(true);
    expect(events).toContainEqual({ type: 'level:failed', reason: 'hearts' });
  });

  it('detects self collision', () => {
    const engine = endless('self');
    clearFoods(engine);
    engine.state.snake = {
      cells: [
        { x: 2, y: 2 },
        { x: 2, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ],
      direction: 'up',
      growth: 1,
      alive: true,
      invulnUntilSec: 0,
    };

    engine.tick();

    expect(engine.state.phase).toBe('failed');
    expect(engine.state.hearts).toBe(0);
  });

  it('respawns a campaign snake after losing a heart', () => {
    const engine = new GameEngine({
      mode: 'campaign',
      seed: 'lives',
      cols: 24,
      rows: 18,
      baseSpeedTps: 5,
    });
    engine.start();
    clearFoods(engine);

    expect(engine.state.hearts).toBe(3);

    engine.state.snake = createSnake({ x: 23, y: 2 }, 'right', 4);
    engine.tick();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.phase).toBe('playing');
    expect(engine.state.respawn?.remainingSec).toBeGreaterThan(0);
    expect(engine.state.snake.alive).toBe(false);

    engine.tick();
    engine.tick();

    expect(engine.state.snake.alive).toBe(true);
    expect(engine.state.snake.cells).toHaveLength(4);
    expect(engine.state.respawn).toBeNull();
    expect(engine.state.snake.invulnUntilSec).toBeGreaterThan(engine.state.timeSec);
    expect(engine.drainEvents().some((event) => event.type === 'snake:respawned')).toBe(true);
  });

  it('stops growing at the length cap', () => {
    const engine = new GameEngine({
      mode: 'campaign',
      seed: 'length-cap',
      cols: 200,
      rows: 10,
    });
    engine.start();
    clearFoods(engine);

    const cells = Array.from({ length: 120 }, (_, index) => ({ x: 120 - index, y: 5 }));
    engine.state.snake = {
      cells,
      direction: 'right',
      growth: 3,
      alive: true,
      invulnUntilSec: 0,
    };

    engine.tick();

    expect(engine.state.snake.cells).toHaveLength(120);
    expect(engine.state.snake.growth).toBe(0);
    expect(engine.state.snake.cells[0]).toEqual({ x: 121, y: 5 });
  });

  it('ignores damage during respawn invulnerability', () => {
    const engine = endless('invuln');
    clearFoods(engine);
    engine.state.snake = createSnake({ x: 23, y: 2 }, 'right', 4);
    engine.state.snake.invulnUntilSec = engine.state.timeSec + 2;

    engine.tick();

    expect(engine.state.hearts).toBe(1);
    expect(engine.state.phase).toBe('playing');
    expect(engine.state.respawn).toBeNull();
  });

  it('is deterministic for the same seed and scripted inputs', () => {
    const script = ['up', 'left', 'down', 'right', 'up', 'left'] as const;

    const run = () => {
      const engine = endless('replay');
      const events: GameEvent[] = [];

      for (let index = 0; index < 40; index += 1) {
        const direction = script[index % script.length];

        if (direction) {
          engine.pushInput(direction);
        }

        engine.tick();
        events.push(...engine.drainEvents());
      }

      return { snapshot: engine.snapshot(), events };
    };

    expect(run()).toEqual(run());
  });

  it('ramps endless speed every five foods while food keeps refilling', () => {
    const engine = endless('speed-ramp');

    for (let count = 0; count < 5; count += 1) {
      clearFoods(engine);
      const head = engine.state.snake.cells[0];

      if (!head) {
        throw new Error('missing head');
      }

      engine.placeFood('apple', { x: head.x + 1, y: head.y });
      engine.tick();
    }

    expect(engine.state.stats.foodsEaten).toBe(5);
    expect(engine.state.speedTps).toBeCloseTo(5.15);

    engine.tick();
    expect(engine.state.foods.filter((food) => food.kind === 'apple').length).toBeGreaterThan(0);
  });

  it('restarts into a fresh playing session', () => {
    const engine = endless('restart');
    clearFoods(engine);
    engine.state.score = 99;
    engine.state.tick = 7;

    engine.restart('restart');

    expect(engine.state.phase).toBe('playing');
    expect(engine.state.tick).toBe(0);
    expect(engine.state.score).toBe(0);
    expect(engine.state.hearts).toBe(1);
  });
});
