/**
 * Pure campaign progression rules (docs/09 §1). Both the campaign map and the
 * result screen derive lock state from these functions, and the meta store uses
 * `applyLevelResult` to fold a finished run into save v1.
 *
 * This module deliberately imports no React, browser APIs or storage: the same
 * rules run in Node tests and in the browser wrapper. Level metadata is passed
 * in by the caller so the state layer does not depend on the game layer.
 */
import { createDefaultLevelProgress, type LevelProgress, type StarCount } from './save-schema';

/** docs/04 §9: a chapter opens only after all six previous-chapter levels clear. */
export const LEVELS_PER_CHAPTER = 6;

/** The minimum level shape unlock rules need; `LevelDef` satisfies it structurally. */
export interface ProgressionLevel {
  readonly id: string;
  readonly chapter: number;
  readonly index: number;
}

/** Display and save projections both expose at least a star count. */
export interface StarsProgress {
  readonly stars: StarCount;
}

export type LevelProgressLookup = Readonly<Record<string, StarsProgress>>;

/** One finished run, before it is merged with previously persisted progress. */
export interface LevelResult {
  readonly stars: number;
  readonly bestScore: number;
  readonly bestTimeSec?: number | null;
  readonly flawless?: boolean;
  readonly completed?: boolean;
  readonly playedAt?: string;
}

function clampStars(value: number): StarCount {
  return (Number.isFinite(value) ? Math.min(3, Math.max(0, Math.trunc(value))) : 0) as StarCount;
}

function nonNegativeInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function nonNegativeNumber(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function starsOf(progress: LevelProgressLookup, level: ProgressionLevel): StarCount {
  return progress[level.id]?.stars ?? 0;
}

/**
 * A chapter is open when it is the first chapter, or when every level of the
 * previous chapter is registered and has at least one star. Missing
 * previous-chapter definitions keep a chapter locked instead of guessing.
 */
export function isChapterUnlocked(
  chapter: number,
  progress: LevelProgressLookup,
  levels: readonly ProgressionLevel[],
  levelsPerChapter: number = LEVELS_PER_CHAPTER,
): boolean {
  if (!Number.isInteger(chapter) || chapter < 1) {
    return false;
  }

  if (chapter === 1) {
    return true;
  }

  const previous = levels.filter((level) => level.chapter === chapter - 1);

  if (previous.length < levelsPerChapter) {
    return false;
  }

  return previous.every((level) => starsOf(progress, level) >= 1);
}

/**
 * The first level of an unlocked chapter is always open; later levels require
 * the previous index in the same chapter to have at least one star. An unknown
 * level (including an unregistered placeholder) is never launchable.
 */
export function isLevelUnlocked(
  level: ProgressionLevel,
  progress: LevelProgressLookup,
  levels: readonly ProgressionLevel[],
): boolean {
  if (!levels.some((candidate) => candidate.id === level.id)) {
    return false;
  }

  if (!isChapterUnlocked(level.chapter, progress, levels)) {
    return false;
  }

  if (level.index <= 1) {
    return true;
  }

  const previous = levels.find(
    (candidate) => candidate.chapter === level.chapter && candidate.index === level.index - 1,
  );

  return previous ? starsOf(progress, previous) >= 1 : false;
}

/**
 * Fold one result into a level's persisted progress. Stars and best score only
 * improve, so replaying at a lower rating or failing with zero stars cannot
 * revoke an unlock. `attempts` still increments for every recorded result.
 */
export function mergeLevelProgress(
  previous: LevelProgress | undefined,
  result: LevelResult,
  playedAt: string,
): LevelProgress {
  const base = previous ?? createDefaultLevelProgress();
  const resultStars = clampStars(result.stars);
  const outcomeCompleted = result.completed === true || resultStars > 0;
  const stars = Math.max(base.stars, resultStars) as StarCount;
  const completed = base.completed || outcomeCompleted;
  const resultTime =
    !outcomeCompleted || result.bestTimeSec === undefined || result.bestTimeSec === null
      ? null
      : nonNegativeNumber(result.bestTimeSec);
  const bestTimeSec =
    resultTime === null
      ? base.bestTimeSec
      : base.bestTimeSec === null
        ? resultTime
        : Math.min(base.bestTimeSec, resultTime);

  return {
    stars,
    completed,
    bestScore: Math.max(base.bestScore, nonNegativeInt(result.bestScore)),
    bestTimeSec,
    flawless: base.flawless || (outcomeCompleted && result.flawless === true),
    attempts: base.attempts + 1,
    lastPlayedAt: result.playedAt ?? playedAt,
  };
}

/** Immutable variant used by the meta store: merge one result into the save map. */
export function applyLevelResult(
  progress: Readonly<Record<string, LevelProgress>>,
  levelId: string,
  result: LevelResult,
  playedAt: string,
): Record<string, LevelProgress> {
  return {
    ...progress,
    [levelId]: mergeLevelProgress(progress[levelId], result, playedAt),
  };
}
