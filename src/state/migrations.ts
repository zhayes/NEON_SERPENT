/**
 * Version-by-version save migrations (docs/09 §8.2). No step may be skipped:
 * the runner walks `version` upward one integer at a time and throws when the
 * next step is missing or jumps too far. This makes a missing migration a
 * loud development error instead of silently discarding progress.
 */
import {
  SAVE_VERSION,
  createDefaultDailyState,
  createDefaultLeaderboards,
  createDefaultLevelProgress,
  createDefaultSettings,
  createDefaultStats,
  saveV1Schema,
  type LevelProgress,
  type SaveV1,
  type StarCount,
} from './save-schema';

export type Migration = (old: unknown) => unknown;

export class SaveMigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaveMigrationError';
  }
}

export class MissingMigrationError extends SaveMigrationError {
  readonly fromVersion: number;
  readonly toVersion: number;

  constructor(fromVersion: number, toVersion = fromVersion + 1) {
    super(`Missing save migration from v${fromVersion} to v${toVersion}`);
    this.name = 'MissingMigrationError';
    this.fromVersion = fromVersion;
    this.toVersion = toVersion;
  }
}

export class FutureSaveVersionError extends SaveMigrationError {
  readonly version: number;

  constructor(version: number) {
    super(`Save version ${version} is newer than supported version ${SAVE_VERSION}`);
    this.name = 'FutureSaveVersionError';
    this.version = version;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readSaveVersion(raw: unknown): number {
  if (!isRecord(raw) || typeof raw.version !== 'number' || !Number.isInteger(raw.version)) {
    throw new SaveMigrationError('Save is missing an integer version');
  }

  if (raw.version < 0) {
    throw new SaveMigrationError(`Invalid negative save version: ${raw.version}`);
  }

  return raw.version;
}

function clampStars(value: unknown): StarCount {
  return (typeof value === 'number' && Number.isFinite(value)
    ? Math.min(3, Math.max(0, Math.trunc(value)))
    : 0) as StarCount;
}

function normaliseLevelProgress(value: unknown): LevelProgress {
  const fallback = createDefaultLevelProgress();

  if (typeof value === 'number') {
    return { ...fallback, bestScore: Math.max(0, Math.trunc(value)) };
  }

  if (!isRecord(value)) {
    return fallback;
  }

  const bestScore = typeof value.bestScore === 'number' ? Math.max(0, Math.trunc(value.bestScore)) : 0;
  const stars = clampStars(value.stars);
  const bestTimeSec =
    typeof value.bestTimeSec === 'number' && Number.isFinite(value.bestTimeSec)
      ? Math.max(0, value.bestTimeSec)
      : null;

  return {
    ...fallback,
    stars,
    completed: value.completed === true || stars > 0,
    bestScore,
    bestTimeSec,
    flawless: value.flawless === true,
    attempts: typeof value.attempts === 'number' ? Math.max(0, Math.trunc(value.attempts)) : 0,
    lastPlayedAt: typeof value.lastPlayedAt === 'string' ? value.lastPlayedAt : null,
  };
}

/**
 * v0 → v1: fold the pre-save progress shape into v1. The skeleton accepts both
 * `levels` and the older `progress` key, and numeric progress entries, so an
 * early local build can be upgraded without losing best scores.
 */
export function migrateV0ToV1(old: unknown): SaveV1 {
  if (!isRecord(old)) {
    throw new SaveMigrationError('v0 save must be an object');
  }

  const progress = isRecord(old.levels) ? old.levels : isRecord(old.progress) ? old.progress : {};
  const levels = Object.fromEntries(
    Object.entries(progress).map(([levelId, value]) => [levelId, normaliseLevelProgress(value)]),
  );
  const now = new Date().toISOString();

  return saveV1Schema.parse({
    version: SAVE_VERSION,
    createdAt: typeof old.createdAt === 'string' ? old.createdAt : now,
    updatedAt: typeof old.updatedAt === 'string' ? old.updatedAt : now,
    settings: { ...createDefaultSettings(), ...(isRecord(old.settings) ? old.settings : {}) },
    levels,
    activeSkin: old.activeSkin,
    achievements: Array.isArray(old.achievements) ? old.achievements : [],
    stats: { ...createDefaultStats(), ...(isRecord(old.stats) ? old.stats : {}) },
    daily: { ...createDefaultDailyState(), ...(isRecord(old.daily) ? old.daily : {}) },
    leaderboards: {
      ...createDefaultLeaderboards(),
      ...(isRecord(old.leaderboards) ? old.leaderboards : {}),
    },
  });
}

/** Source-version keyed steps. `0` upgrades v0 → v1; future steps append here. */
export const migrations: Readonly<Record<number, Migration>> = {
  0: migrateV0ToV1,
};

export interface MigrateSaveOptions {
  readonly targetVersion?: number;
  readonly migrations?: Readonly<Record<number, Migration>>;
}

/**
 * Walk every intermediate version. A migration that tries to jump over a
 * version is treated as a missing step rather than accepted.
 */
export function migrateSave(raw: unknown, options: MigrateSaveOptions = {}): SaveV1 {
  const targetVersion = options.targetVersion ?? SAVE_VERSION;
  const steps = options.migrations ?? migrations;
  let current = raw;
  let version = readSaveVersion(current);

  if (version > targetVersion) {
    throw new FutureSaveVersionError(version);
  }

  while (version < targetVersion) {
    const step = steps[version];

    if (!step) {
      throw new MissingMigrationError(version);
    }

    const next = step(current);
    const nextVersion = readSaveVersion(next);

    if (nextVersion !== version + 1) {
      throw new MissingMigrationError(version, nextVersion);
    }

    current = next;
    version = nextVersion;
  }

  return saveV1Schema.parse(current);
}

export const migrate = migrateSave;
export const runMigrations = migrateSave;