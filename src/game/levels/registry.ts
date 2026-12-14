/**
 * In-memory level registry. Registration happens at module load time in the
 * real app, so duplicate ids fail fast instead of silently shadowing a level.
 */
import type { LevelDef } from './schema';

export class DuplicateLevelIdError extends Error {
  readonly levelId: string;

  constructor(levelId: string) {
    super(`Duplicate level id "${levelId}": every registered level id must be unique`);
    this.name = 'DuplicateLevelIdError';
    this.levelId = levelId;
  }
}

export class UnknownLevelIdError extends Error {
  readonly levelId: string;

  constructor(levelId: string) {
    super(`Unknown level id "${levelId}"`);
    this.name = 'UnknownLevelIdError';
    this.levelId = levelId;
  }
}

function compareLevels(a: LevelDef, b: LevelDef): number {
  return a.chapter - b.chapter || a.index - b.index || a.id.localeCompare(b.id);
}

export class LevelRegistry {
  readonly #levels = new Map<string, LevelDef>();

  constructor(levels: readonly LevelDef[] = []) {
    this.registerAll(levels);
  }

  get size(): number {
    return this.#levels.size;
  }

  has(id: string): boolean {
    return this.#levels.has(id);
  }

  register(level: LevelDef): LevelDef {
    if (this.#levels.has(level.id)) {
      throw new DuplicateLevelIdError(level.id);
    }

    this.#levels.set(level.id, level);
    return level;
  }

  /** Validates the whole batch before mutating the registry (all-or-nothing). */
  registerAll(levels: readonly LevelDef[]): void {
    const batchIds = new Set<string>();

    for (const level of levels) {
      if (this.#levels.has(level.id) || batchIds.has(level.id)) {
        throw new DuplicateLevelIdError(level.id);
      }

      batchIds.add(level.id);
    }

    for (const level of levels) {
      this.#levels.set(level.id, level);
    }
  }

  getLevel(id: string): LevelDef | undefined {
    return this.#levels.get(id);
  }

  requireLevel(id: string): LevelDef {
    const level = this.getLevel(id);

    if (!level) {
      throw new UnknownLevelIdError(id);
    }

    return level;
  }

  listLevels(): LevelDef[] {
    return [...this.#levels.values()].sort(compareLevels);
  }

  listChapter(chapter: number): LevelDef[] {
    return this.listLevels().filter((level) => level.chapter === chapter);
  }
}

/** Build an isolated registry, mainly for tests and per-mode level pools. */
export function createLevelRegistry(levels: readonly LevelDef[] = []): LevelRegistry {
  return new LevelRegistry(levels);
}

export const createRegistry = createLevelRegistry;

/** Shared registry used by the app; definitions are added during module load. */
export const levelRegistry = new LevelRegistry();

export function registerLevel(level: LevelDef): LevelDef {
  return levelRegistry.register(level);
}

export function registerLevels(levels: readonly LevelDef[]): void {
  levelRegistry.registerAll(levels);
}

export function getLevel(id: string): LevelDef | undefined {
  return levelRegistry.getLevel(id);
}

export function requireLevel(id: string): LevelDef {
  return levelRegistry.requireLevel(id);
}

export function listChapter(chapter: number): LevelDef[] {
  return levelRegistry.listChapter(chapter);
}

export function listLevels(): LevelDef[] {
  return levelRegistry.listLevels();
}
