import { GameEngine } from '@/game/core/engine';
import { addCell } from '@/game/core/grid';
import type { Direction, GameEvent, Vec } from '@/game/core/types';
import type { LevelDef } from '@/game/levels/schema';

/**
 * Shared headless route for chapters 2–3.
 *
 * Every map reserves the same hazard-free ring (x 8..16, y 6..12). The snake
 * leaves its spawn spur at (12,9), joins the ring, and then loops forever. The
 * suite places the next apple exactly one tick ahead, so clearing a level only
 * proves the real movement/collision/objective path — no debug completion.
 */
const RING = { left: 8, right: 16, top: 6, bottom: 12 } as const;
const SPAWN = { x: 12, y: 9 } as const;

export type CompleteEvent = Extract<GameEvent, { type: 'level:complete' }>;
export type FailedEvent = Extract<GameEvent, { type: 'level:failed' }>;

export interface LevelRun {
  readonly engine: GameEngine;
  readonly events: readonly GameEvent[];
  readonly completion: CompleteEvent | undefined;
  readonly failure: FailedEvent | undefined;
}

function ringDirection(head: Vec): Direction {
  // Spawn spur: walk right along y=9 until the ring's right edge.
  if (head.y === SPAWN.y && head.x < RING.right) {
    return 'right';
  }

  if (head.x === RING.right && head.y > RING.top) {
    return 'up';
  }

  if (head.y === RING.top && head.x > RING.left) {
    return 'left';
  }

  if (head.x === RING.left && head.y < RING.bottom) {
    return 'down';
  }

  if (head.y === RING.bottom && head.x < RING.right) {
    return 'right';
  }

  throw new Error(`Head at (${head.x}, ${head.y}) left the scripted ring`);
}

function completionEvent(events: readonly GameEvent[]): CompleteEvent | undefined {
  return events.find((event): event is CompleteEvent => event.type === 'level:complete');
}

function failureEvent(events: readonly GameEvent[]): FailedEvent | undefined {
  return events.find((event): event is FailedEvent => event.type === 'level:failed');
}

/**
 * Drive one level. `eatCount` apples are injected on the next ring cell; the
 * remaining ticks just keep the loop alive for survive objectives.
 */
export function runLevel(level: LevelDef, eatCount: number, maxTicks: number): LevelRun {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: `chapters-2-3-headless:${level.id}`,
    level,
  });

  if (!engine.start()) {
    throw new Error(`Level ${level.id} did not enter playing state`);
  }

  engine.state.foods = [];
  engine.state.powerUps = [];

  const events: GameEvent[] = [];
  let eaten = 0;

  for (let tick = 0; tick < maxTicks && engine.state.phase === 'playing'; tick += 1) {
    const head = engine.state.snake.cells[0];

    if (!head) {
      throw new Error(`Level ${level.id} has no snake head`);
    }

    const direction = ringDirection(head);
    const next = addCell(head, direction);

    // Keep the route deterministic: only the scripted apple may be consumed.
    engine.state.foods = [];
    engine.state.powerUps = [];

    if (eaten < eatCount) {
      engine.placeFood('apple', next);
      eaten += 1;
    }

    if (direction !== engine.state.snake.direction) {
      if (!engine.pushInput(direction)) {
        throw new Error(`Level ${level.id} rejected scripted turn ${direction}`);
      }
    }

    engine.tick();
    events.push(...engine.drainEvents());
  }

  return {
    engine,
    events,
    completion: completionEvent(events),
    failure: failureEvent(events),
  };
}
