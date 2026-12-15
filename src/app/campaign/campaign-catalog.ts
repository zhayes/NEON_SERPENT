/**
 * Read-only view model for the campaign map. Level definitions stay in the
 * shared registry; this module only adds presentation metadata (chapter titles)
 * and the unlock projection the screen renders.
 *
 * Progress is injected by the caller. With save v1, AppShell projects the
 * persisted level map into this read-only view model; the catalog never reads
 * storage itself.
 */
import { campaignLevels } from '@/game/levels/definitions';
import { levelRegistry } from '@/game/levels/registry';
import type { LevelDef } from '@/game/levels/schema';
import type { StarCount } from '@/game/systems/star-rating';

export const CHAPTER_COUNT = 5;
export const LEVELS_PER_CHAPTER = 6;

export interface ChapterMeta {
  readonly number: number;
  readonly name: string;
  readonly nameEn: string;
}

/** Titles mirror docs/04 §3; level rows themselves are never duplicated here. */
export const CHAPTERS: readonly ChapterMeta[] = [
  { number: 1, name: '霓虹初启', nameEn: 'Neon Genesis' },
  { number: 2, name: '迷宫回响', nameEn: 'Maze Echo' },
  { number: 3, name: '量子回廊', nameEn: 'Quantum Corridor' },
  { number: 4, name: '猎杀协议', nameEn: 'Hunter Protocol' },
  { number: 5, name: '奇点核心', nameEn: 'Singularity Core' },
];

export interface LevelProgressSnapshot {
  readonly stars: StarCount;
  readonly bestScore: number;
}

export type CampaignProgress = Readonly<Record<string, LevelProgressSnapshot>>;

export const EMPTY_CAMPAIGN_PROGRESS: CampaignProgress = Object.freeze({});

export interface CampaignLevelNode {
  readonly id: string;
  readonly chapter: number;
  readonly index: number;
  readonly name: string;
  readonly nameEn: string | null;
  readonly unlocked: boolean;
  readonly stars: StarCount;
  readonly bestScore: number;
  /** False for chapter slots whose LevelDef is not registered yet (M3+). */
  readonly hasDefinition: boolean;
}

function registerCampaignLevels(): void {
  const missing = campaignLevels.filter((level) => !levelRegistry.has(level.id));

  if (missing.length > 0) {
    levelRegistry.registerAll(missing);
  }
}

// The screen reads through the registry, so campaign definitions have to be
// present before the first render. Filtering keeps Vite HMR from re-registering.
registerCampaignLevels();

export function chapterMeta(chapter: number): ChapterMeta {
  const meta = CHAPTERS.find((entry) => entry.number === chapter);

  if (!meta) {
    throw new Error(`Unknown campaign chapter: ${chapter}`);
  }

  return meta;
}

export function levelProgress(progress: CampaignProgress, levelId: string): LevelProgressSnapshot {
  const entry = progress[levelId];

  if (!entry) {
    return { stars: 0, bestScore: 0 };
  }

  return {
    stars: entry.stars,
    bestScore: Math.max(0, Math.floor(entry.bestScore)),
  };
}

/**
 * A chapter opens only after all six levels of the previous chapter earned at
 * least one star (docs/04 §9). Missing definitions count as not completed, so
 * unregistered chapters stay locked.
 */
export function isChapterUnlocked(
  chapter: number,
  progress: CampaignProgress,
  levels: readonly LevelDef[] = levelRegistry.listLevels(),
): boolean {
  if (chapter <= 1) {
    return true;
  }

  const previous = levels.filter((level) => level.chapter === chapter - 1);

  if (previous.length < LEVELS_PER_CHAPTER) {
    return false;
  }

  return previous.every((level) => levelProgress(progress, level.id).stars >= 1);
}

/**
 * 1-1 is always the entry point. Within a chapter, a level needs the previous
 * level cleared; chapter one is the only place this is reachable today.
 */
export function isLevelUnlocked(
  level: LevelDef,
  progress: CampaignProgress,
  levels: readonly LevelDef[] = levelRegistry.listLevels(),
): boolean {
  if (!isChapterUnlocked(level.chapter, progress, levels)) {
    return false;
  }

  if (level.index <= 1) {
    return true;
  }

  const previous = levels.find(
    (candidate) => candidate.chapter === level.chapter && candidate.index === level.index - 1,
  );

  return previous ? levelProgress(progress, previous.id).stars >= 1 : false;
}

/**
 * Build the six visible nodes for a chapter. Chapters without registered
 * definitions still render six locked placeholder slots instead of inventing
 * level names or copying future chapter data into the UI.
 */
export function listCampaignNodes(
  chapter: number,
  progress: CampaignProgress,
  levels: readonly LevelDef[] = levelRegistry.listLevels(),
): CampaignLevelNode[] {
  const chapterLevels = levels
    .filter((level) => level.chapter === chapter)
    .sort((a, b) => a.index - b.index);

  if (chapterLevels.length === 0) {
    return Array.from({ length: LEVELS_PER_CHAPTER }, (_, offset) => ({
      id: `${chapter}-${offset + 1}`,
      chapter,
      index: offset + 1,
      name: '待接入',
      nameEn: null,
      unlocked: false,
      stars: 0,
      bestScore: 0,
      hasDefinition: false,
    }));
  }

  return chapterLevels.map((level) => {
    const snapshot = levelProgress(progress, level.id);

    return {
      id: level.id,
      chapter: level.chapter,
      index: level.index,
      name: level.name,
      nameEn: level.nameEn ?? null,
      unlocked: isLevelUnlocked(level, progress, levels),
      stars: snapshot.stars,
      bestScore: snapshot.bestScore,
      hasDefinition: true,
    };
  });
}

/**
 * Next registered campaign level in chapter/index order. Returns null at the
 * end of the currently shipped content (1-6 in M2), which the result screen
 * renders as a disabled NEXT action.
 */
export function nextCampaignLevel(
  level: Pick<LevelDef, 'id'>,
  levels: readonly LevelDef[] = levelRegistry.listLevels(),
): LevelDef | null {
  const ordered = [...levels].sort(
    (a, b) => a.chapter - b.chapter || a.index - b.index || a.id.localeCompare(b.id),
  );
  const index = ordered.findIndex((candidate) => candidate.id === level.id);

  if (index < 0) {
    return null;
  }

  return ordered[index + 1] ?? null;
}
