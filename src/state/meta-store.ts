/**
 * Framework-free meta store for save v1. React subscribes through
 * `useSyncExternalStore`; the store itself only knows schemas and a storage
 * boundary, never components or the running game engine.
 */
import {
  SAVE_VERSION,
  createDefaultSave,
  createDefaultLevelProgress,
  type LevelProgress,
  type SaveV1,
  type Settings,
  type SkinId,
  type StarCount,
} from './save-schema';
import {
  SavePersistence,
  installFlushListeners,
  type SaveLoadStatus,
  type SavePersistenceOptions,
} from './persistence';

export interface CampaignProgressEntry {
  readonly stars: StarCount;
  readonly bestScore: number;
}

export type CampaignProgress = Readonly<Record<string, CampaignProgressEntry>>;

export interface MetaSnapshot {
  readonly save: SaveV1;
  readonly memoryOnly: boolean;
  readonly loadStatus: SaveLoadStatus;
}

export interface LevelResultInput {
  readonly levelId: string;
  readonly stars: number;
  readonly bestScore: number;
  readonly bestTimeSec?: number | null;
  readonly flawless?: boolean;
  readonly completed?: boolean;
  readonly playedAt?: string;
}

export interface RunStatsInput {
  readonly mode: 'campaign' | 'endless' | 'daily';
  readonly score: number;
  readonly foodsEaten: number;
  readonly goldenFoods?: number;
  readonly maxCombo: number;
  readonly elapsedSec: number;
  readonly deaths?: number;
  readonly longestSnake?: number;
  readonly huntersDestroyed?: number;
  readonly bossesDefeated?: number;
}

export interface MetaStore {
  getState(): MetaSnapshot;
  subscribe(listener: () => void): () => void;
  updateSettings(patch: Partial<Settings>): void;
  recordLevelResult(input: LevelResultInput): void;
  recordRun(input: RunStatsInput): void;
  setActiveSkin(skin: SkinId): void;
  flush(): boolean;
  dispose(): void;
}

export interface MetaStoreOptions extends SavePersistenceOptions {
  /** Browser builds install hidden/beforeunload flush listeners by default. */
  readonly installListeners?: boolean;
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

/** Project save levels into the read-only view model consumed by the UI. */
export function campaignProgressFromSave(save: SaveV1): CampaignProgress {
  return Object.fromEntries(
    Object.entries(save.levels).map(([levelId, progress]) => [
      levelId,
      { stars: progress.stars, bestScore: Math.max(0, Math.trunc(progress.bestScore)) },
    ]),
  );
}

export function createMetaStore(options: MetaStoreOptions = {}): MetaStore {
  const persistence = new SavePersistence(options);
  const loaded = persistence.load();
  let snapshot: MetaSnapshot = {
    save: loaded.save,
    memoryOnly: persistence.isMemoryOnly,
    loadStatus: loaded.status,
  };
  const listeners = new Set<() => void>();
  const removeFlushListeners =
    options.installListeners === false ? () => undefined : installFlushListeners(persistence);
  let disposed = false;

  const emit = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  const commit = (updater: (current: SaveV1, now: Date) => SaveV1): void => {
    if (disposed) {
      return;
    }

    const current = snapshot.save;
    const now = options.now ? options.now() : new Date();
    const next = updater(current, now);
    const save: SaveV1 = {
      ...next,
      version: SAVE_VERSION,
      createdAt: current.createdAt,
      updatedAt: now.toISOString(),
    };

    snapshot = {
      save,
      memoryOnly: persistence.isMemoryOnly,
      loadStatus: snapshot.loadStatus,
    };

    persistence.schedule(save);
    emit();
  };

  const updateSettings = (patch: Partial<Settings>): void => {
    commit((current) => ({
      ...current,
      settings: { ...current.settings, ...patch },
    }));
  };

  const recordLevelResult = (input: LevelResultInput): void => {
    commit((current, now) => {
      const previous = current.levels[input.levelId] ?? createDefaultLevelProgress();
      const stars = Math.max(previous.stars, clampStars(input.stars)) as StarCount;
      const completed = previous.completed || input.completed === true || stars > 0;
      const score = nonNegativeInt(input.bestScore);
      const time =
        input.bestTimeSec !== undefined && input.bestTimeSec !== null
          ? nonNegativeNumber(input.bestTimeSec)
          : null;
      const bestTimeSec =
        time === null
          ? previous.bestTimeSec
          : previous.bestTimeSec === null
            ? time
            : Math.min(previous.bestTimeSec, time);
      const next: LevelProgress = {
        stars,
        completed,
        bestScore: Math.max(previous.bestScore, score),
        bestTimeSec,
        flawless: previous.flawless || (completed && input.flawless === true),
        attempts: previous.attempts + 1,
        lastPlayedAt: input.playedAt ?? now.toISOString(),
      };

      return {
        ...current,
        levels: { ...current.levels, [input.levelId]: next },
      };
    });
  };

  const recordRun = (input: RunStatsInput): void => {
    commit((current) => {
      const stats = current.stats;
      const score = nonNegativeInt(input.score);

      return {
        ...current,
        stats: {
          ...stats,
          totalPlaySec: stats.totalPlaySec + nonNegativeNumber(input.elapsedSec),
          games: stats.games + 1,
          foods: stats.foods + nonNegativeInt(input.foodsEaten),
          goldenFoods: stats.goldenFoods + nonNegativeInt(input.goldenFoods ?? 0),
          deaths: stats.deaths + nonNegativeInt(input.deaths ?? 0),
          bestCombo: Math.max(stats.bestCombo, nonNegativeInt(input.maxCombo)),
          longestSnake: Math.max(stats.longestSnake, nonNegativeInt(input.longestSnake ?? 0)),
          huntersDestroyed:
            stats.huntersDestroyed + nonNegativeInt(input.huntersDestroyed ?? 0),
          bossesDefeated: stats.bossesDefeated + nonNegativeInt(input.bossesDefeated ?? 0),
          endlessBest:
            input.mode === 'endless' ? Math.max(stats.endlessBest, score) : stats.endlessBest,
          dailyBest: input.mode === 'daily' ? Math.max(stats.dailyBest, score) : stats.dailyBest,
        },
      };
    });
  };

  const setActiveSkin = (skin: SkinId): void => {
    commit((current) => ({ ...current, activeSkin: skin }));
  };

  return {
    getState: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    updateSettings,
    recordLevelResult,
    recordRun,
    setActiveSkin,
    flush: () => persistence.flush(),
    dispose: () => {
      disposed = true;
      removeFlushListeners();
      persistence.cancel();
      listeners.clear();
    },
  };
}

let defaultStore: MetaStore | null = null;

/** App-facing singleton; lazy so imports stay safe in Node tests. */
export function getMetaStore(): MetaStore {
  defaultStore ??= createMetaStore();
  return defaultStore;
}

/** Test helper: replace or clear the app singleton without leaking listeners. */
export function setMetaStore(store: MetaStore | null): void {
  defaultStore?.dispose();
  defaultStore = store;
}

export function resetMetaStore(): void {
  setMetaStore(null);
}

export const metaStore = {
  get: getMetaStore,
  set: setMetaStore,
  reset: resetMetaStore,
};

export { createDefaultSave };