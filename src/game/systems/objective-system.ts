/**
 * Declarative objective evaluation. Objective targets come from the LevelDef
 * (or the engine's explicit campaign options); this module contains no level
 * specific numbers and never touches DOM/storage.
 *
 * The system is deterministic and tick-driven: callers pass the current
 * metrics every logic tick and receive an immutable next state plus any
 * completion/failure events. Once a run completes or fails the result latches,
 * so repeated calls cannot emit duplicate events.
 */
import type { FailReason, GameEvent, ObjectiveProgress, ObjectiveState } from '../core/types';
import type { LevelDef, Objective, ObjectiveType } from '../levels/schema';
import { calculateStars } from './star-rating';

export interface ObjectiveMetrics {
  readonly foodsEaten: number;
  readonly goldenFoodsEaten: number;
  readonly snakeLength: number;
  readonly score: number;
  /** Authoritative run time; falls back to state.elapsedSec + dt when omitted. */
  readonly elapsedSec?: number;
  readonly hearts: number;
  readonly damageTaken: number;
}

export interface ObjectiveContext {
  readonly objectives: readonly Objective[];
  readonly metrics: ObjectiveMetrics;
  readonly timeLimitSec?: number;
  readonly parTimeSec?: number;
  /** Survive levels: ★★ is "collect >= secondaryTarget" instead of par time. */
  readonly secondaryTarget?: number;
}

export interface ObjectiveUpdate {
  readonly state: ObjectiveState;
  readonly events: readonly GameEvent[];
}

const FAILURE_HEARTS: FailReason = 'hearts';
const FAILURE_TIMEOUT: FailReason = 'timeout';

/** Campaign objectives are fully data-driven by LevelDef. */
export function objectiveContextFromLevel(
  level: Pick<LevelDef, 'objectives' | 'timeLimitSec' | 'parTimeSec' | 'food'>,
  metrics: ObjectiveMetrics,
): ObjectiveContext {
  return {
    objectives: level.objectives,
    metrics,
    timeLimitSec: level.timeLimitSec,
    parTimeSec: level.parTimeSec,
    secondaryTarget: level.food.secondaryTarget,
  };
}

export function createObjectiveState(objectives: readonly Objective[]): ObjectiveState {
  return {
    progress: objectives.map((objective) => ({
      type: objective.type,
      target: objective.target,
      current: 0,
      completed: false,
    })),
    elapsedSec: 0,
    completed: false,
    failed: false,
    failureReason: null,
  };
}

function progressFor(type: ObjectiveType, metrics: ObjectiveMetrics, elapsedSec: number): number {
  switch (type) {
    case 'collect':
      return metrics.foodsEaten;
    case 'golden':
      return metrics.goldenFoodsEaten;
    case 'survive':
      return elapsedSec;
    case 'length':
      return metrics.snakeLength;
    case 'score':
      return metrics.score;
  }
}

function primaryType(objectives: readonly Objective[]): ObjectiveType | undefined {
  return objectives[0]?.type;
}

/**
 * Advance every objective and emit `level:complete` / `level:failed` exactly
 * once. Completion takes priority over failure on the same tick (for example a
 * survive objective reaching its target exactly at the time limit).
 */
export function updateObjectives(
  state: ObjectiveState,
  context: ObjectiveContext,
  deltaSec: number,
): ObjectiveUpdate {
  if (state.completed || state.failed || context.objectives.length === 0) {
    return { state, events: [] };
  }

  const fallbackElapsed = state.elapsedSec + Math.max(0, deltaSec);
  const elapsedSec = Math.max(state.elapsedSec, context.metrics.elapsedSec ?? fallbackElapsed);

  const progress: ObjectiveProgress[] = context.objectives.map((objective, index) => {
    const previous = state.progress[index];
    const raw = Math.max(0, progressFor(objective.type, context.metrics, elapsedSec));
    const current = previous?.completed ? Math.max(previous.current, raw) : raw;

    return {
      type: objective.type,
      target: objective.target,
      current,
      completed: previous?.completed === true || current >= objective.target,
    };
  });

  const primary = progress[0];
  const completed = primary?.completed === true;

  if (completed) {
    const rating = calculateStars({
      completed: true,
      timeSec: elapsedSec,
      parTimeSec: context.parTimeSec,
      damageTaken: context.metrics.damageTaken,
      objectiveType: primaryType(context.objectives),
      foodsEaten: context.metrics.foodsEaten,
      secondaryTarget: context.secondaryTarget,
    });

    const next: ObjectiveState = {
      progress,
      elapsedSec,
      completed: true,
      failed: false,
      failureReason: null,
    };

    return {
      state: next,
      events: [
        {
          type: 'level:complete',
          score: context.metrics.score,
          timeSec: elapsedSec,
          stars: rating.stars,
        },
      ],
    };
  }

  let failureReason: FailReason | null = null;

  if (context.metrics.hearts <= 0) {
    failureReason = FAILURE_HEARTS;
  } else if (context.timeLimitSec !== undefined && elapsedSec >= context.timeLimitSec) {
    failureReason = FAILURE_TIMEOUT;
  }

  if (failureReason) {
    return {
      state: {
        progress,
        elapsedSec,
        completed: false,
        failed: true,
        failureReason,
      },
      events: [{ type: 'level:failed', reason: failureReason }],
    };
  }

  return {
    state: { progress, elapsedSec, completed: false, failed: false, failureReason: null },
    events: [],
  };
}
