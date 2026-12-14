/**
 * Pure settlement projection for the result screen.
 *
 * The engine keeps one running score (`base + combo - damage`). The result
 * screen additionally grants campaign-only time/heart/flawless rewards from
 * docs/03 §4.2. This module is the single place that turns those measurements
 * into the four display rows, so the screen and tests agree on the invariant:
 *
 *   base + combo + time + extra === total
 */
import { FLAWLESS_BONUS, FLAWLESS_MAX_DAMAGE, PAR_TIME_BONUS_PER_SEC } from '@/game/core/config';
import type { FailReason } from '@/game/core/types';
import type { LevelDef, ObjectiveType } from '@/game/levels/schema';
import { settlementBonus, survivalScore } from '@/game/systems/scoring';
import type { StarCount } from '@/game/systems/star-rating';
import type { FinishedRunStats } from '@/app/game/types';

export interface ScoreBreakdownInput {
  readonly baseScore: number;
  readonly comboScore: number;
  readonly damagePenalty: number;
  readonly completed: boolean;
  readonly hearts: number;
  readonly damageTaken: number;
  readonly elapsedSec: number;
  readonly parTimeSec?: number;
  readonly objectiveType?: ObjectiveType;
}

export interface ScoreBreakdown {
  readonly base: number;
  readonly combo: number;
  readonly time: number;
  readonly extra: number;
  readonly total: number;
}

export type CampaignRunOutcome = 'complete' | 'failed';

export interface CampaignRunResult {
  readonly levelId: string;
  readonly outcome: CampaignRunOutcome;
  readonly stars: StarCount;
  readonly breakdown: ScoreBreakdown;
  readonly elapsedSec: number;
  readonly failReason: FailReason | null;
  readonly isNewBest: boolean;
}

export interface FailReasonCopy {
  readonly title: string;
  readonly detail: string;
}

/** Every typed failure reason has dedicated copy; no generic fallback is used. */
export const FAIL_REASON_COPY: Readonly<Record<FailReason, FailReasonCopy>> = {
  hearts: {
    title: '生命耗尽',
    detail: '三次连接都已断开。下一次保持距离，别让边界或自己咬断链路。',
  },
  timeout: {
    title: '时间耗尽',
    detail: '倒计时归零时目标仍未完成。规划一条更短的收集路线再试。',
  },
  race: {
    title: '对手先达标',
    detail: '竞争者抢先完成了目标。切断它的食物路线，把节奏抢回来。',
  },
  boss: {
    title: 'Boss 超时',
    detail: '核心未能及时击破，链路被强行切断。',
  },
  'board-full': {
    title: '棋盘占满',
    detail: '棋盘已没有可用空格，食物无法继续生成。',
  },
};

function wholeNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function clampStars(value: number): StarCount {
  const stars = Math.min(3, wholeNonNegative(value));
  return stars as StarCount;
}

/**
 * Settlement rows from a finished run. Damage is folded into `extra` as a
 * negative amount so the visible rows always reconcile with the running score.
 */
export function buildScoreBreakdown(input: ScoreBreakdownInput): ScoreBreakdown {
  const base = wholeNonNegative(input.baseScore);
  const combo = wholeNonNegative(input.comboScore);
  const damage = wholeNonNegative(input.damagePenalty);
  const completed = input.completed;

  let time = 0;

  if (completed) {
    if (input.objectiveType === 'survive') {
      time += survivalScore(input.elapsedSec);
    }

    if (input.parTimeSec !== undefined) {
      time += Math.max(0, Math.floor(input.parTimeSec - input.elapsedSec)) * PAR_TIME_BONUS_PER_SEC;
    }
  }

  const completionBonus = completed
    ? settlementBonus(input.hearts) +
      (wholeNonNegative(input.damageTaken) <= FLAWLESS_MAX_DAMAGE ? FLAWLESS_BONUS : 0)
    : 0;
  const extra = completionBonus - damage;

  return {
    base,
    combo,
    time,
    extra,
    total: base + combo + time + extra,
  };
}

export function buildCampaignRunResult(
  level: Pick<LevelDef, 'id' | 'objectives' | 'parTimeSec'>,
  stats: FinishedRunStats,
  previousBest: number,
): CampaignRunResult {
  const completed = stats.phase === 'complete';
  const stars = completed ? clampStars(stats.stars) : 0;
  const breakdown = buildScoreBreakdown({
    baseScore: stats.baseScore,
    comboScore: stats.comboScore,
    damagePenalty: stats.damagePenalty,
    completed,
    hearts: stats.hearts,
    damageTaken: stats.damageTaken,
    elapsedSec: stats.elapsedSec,
    parTimeSec: level.parTimeSec,
    objectiveType: level.objectives[0]?.type,
  });

  return {
    levelId: level.id,
    outcome: completed ? 'complete' : 'failed',
    stars,
    breakdown,
    elapsedSec: stats.elapsedSec,
    failReason: completed ? null : stats.failReason,
    isNewBest: completed && breakdown.total > Math.max(0, Math.floor(previousBest)),
  };
}

export function failureCopy(reason: FailReason | null): FailReasonCopy | null {
  return reason ? FAIL_REASON_COPY[reason] : null;
}
