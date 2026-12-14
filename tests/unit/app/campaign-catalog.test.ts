import { describe, expect, it } from 'vitest';
import {
  EMPTY_CAMPAIGN_PROGRESS,
  isChapterUnlocked,
  isLevelUnlocked,
  levelProgress,
  listCampaignNodes,
  nextCampaignLevel,
  type CampaignProgress,
} from '@/app/campaign/campaign-catalog';
import { levelDefSchema, type LevelDef } from '@/game/levels/schema';

const ASCII_ROWS = ['#########', '#.......#', '#...P...#', '#.......#', '#########'];

function makeLevel(chapter: number, index: number): LevelDef {
  return levelDefSchema.parse({
    id: `${chapter}-${index}`,
    chapter,
    index,
    name: `关卡 ${chapter}-${index}`,
    nameEn: `Level ${chapter}-${index}`,
    ascii: ASCII_ROWS,
    objectives: [{ type: 'collect', target: 5 }],
    speed: { base: 5 },
  });
}

function chapterOneLevels(): LevelDef[] {
  return Array.from({ length: 6 }, (_, offset) => makeLevel(1, offset + 1));
}

function completed(levels: readonly LevelDef[]): CampaignProgress {
  return Object.fromEntries(
    levels.map((level) => [level.id, { stars: 1 as const, bestScore: 100 }]),
  );
}

describe('campaign catalog progress projection', () => {
  it('unlocks only 1-1 for an empty save', () => {
    const levels = chapterOneLevels();

    expect(isChapterUnlocked(1, EMPTY_CAMPAIGN_PROGRESS, levels)).toBe(true);
    expect(isChapterUnlocked(2, EMPTY_CAMPAIGN_PROGRESS, levels)).toBe(false);
    expect(isLevelUnlocked(levels[0]!, EMPTY_CAMPAIGN_PROGRESS, levels)).toBe(true);
    expect(isLevelUnlocked(levels[1]!, EMPTY_CAMPAIGN_PROGRESS, levels)).toBe(false);
  });

  it('unlocks the next level after the previous one earns a star', () => {
    const levels = chapterOneLevels();
    const progress: CampaignProgress = {
      '1-1': { stars: 1, bestScore: 120 },
    };

    expect(isLevelUnlocked(levels[1]!, progress, levels)).toBe(true);
    expect(isLevelUnlocked(levels[2]!, progress, levels)).toBe(false);
  });

  it('unlocks chapter 2 only after all six chapter 1 levels have a star', () => {
    const levels = chapterOneLevels();
    const fiveCleared: CampaignProgress = completed(levels.slice(0, 5));

    expect(isChapterUnlocked(2, fiveCleared, levels)).toBe(false);
    expect(isChapterUnlocked(2, completed(levels), levels)).toBe(true);
  });

  it('does not unlock a chapter whose previous chapter has no definitions', () => {
    const levels = chapterOneLevels();

    expect(isChapterUnlocked(3, completed(levels), levels)).toBe(false);
  });

  it('normalises missing and negative progress for display', () => {
    expect(levelProgress(EMPTY_CAMPAIGN_PROGRESS, '1-1')).toEqual({
      stars: 0,
      bestScore: 0,
    });
    expect(levelProgress({ '1-1': { stars: 2, bestScore: -10 } }, '1-1')).toEqual({
      stars: 2,
      bestScore: 0,
    });
  });
});

describe('campaign catalog node list', () => {
  it('reads chapter 1 names from the registry-backed definitions', () => {
    const levels = chapterOneLevels();
    const nodes = listCampaignNodes(1, EMPTY_CAMPAIGN_PROGRESS, levels);

    expect(nodes).toHaveLength(6);
    expect(nodes.map((node) => node.id)).toEqual(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6']);
    expect(nodes[0]).toMatchObject({
      name: '关卡 1-1',
      unlocked: true,
      stars: 0,
      bestScore: 0,
      hasDefinition: true,
    });
    expect(nodes[1]?.unlocked).toBe(false);
  });

  it('renders locked placeholders for chapters without definitions', () => {
    const nodes = listCampaignNodes(2, EMPTY_CAMPAIGN_PROGRESS, chapterOneLevels());

    expect(nodes).toHaveLength(6);
    expect(nodes.every((node) => !node.unlocked && !node.hasDefinition)).toBe(true);
    expect(nodes.map((node) => node.id)).toEqual(['2-1', '2-2', '2-3', '2-4', '2-5', '2-6']);
  });
});

describe('next campaign level', () => {
  it('walks chapter/index order and stops at the end of shipped content', () => {
    const levels = chapterOneLevels();

    expect(nextCampaignLevel(levels[0]!, levels)?.id).toBe('1-2');
    expect(nextCampaignLevel(levels[4]!, levels)?.id).toBe('1-6');
    expect(nextCampaignLevel(levels[5]!, levels)).toBeNull();
  });

  it('returns null for an unknown level instead of guessing a successor', () => {
    const levels = chapterOneLevels();

    expect(nextCampaignLevel({ id: '9-9' }, levels)).toBeNull();
  });

  it('is the same data source used to unlock the next node', () => {
    const levels = chapterOneLevels();
    const next = nextCampaignLevel(levels[0]!, levels);
    const progress: CampaignProgress = {
      '1-1': { stars: 1, bestScore: 500 },
    };

    expect(next).not.toBeNull();
    expect(isLevelUnlocked(next!, progress, levels)).toBe(true);
  });
});
