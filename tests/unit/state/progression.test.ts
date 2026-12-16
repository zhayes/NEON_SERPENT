import { describe, expect, it } from 'vitest';
import {
  applyLevelResult,
  isChapterUnlocked,
  isLevelUnlocked,
  mergeLevelProgress,
  type LevelResult,
  type ProgressionLevel,
} from '@/state/progression';
import { createDefaultLevelProgress, type LevelProgress } from '@/state/save-schema';

const NOW = '2026-12-16T08:00:00.000Z';
const LATER = '2026-12-16T09:30:00.000Z';

function levelsFor(chapter: number, count = 6): ProgressionLevel[] {
  return Array.from({ length: count }, (_, offset) => ({
    id: `${chapter}-${offset + 1}`,
    chapter,
    index: offset + 1,
  }));
}

const CHAPTER_1 = levelsFor(1);
const CHAPTER_2 = levelsFor(2);
const ALL_LEVELS = [...CHAPTER_1, ...CHAPTER_2];

function cleared(levels: readonly ProgressionLevel[]): Record<string, { stars: 1 }> {
  return Object.fromEntries(levels.map((level) => [level.id, { stars: 1 as const }]));
}

function result(patch: Partial<LevelResult> = {}): LevelResult {
  return { stars: 1, bestScore: 100, ...patch };
}

describe('unlock rules', () => {
  it('starts with only 1-1 and chapter 1 open', () => {
    expect(isChapterUnlocked(1, {}, ALL_LEVELS)).toBe(true);
    expect(isChapterUnlocked(2, {}, ALL_LEVELS)).toBe(false);
    expect(isLevelUnlocked(CHAPTER_1[0]!, {}, ALL_LEVELS)).toBe(true);
    expect(isLevelUnlocked(CHAPTER_1[1]!, {}, ALL_LEVELS)).toBe(false);
    expect(isLevelUnlocked(CHAPTER_2[0]!, {}, ALL_LEVELS)).toBe(false);
  });

  it('unlocks the next level only after the previous one earns a star', () => {
    const progress = { '1-1': { stars: 1 as const } };

    expect(isLevelUnlocked(CHAPTER_1[1]!, progress, ALL_LEVELS)).toBe(true);
    expect(isLevelUnlocked(CHAPTER_1[2]!, progress, ALL_LEVELS)).toBe(false);
    expect(isLevelUnlocked(CHAPTER_1[0]!, progress, ALL_LEVELS)).toBe(true);
  });

  it('does not unlock anything on a zero-star failure', () => {
    const failed = applyLevelResult({}, '1-1', result({ stars: 0, bestScore: 0 }), NOW);

    expect(failed['1-1']).toMatchObject({ stars: 0, completed: false });
    expect(isLevelUnlocked(CHAPTER_1[1]!, failed, ALL_LEVELS)).toBe(false);
    expect(isChapterUnlocked(2, failed, ALL_LEVELS)).toBe(false);
  });

  it('opens the next chapter only after all six previous levels clear', () => {
    const fiveCleared = cleared(CHAPTER_1.slice(0, 5));

    expect(isChapterUnlocked(2, fiveCleared, ALL_LEVELS)).toBe(false);
    expect(isLevelUnlocked(CHAPTER_2[0]!, fiveCleared, ALL_LEVELS)).toBe(false);

    const allCleared = cleared(CHAPTER_1);

    expect(isChapterUnlocked(2, allCleared, ALL_LEVELS)).toBe(true);
    expect(isLevelUnlocked(CHAPTER_2[0]!, allCleared, ALL_LEVELS)).toBe(true);
    expect(isLevelUnlocked(CHAPTER_2[1]!, allCleared, ALL_LEVELS)).toBe(false);
  });

  it('keeps chapters without registered definitions locked and unstartable', () => {
    const clearedChapter1 = cleared(CHAPTER_1);

    expect(isChapterUnlocked(3, clearedChapter1, ALL_LEVELS)).toBe(false);
    expect(isChapterUnlocked(3, clearedChapter1, CHAPTER_1)).toBe(false);
    expect(isLevelUnlocked({ id: '2-1', chapter: 2, index: 1 }, clearedChapter1, CHAPTER_1)).toBe(
      false,
    );
    expect(isLevelUnlocked({ id: '9-9', chapter: 9, index: 1 }, clearedChapter1, ALL_LEVELS)).toBe(
      false,
    );
  });

  it('rejects invalid chapter numbers instead of treating them as unlocked', () => {
    expect(isChapterUnlocked(0, {}, ALL_LEVELS)).toBe(false);
    expect(isChapterUnlocked(-1, {}, ALL_LEVELS)).toBe(false);
    expect(isChapterUnlocked(1.5, {}, ALL_LEVELS)).toBe(false);
  });
});

describe('level progress merging', () => {
  it('records a first clear and never regresses on a worse replay', () => {
    const first = mergeLevelProgress(
      undefined,
      result({ stars: 3, bestScore: 1800, bestTimeSec: 30, flawless: true }),
      NOW,
    );

    expect(first).toEqual({
      stars: 3,
      completed: true,
      bestScore: 1800,
      bestTimeSec: 30,
      flawless: true,
      attempts: 1,
      lastPlayedAt: NOW,
    });

    const worse = mergeLevelProgress(
      first,
      result({ stars: 1, bestScore: 400, bestTimeSec: 55, flawless: false }),
      LATER,
    );

    expect(worse).toMatchObject({
      stars: 3,
      completed: true,
      bestScore: 1800,
      bestTimeSec: 30,
      flawless: true,
      attempts: 2,
      lastPlayedAt: LATER,
    });

    const failed = mergeLevelProgress(worse, result({ stars: 0, bestScore: 0 }), LATER);

    expect(failed).toMatchObject({
      stars: 3,
      completed: true,
      bestScore: 1800,
      bestTimeSec: 30,
      flawless: true,
      attempts: 3,
    });
  });

  it('upgrades stars and keeps the best time without mutating the previous entry', () => {
    const previous: LevelProgress = {
      ...createDefaultLevelProgress(),
      stars: 1,
      completed: true,
      bestScore: 600,
      bestTimeSec: 42,
      attempts: 4,
      lastPlayedAt: NOW,
    };
    const merged = mergeLevelProgress(
      previous,
      result({ stars: 2, bestScore: 900, bestTimeSec: 38 }),
      LATER,
    );

    expect(merged).toMatchObject({
      stars: 2,
      bestScore: 900,
      bestTimeSec: 38,
      attempts: 5,
    });
    expect(previous).toMatchObject({ stars: 1, bestScore: 600, bestTimeSec: 42, attempts: 4 });
  });

  it('applies one result immutably and unlocks the following level', () => {
    const before = { '1-1': { ...createDefaultLevelProgress(), stars: 0 as const } };
    const after = applyLevelResult(before, '1-1', result({ stars: 1, bestScore: 500 }), NOW);

    expect(after).not.toBe(before);
    expect(before['1-1']?.stars).toBe(0);
    expect(after['1-1']).toMatchObject({ stars: 1, completed: true, bestScore: 500 });
    expect(isLevelUnlocked(CHAPTER_1[1]!, after, ALL_LEVELS)).toBe(true);
  });
});
