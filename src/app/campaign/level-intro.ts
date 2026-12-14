/**
 * Pure state machine for the campaign level intro card and 3-2-1 countdown.
 *
 * The UI loop feeds real frame deltas into `advanceLevelIntro`; this module
 * never schedules timers itself, which keeps the countdown testable in Node and
 * guarantees the engine cannot tick before the countdown finishes.
 */

/** docs/07 §5.4: 3-2-1 at 400ms per step. */
export const LEVEL_INTRO_COUNTDOWN_STEP_MS = 400;
export const LEVEL_INTRO_COUNTDOWN_FROM = 3;

export type LevelIntroStage = 'card' | 'countdown' | 'done';

export interface LevelIntroState {
  readonly stage: LevelIntroStage;
  /** Remaining countdown value (3, 2, 1) while `stage === 'countdown'`. */
  readonly value: number;
  /** Milliseconds accumulated inside the current countdown step. */
  readonly elapsedMs: number;
}

export const LEVEL_INTRO_DONE: LevelIntroState = Object.freeze({
  stage: 'done',
  value: 0,
  elapsedMs: 0,
});

export function createLevelIntroState(): LevelIntroState {
  return { stage: 'card', value: LEVEL_INTRO_COUNTDOWN_FROM, elapsedMs: 0 };
}

/** START transitions the card into the countdown; repeated calls are no-ops. */
export function beginLevelIntro(state: LevelIntroState): LevelIntroState {
  if (state.stage !== 'card') {
    return state;
  }

  return {
    stage: 'countdown',
    value: LEVEL_INTRO_COUNTDOWN_FROM,
    elapsedMs: 0,
  };
}

/**
 * Accumulate a frame delta. Returns the same object while no countdown step has
 * elapsed so the React loop can skip redundant renders.
 */
export function advanceLevelIntro(state: LevelIntroState, deltaMs: number): LevelIntroState {
  if (state.stage !== 'countdown' || !Number.isFinite(deltaMs) || deltaMs <= 0) {
    return state;
  }

  const elapsedMs = state.elapsedMs + deltaMs;
  const steps = Math.floor(elapsedMs / LEVEL_INTRO_COUNTDOWN_STEP_MS);

  if (steps <= 0) {
    return { ...state, elapsedMs };
  }

  const value = state.value - steps;

  if (value <= 0) {
    return LEVEL_INTRO_DONE;
  }

  return {
    stage: 'countdown',
    value,
    elapsedMs: elapsedMs - steps * LEVEL_INTRO_COUNTDOWN_STEP_MS,
  };
}
