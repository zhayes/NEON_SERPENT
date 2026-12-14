import { describe, expect, it } from 'vitest';
import {
  FAIL_REASON_COPY,
  buildCampaignRunResult,
  buildScoreBreakdown,
  failureCopy,
  type ScoreBreakdownInput,
} from '@/app/campaign/result-summary';
import type { FinishedRunStats } from '@/app/game/types';
import { FLAWLESS_BONUS, PAR_TIME_BONUS_PER_SEC } from '@/game/core/config';
import type { FailReason } from '@/game/core/types';
import { levelDefSchema, type LevelDef } from '@/game/levels/schema';

const LEVEL: LevelDef = levelDefSchema.parse({
  id: '1-1',
  chapter: 1,
  index: 1,
  name: '初次连接',
  ascii: ['#########', '#.......#', '#...P...#', '#.......#', '#########'],
  objectives: [{ type: 'collect', target: 5 }],
  parTimeSec: 40,
  speed: { base: 5 },
});

function runStats(overrides: Partial<FinishedRunStats> = {}): FinishedRunStats {
  return {
    score: 775,
    foodsEaten: 5,
    maxCombo: 4,
    elapsedSec: 30,
    speedTps: 5,
    phase: 'complete',
    stars: 3,
    failReason: null,
    hearts: 3,
    damageTaken: 0,
    baseScore: 600,
    comboScore: 200,
    damagePenalty: 25,
    ...overrides,
  };
}

const COMPLETE_INPUT: ScoreBreakdownInput = {
  baseScore: 600,
  comboScore: 200,
  damagePenalty: 25,
  completed: true,
  hearts: 3,
  damageTaken: 1,
  elapsedSec: 30,
  parTimeSec: 40,
  objectiveType: 'collect',
};

describe('score breakdown', () => {
  it('keeps the four display rows equal to the total', () => {
    const breakdown = buildScoreBreakdown(COMPLETE_INPUT);

    expect(breakdown).toEqual({
      base: 600,
      combo: 200,
      time: 50,
      extra: 725,
      total: 1575,
    });
    expect(breakdown.base + breakdown.combo + breakdown.time + breakdown.extra).toBe(
      breakdown.total,
    );
  });

  it('reconciles the running score with base + combo - damage penalty', () => {
    const breakdown = buildScoreBreakdown(COMPLETE_INPUT);

    // Engine score = gross food points - points removed by damage.
    expect(breakdown.base + breakdown.combo - 25).toBe(775);
    expect(breakdown.total).toBe(775 + breakdown.time + 750);
  });

  it('folds damage into extra instead of hiding it from the rows', () => {
    const breakdown = buildScoreBreakdown({
      ...COMPLETE_INPUT,
      damagePenalty: 50,
      damageTaken: 2,
      hearts: 1,
    });

    expect(breakdown.extra).toBe(250 - 50);
    expect(breakdown.base + breakdown.combo + breakdown.time + breakdown.extra).toBe(
      breakdown.total,
    );
  });

  it('does not grant completion rewards on a failed run', () => {
    const breakdown = buildScoreBreakdown({
      ...COMPLETE_INPUT,
      completed: false,
      damagePenalty: 25,
    });

    expect(breakdown.time).toBe(0);
    expect(breakdown.extra).toBe(-25);
    expect(breakdown.total).toBe(775);
  });

  it('uses the doc par bonus and flawless bonus constants', () => {
    const breakdown = buildScoreBreakdown({ ...COMPLETE_INPUT, damageTaken: 0 });

    expect(breakdown.time).toBe((40 - 30) * PAR_TIME_BONUS_PER_SEC);
    expect(breakdown.extra).toBe(3 * 250 + FLAWLESS_BONUS - 25);
  });

  it('adds survival points for survive objectives on top of the par bonus', () => {
    const breakdown = buildScoreBreakdown({
      ...COMPLETE_INPUT,
      elapsedSec: 60,
      parTimeSec: undefined,
      objectiveType: 'survive',
    });

    expect(breakdown.time).toBe(120);
  });

  it('clamps malformed numbers to zero instead of leaking NaN into the UI', () => {
    const breakdown = buildScoreBreakdown({
      baseScore: -10,
      comboScore: Number.NaN,
      damagePenalty: -5,
      completed: true,
      hearts: 3,
      damageTaken: 0,
      elapsedSec: 30,
      parTimeSec: 40,
    });

    expect(breakdown.base).toBe(0);
    expect(breakdown.combo).toBe(0);
    expect(breakdown.total).toBe(
      breakdown.base + breakdown.combo + breakdown.time + breakdown.extra,
    );
    expect(Number.isFinite(breakdown.total)).toBe(true);
  });
});

describe('campaign run result', () => {
  it('keeps 1-3 stars and marks a new best only when the total improves', () => {
    const first = buildCampaignRunResult(LEVEL, runStats(), 0);
    const repeat = buildCampaignRunResult(LEVEL, runStats(), first.breakdown.total);

    expect(first).toMatchObject({ outcome: 'complete', stars: 3, isNewBest: true });
    expect(repeat.isNewBest).toBe(false);
  });

  it('forces zero stars and preserves the typed failure reason on failure', () => {
    const result = buildCampaignRunResult(
      LEVEL,
      runStats({ phase: 'failed', stars: 0, failReason: 'timeout', score: 0 }),
      500,
    );

    expect(result.outcome).toBe('failed');
    expect(result.stars).toBe(0);
    expect(result.failReason).toBe('timeout');
    expect(result.isNewBest).toBe(false);
  });

  it('records totals from base + combo + time + extra for the same level', () => {
    const result = buildCampaignRunResult(LEVEL, runStats(), 0);
    const { base, combo, time, extra, total } = result.breakdown;

    expect(base + combo + time + extra).toBe(total);
    expect(result.elapsedSec).toBe(30);
  });
});

describe('failure copy', () => {
  const REASONS: readonly FailReason[] = ['hearts', 'timeout', 'race', 'boss', 'board-full'];

  it('provides non-empty, distinct copy for every failure reason', () => {
    const titles = REASONS.map((reason) => FAIL_REASON_COPY[reason].title);

    expect(new Set(titles).size).toBe(REASONS.length);

    for (const reason of REASONS) {
      expect(failureCopy(reason)?.title.length).toBeGreaterThan(0);
      expect(failureCopy(reason)?.detail.length).toBeGreaterThan(0);
    }
  });

  it('returns null only when there is no failure reason', () => {
    expect(failureCopy(null)).toBeNull();
  });
});
