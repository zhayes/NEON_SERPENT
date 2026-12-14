import { describe, expect, it } from 'vitest';
import type { ObjectiveMetrics } from '@/game/systems/objective-system';
import {
  createObjectiveState,
  objectiveContextFromLevel,
  updateObjectives,
} from '@/game/systems/objective-system';
import type { LevelDef, Objective } from '@/game/levels/schema';
import { levelDefSchema } from '@/game/levels/schema';

const BASE_METRICS: ObjectiveMetrics = {
  foodsEaten: 0,
  goldenFoodsEaten: 0,
  snakeLength: 4,
  score: 0,
  elapsedSec: 0,
  hearts: 3,
  damageTaken: 0,
};

function metrics(overrides: Partial<ObjectiveMetrics> = {}): ObjectiveMetrics {
  return { ...BASE_METRICS, ...overrides };
}

function run(
  objectives: readonly Objective[],
  overrides: Partial<ObjectiveMetrics> = {},
  context: { timeLimitSec?: number; parTimeSec?: number; secondaryTarget?: number } = {},
) {
  return updateObjectives(
    createObjectiveState(objectives),
    { objectives, metrics: metrics(overrides), ...context },
    0,
  );
}

describe('objective system', () => {
  it('completes a collect objective exactly at target and not one food short', () => {
    const objective: Objective = { type: 'collect', target: 5 };

    const missing = run([objective], { foodsEaten: 4 });
    expect(missing.state.completed).toBe(false);
    expect(missing.events).toEqual([]);

    const met = run([objective], { foodsEaten: 5 });
    expect(met.state.completed).toBe(true);
    expect(met.state.progress[0]).toMatchObject({ current: 5, completed: true });
    expect(met.events).toEqual([{ type: 'level:complete', score: 0, timeSec: 0, stars: 3 }]);
  });

  it('counts only golden food for a golden objective', () => {
    const objective: Objective = { type: 'golden', target: 3 };

    const missing = run([objective], { foodsEaten: 20, goldenFoodsEaten: 2 });
    expect(missing.state.completed).toBe(false);

    const met = run([objective], { foodsEaten: 20, goldenFoodsEaten: 3 });
    expect(met.state.completed).toBe(true);
    expect(met.events.some((event) => event.type === 'level:complete')).toBe(true);
  });

  it('completes a survive objective at the exact second and fails at the time limit otherwise', () => {
    const objective: Objective = { type: 'survive', target: 60 };

    const oneTickShort = run([objective], { elapsedSec: 59.99 }, { timeLimitSec: 60 });
    expect(oneTickShort.state.completed).toBe(false);
    expect(oneTickShort.state.failed).toBe(false);

    const exact = run([objective], { elapsedSec: 60 }, { timeLimitSec: 60 });
    expect(exact.state.completed).toBe(true);
    expect(exact.state.failed).toBe(false);
    expect(exact.events[0]?.type).toBe('level:complete');
  });

  it('completes a length objective exactly when the snake reaches the target length', () => {
    const objective: Objective = { type: 'length', target: 8 };

    expect(run([objective], { snakeLength: 7 }).state.completed).toBe(false);
    expect(run([objective], { snakeLength: 8 }).state.completed).toBe(true);
  });

  it('completes a score objective exactly at the target score', () => {
    const objective: Objective = { type: 'score', target: 100 };

    expect(run([objective], { score: 99 }).state.completed).toBe(false);
    expect(run([objective], { score: 100 }).state.completed).toBe(true);
  });

  it('latches completion so repeated updates never emit duplicate events', () => {
    const objective: Objective = { type: 'collect', target: 1 };
    const first = run([objective], { foodsEaten: 1 });
    const second = updateObjectives(
      first.state,
      { objectives: [objective], metrics: metrics({ foodsEaten: 2 }) },
      0,
    );

    expect(second.events).toEqual([]);
    expect(second.state.completed).toBe(true);
  });

  it('reports a typed timeout failure when the limit expires before the objective', () => {
    const objective: Objective = { type: 'collect', target: 10 };
    const result = run([objective], { foodsEaten: 2, elapsedSec: 30 }, { timeLimitSec: 30 });

    expect(result.state.failed).toBe(true);
    expect(result.state.failureReason).toBe('timeout');
    expect(result.events).toEqual([{ type: 'level:failed', reason: 'timeout' }]);
  });

  it('reports a typed hearts failure when the last heart is gone', () => {
    const objective: Objective = { type: 'collect', target: 10 };
    const result = run([objective], { foodsEaten: 2, hearts: 0, damageTaken: 3 });

    expect(result.state.failureReason).toBe('hearts');
    expect(result.events).toEqual([{ type: 'level:failed', reason: 'hearts' }]);
  });

  it('falls back to delta seconds for survive progress when elapsed time is omitted', () => {
    const objective: Objective = { type: 'survive', target: 2 };
    const state = createObjectiveState([objective]);
    const first = updateObjectives(
      state,
      { objectives: [objective], metrics: metrics({ elapsedSec: undefined }) },
      1,
    );
    const second = updateObjectives(
      first.state,
      { objectives: [objective], metrics: metrics({ elapsedSec: undefined }) },
      1,
    );

    expect(first.state.completed).toBe(false);
    expect(second.state.completed).toBe(true);
    expect(second.state.progress[0]?.current).toBe(2);
  });

  it('uses the level secondary target for the survive two-star condition', () => {
    const objective: Objective = { type: 'survive', target: 60 };
    const result = run([objective], { elapsedSec: 60, foodsEaten: 8 }, { secondaryTarget: 8 });

    expect(result.events).toEqual([{ type: 'level:complete', score: 0, timeSec: 60, stars: 3 }]);
  });
});

describe('objectiveContextFromLevel', () => {
  it('reads objectives, timers and secondary target from level data', () => {
    const level: LevelDef = levelDefSchema.parse({
      id: '1-6',
      chapter: 1,
      index: 6,
      name: 'Data Flood',
      ascii: ['.........', '...P.....', '.........', '.........', '.........'],
      objectives: [{ type: 'survive', target: 60 }],
      timeLimitSec: 60,
      parTimeSec: 30,
      speed: { base: 5 },
      food: { normalOnBoard: 2, secondaryTarget: 8 },
    });

    const context = objectiveContextFromLevel(level, metrics());

    expect(context.timeLimitSec).toBe(60);
    expect(context.parTimeSec).toBe(30);
    expect(context.secondaryTarget).toBe(8);
    expect(context.objectives).toEqual([{ type: 'survive', target: 60 }]);
  });
});
