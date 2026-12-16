import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { addCell } from '@/game/core/grid';
import type { Direction, FoodKind, GameEvent } from '@/game/core/types';
import { campaignLevels, chapter1Levels } from '@/game/levels/definitions';
import { validateLevels } from '@/game/levels/validate';

/**
 * Headless chapter-1 completion suite.
 *
 * Every level is driven by the same deterministic loop: steer with buffered
 * inputs, inject the next food with engine.debug.placeFood, then assert the
 * typed level:complete event. Fixed seeds make snapshots reproducible.
 */

const LOOP = { left: 3, right: 20, top: 3, bottom: 15 } as const;

type CompleteEvent = Extract<GameEvent, { type: 'level:complete' }>;
type FailedEvent = Extract<GameEvent, { type: 'level:failed' }>;

function getLevel(id: string) {
  const level = chapter1Levels.find((entry) => entry.id === id);

  if (!level) {
    throw new Error(`Missing chapter 1 level ${id}`);
  }

  return level;
}

function startLevel(id: string): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: `chapter1-headless:${id}`,
    level: getLevel(id),
  });

  expect(engine.start()).toBe(true);
  // Remove random spawns so every assertion is about the scripted input.
  engine.state.foods = [];
  return engine;
}

function nextLoopDirection(engine: GameEngine): Direction {
  const head = engine.state.snake.cells[0];

  if (!head) {
    throw new Error('Snake has no head');
  }

  switch (engine.state.snake.direction) {
    case 'right':
      return head.x >= LOOP.right ? 'down' : 'right';
    case 'down':
      return head.y >= LOOP.bottom ? 'left' : 'down';
    case 'left':
      return head.x <= LOOP.left ? 'up' : 'left';
    case 'up':
      return head.y <= LOOP.top ? 'right' : 'up';
  }
}

function advance(engine: GameEngine, events: GameEvent[]): void {
  engine.tick();
  events.push(...engine.drainEvents());
}

function steer(engine: GameEngine): void {
  const direction = nextLoopDirection(engine);

  if (direction !== engine.state.snake.direction) {
    engine.pushInput(direction);
  }
}

/** Place `kind` on the next cell of the loop, steer there, and consume it. */
function eatNext(engine: GameEngine, kind: FoodKind, events: GameEvent[]): void {
  const head = engine.state.snake.cells[0];

  if (!head) {
    throw new Error('Snake has no head');
  }

  engine.state.foods = [];
  const direction = nextLoopDirection(engine);
  engine.placeFood(kind, addCell(head, direction));
  steer(engine);
  advance(engine, events);
}

function eat(engine: GameEngine, kind: FoodKind, count: number, events: GameEvent[]): void {
  for (let index = 0; index < count && engine.state.phase === 'playing'; index += 1) {
    eatNext(engine, kind, events);
  }
}

/** Keep looping around a safe rectangle without injecting food. */
function survive(engine: GameEngine, maxTicks: number, events: GameEvent[]): void {
  for (let index = 0; index < maxTicks && engine.state.phase === 'playing'; index += 1) {
    steer(engine);
    advance(engine, events);
  }
}

function completionEvent(events: readonly GameEvent[]): CompleteEvent | undefined {
  return events.find((event): event is CompleteEvent => event.type === 'level:complete');
}

function failureEvent(events: readonly GameEvent[]): FailedEvent | undefined {
  return events.find((event): event is FailedEvent => event.type === 'level:failed');
}

function expectCompletion(engine: GameEngine, events: readonly GameEvent[], stars: number): void {
  const completion = completionEvent(events);

  expect(completion).toMatchObject({ type: 'level:complete', stars });
  expect(engine.state.phase).toBe('complete');
  expect(engine.state.objective.completed).toBe(true);
  expect(engine.state.objective.failed).toBe(false);
  expect(engine.tick()).toBe(false);
}

describe('chapter 1 definitions', () => {
  it('matches the docs/04 level table', () => {
    expect(chapter1Levels.map((level) => level.id)).toEqual([
      '1-1',
      '1-2',
      '1-3',
      '1-4',
      '1-5',
      '1-6',
    ]);
    expect(chapter1Levels.map((level) => level.nameEn)).toEqual([
      'First Contact',
      'Data Stream',
      'Boundary Protocol',
      'Golden Signal',
      'Overclock',
      'Data Flood',
    ]);
    expect(chapter1Levels.map((level) => level.objectives[0])).toEqual([
      { type: 'collect', target: 5 },
      { type: 'collect', target: 8 },
      { type: 'collect', target: 10 },
      { type: 'golden', target: 3 },
      { type: 'collect', target: 15 },
      { type: 'survive', target: 60 },
    ]);
    expect(chapter1Levels.map((level) => level.parTimeSec)).toEqual([
      40,
      55,
      65,
      75,
      85,
      undefined,
    ]);
    expect(chapter1Levels.map((level) => level.hearts)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(chapter1Levels.map((level) => level.speed)).toEqual([
      { base: 5.0 },
      { base: 5.0, rampPerFood: 0.1, cap: 6.0 },
      { base: 5.5 },
      { base: 5.5 },
      { base: 6.0, rampPerFood: 0.12, cap: 7.5 },
      { base: 5.5, cap: 8.0 },
    ]);
    expect(chapter1Levels[3]?.food).toMatchObject({
      normalOnBoard: 1,
      goldenEvery: 4,
      goldenAtStart: true,
    });
    expect(chapter1Levels[5]?.food).toMatchObject({ normalOnBoard: 2, secondaryTarget: 8 });
    expect(chapter1Levels[4]?.availablePowerUps).toEqual(['surge', 'slow']);
    expect(chapter1Levels[5]?.availablePowerUps).toEqual(['shield', 'trim', 'slow']);
  });

  it('uses 24x18 rectangular ASCII maps', () => {
    for (const level of chapter1Levels) {
      expect(level.ascii).toHaveLength(18);

      for (const row of level.ascii) {
        expect(row).toHaveLength(24);
      }
    }
  });

  it('passes the shared level validator and is exported to the campaign', () => {
    expect(validateLevels(chapter1Levels)).toEqual([]);
    expect(campaignLevels.slice(0, chapter1Levels.length)).toEqual(chapter1Levels);
    expect(campaignLevels.length).toBeGreaterThan(chapter1Levels.length);
  });
});

describe('chapter 1 headless completion', () => {
  it('1-1 completes after eating 5 foods within par', () => {
    const engine = startLevel('1-1');
    const events: GameEvent[] = [];

    eat(engine, 'apple', 5, events);

    expect(engine.state.objective.progress[0]).toMatchObject({
      type: 'collect',
      target: 5,
      current: 5,
      completed: true,
    });
    expectCompletion(engine, events, 3);
  });

  it('1-2 completes 8 foods with the per-food speed ramp', () => {
    const engine = startLevel('1-2');
    const events: GameEvent[] = [];

    eat(engine, 'apple', 8, events);

    expect(engine.state.speedTps).toBeCloseTo(5.8);
    expectCompletion(engine, events, 3);
  });

  it('1-3 completes 10 foods on the four-pillar board', () => {
    const engine = startLevel('1-3');
    const events: GameEvent[] = [];

    eat(engine, 'apple', 10, events);

    expectCompletion(engine, events, 3);
  });

  it('1-4 completes after collecting 3 golden foods', () => {
    const engine = startLevel('1-4');
    const events: GameEvent[] = [];

    eat(engine, 'golden', 3, events);

    expect(engine.state.stats.goldenFoodsEaten).toBe(3);
    expect(engine.state.objective.progress[0]).toMatchObject({
      type: 'golden',
      current: 3,
      completed: true,
    });
    expectCompletion(engine, events, 3);
  });

  it('1-5 completes 15 foods while the speed ramp is capped at 7.5', () => {
    const engine = startLevel('1-5');
    const events: GameEvent[] = [];

    eat(engine, 'apple', 15, events);

    expect(engine.state.stats.foodsEaten).toBe(15);
    expect(engine.state.speedTps).toBeCloseTo(7.5);
    expectCompletion(engine, events, 3);
  });

  it('1-6 survives 60s and earns three stars with the 8-food secondary target', () => {
    const engine = startLevel('1-6');
    const events: GameEvent[] = [];

    eat(engine, 'apple', 8, events);
    expect(engine.state.phase).toBe('playing');

    survive(engine, 400, events);

    expect(engine.state.timeSec).toBeGreaterThanOrEqual(60);
    expect(engine.state.objective.progress[0]).toMatchObject({
      type: 'survive',
      target: 60,
      completed: true,
    });
    expectCompletion(engine, events, 3);
  });
});

describe('chapter 1 failure path', () => {
  it('1-1 fails through the objective system when the last heart is lost', () => {
    const engine = startLevel('1-1');
    const events: GameEvent[] = [];

    engine.debug.damage('wall');
    events.push(...engine.drainEvents());
    engine.debug.damage('wall');
    events.push(...engine.drainEvents());
    engine.debug.damage('wall');
    events.push(...engine.drainEvents());

    expect(engine.state.hearts).toBe(0);
    expect(engine.state.phase).toBe('failed');
    expect(engine.state.objective.failureReason).toBe('hearts');
    expect(failureEvent(events)).toEqual({ type: 'level:failed', reason: 'hearts' });
    expect(events.some((event) => event.type === 'level:complete')).toBe(false);
  });
});

describe('chapter 1 determinism', () => {
  it('replays the same seed and script to the same snapshot', () => {
    function run(): { snapshot: ReturnType<GameEngine['snapshot']>; events: GameEvent[] } {
      const engine = startLevel('1-5');
      const events: GameEvent[] = [];
      eat(engine, 'apple', 15, events);
      return { snapshot: engine.snapshot(), events };
    }

    const first = run();
    const second = run();

    expect(first).toEqual(second);
  });
});
