import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { levelDefSchema } from '@/game/levels/schema';
import type { Objective } from '@/game/levels/schema';

function campaign(overrides: {
  objectives: readonly Objective[];
  timeLimitSec?: number;
  parTimeSec?: number;
  hearts?: number;
  baseSpeedTps?: number;
}): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: 'objective-engine',
    baseSpeedTps: 5,
    ...overrides,
  });
  engine.start();
  engine.state.foods = [];
  return engine;
}

function eatNextApple(engine: GameEngine): void {
  engine.state.foods = [];
  const head = engine.state.snake.cells[0];

  if (!head) {
    throw new Error('missing head');
  }

  engine.placeFood('apple', { x: head.x + 1, y: head.y });
  engine.tick();
}

describe('GameEngine objectives', () => {
  it('completes a campaign level and emits stars when the objective is met', () => {
    const engine = campaign({
      objectives: [{ type: 'collect', target: 3 }],
      parTimeSec: 40,
    });

    for (let count = 0; count < 3; count += 1) {
      eatNextApple(engine);
    }

    expect(engine.state.phase).toBe('complete');
    expect(engine.state.objective.completed).toBe(true);
    expect(engine.state.objective.progress[0]).toMatchObject({ current: 3, completed: true });

    const completion = engine.drainEvents().find((event) => event.type === 'level:complete');
    expect(completion).toMatchObject({ type: 'level:complete', stars: 3 });
    expect(engine.tick()).toBe(false);
  });

  it('counts golden food separately for the golden objective', () => {
    const engine = campaign({ objectives: [{ type: 'golden', target: 1 }] });
    const head = engine.state.snake.cells[0];

    if (!head) {
      throw new Error('missing head');
    }

    engine.placeFood('golden', { x: head.x + 1, y: head.y });
    engine.tick();

    expect(engine.state.stats.goldenFoodsEaten).toBe(1);
    expect(engine.state.phase).toBe('complete');
    expect(engine.state.objective.progress[0]).toMatchObject({ current: 1, completed: true });
  });

  it('fails with a typed timeout reason when the limit expires first', () => {
    const engine = campaign({
      objectives: [{ type: 'collect', target: 100 }],
      timeLimitSec: 0.15,
      baseSpeedTps: 20,
    });

    for (let count = 0; count < 3; count += 1) {
      engine.tick();
    }

    expect(engine.state.phase).toBe('failed');
    expect(engine.state.objective.failureReason).toBe('timeout');
    expect(engine.drainEvents()).toContainEqual({
      type: 'level:failed',
      reason: 'timeout',
    });
  });

  it('routes a last-heart failure through the objective system once', () => {
    const engine = campaign({
      objectives: [{ type: 'collect', target: 5 }],
      hearts: 1,
    });

    engine.debug.damage('wall');

    expect(engine.state.phase).toBe('failed');
    expect(engine.state.objective.failureReason).toBe('hearts');
    expect(engine.drainEvents().filter((event) => event.type === 'level:failed')).toHaveLength(1);
  });

  it('rates a one-hit run below three stars', () => {
    const engine = campaign({
      objectives: [{ type: 'collect', target: 1 }],
      parTimeSec: 40,
      hearts: 3,
    });

    engine.debug.damage('wall');
    engine.tick();
    engine.tick();

    expect(engine.state.respawn).toBeNull();
    expect(engine.state.stats.damageTaken).toBe(1);

    eatNextApple(engine);

    const completion = engine.drainEvents().find((event) => event.type === 'level:complete');
    expect(completion).toMatchObject({ type: 'level:complete', stars: 2 });
  });

  it('derives objectives, hearts and speed from level data', () => {
    const level = levelDefSchema.parse({
      id: '1-2',
      chapter: 1,
      index: 2,
      name: 'Data Stream',
      ascii: ['.........', '...P.....', '.........', '.........', '.........'],
      objectives: [{ type: 'collect', target: 8 }],
      parTimeSec: 55,
      speed: { base: 6, rampPerFood: 0.1, cap: 6.4 },
      hearts: 2,
      food: { normalOnBoard: 2 },
    });
    const engine = new GameEngine({ mode: 'campaign', seed: 'level-data', level });
    engine.start();

    expect(engine.state.hearts).toBe(2);
    expect(engine.state.speedTps).toBeCloseTo(6);
    expect(engine.state.objective.progress[0]).toEqual({
      type: 'collect',
      target: 8,
      current: 0,
      completed: false,
    });
    expect(engine.state.foods.filter((food) => food.kind === 'apple')).toHaveLength(2);

    eatNextApple(engine);
    expect(engine.state.speedTps).toBeCloseTo(6.1);
  });
});
