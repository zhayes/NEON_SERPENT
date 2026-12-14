import { describe, expect, it } from 'vitest';
import {
  LEVEL_INTRO_COUNTDOWN_STEP_MS,
  LEVEL_INTRO_DONE,
  advanceLevelIntro,
  beginLevelIntro,
  createLevelIntroState,
} from '@/app/campaign/level-intro';

describe('level intro countdown', () => {
  it('stays on the intro card until START is pressed', () => {
    const state = createLevelIntroState();

    expect(state).toMatchObject({ stage: 'card', value: 3, elapsedMs: 0 });
    expect(advanceLevelIntro(state, 5_000)).toBe(state);
  });

  it('accumulates frame deltas instead of scheduling timers', () => {
    let state = beginLevelIntro(createLevelIntroState());

    state = advanceLevelIntro(state, 100);
    state = advanceLevelIntro(state, 100);
    expect(state).toMatchObject({ stage: 'countdown', value: 3, elapsedMs: 200 });

    state = advanceLevelIntro(state, LEVEL_INTRO_COUNTDOWN_STEP_MS - 200);
    expect(state).toMatchObject({ stage: 'countdown', value: 2, elapsedMs: 0 });
  });

  it('reaches done after 3 x 400ms and never ticks the engine earlier', () => {
    let state = beginLevelIntro(createLevelIntroState());

    state = advanceLevelIntro(state, LEVEL_INTRO_COUNTDOWN_STEP_MS);
    expect(state.value).toBe(2);
    state = advanceLevelIntro(state, LEVEL_INTRO_COUNTDOWN_STEP_MS);
    expect(state.value).toBe(1);
    state = advanceLevelIntro(state, LEVEL_INTRO_COUNTDOWN_STEP_MS);

    expect(state).toBe(LEVEL_INTRO_DONE);
    expect(advanceLevelIntro(state, 1_000)).toBe(state);
  });

  it('consumes large deltas in one step without going negative', () => {
    const state = advanceLevelIntro(beginLevelIntro(createLevelIntroState()), 5_000);

    expect(state).toBe(LEVEL_INTRO_DONE);
  });

  it('ignores invalid deltas', () => {
    const state = beginLevelIntro(createLevelIntroState());

    expect(advanceLevelIntro(state, 0)).toBe(state);
    expect(advanceLevelIntro(state, -100)).toBe(state);
    expect(advanceLevelIntro(state, Number.NaN)).toBe(state);
  });
});
