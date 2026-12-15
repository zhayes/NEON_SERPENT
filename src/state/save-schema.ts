/**
 * Save v1 schema (docs/09 §7). This module is intentionally free of browser
 * APIs: the same schema validates localStorage reads, test fixtures and future
 * migration output in Node.
 */
import { z } from 'zod';

export const SAVE_VERSION = 1 as const;

/** Canonical storage keys. Keep these in sync with docs/09 §7. */
export const SAVE_STORAGE_KEY = 'neon-snake.save.v1';
export const SAVE_CORRUPT_KEY = 'neon-snake.save.corrupt';
export const SAVE_FUTURE_KEY = 'neon-snake.save.future';

/** Debounced write interval required by docs/09 §8.3. */
export const SAVE_DEBOUNCE_MS = 500;

export const SKIN_IDS = ['neon', 'ember', 'glacier', 'toxic', 'void', 'gold', 'holo'] as const;
export const COLOR_BLIND_MODES = ['off', 'deuteranopia', 'protanopia'] as const;
export const CONTROL_SCHEMES = ['swipe', 'dpad', 'both'] as const;
export const LANGUAGES = ['zh-CN', 'en-US'] as const;

export type SkinId = (typeof SKIN_IDS)[number];
export type ColorBlindMode = (typeof COLOR_BLIND_MODES)[number];
export type ControlScheme = (typeof CONTROL_SCHEMES)[number];
export type Language = (typeof LANGUAGES)[number];
export type StarCount = 0 | 1 | 2 | 3;

/** Defaults mirror docs/09 §7; factories avoid sharing mutable nested objects. */
export function createDefaultSettings(): Settings {
  return {
    masterVolume: 0.8,
    musicVolume: 0.6,
    sfxVolume: 0.8,
    muted: false,
    reducedMotion: false,
    screenShake: true,
    colorBlind: 'off',
    scanlines: false,
    controlScheme: 'both',
    swipeSensitivity: 1,
    language: 'zh-CN',
  };
}

export function createDefaultLevelProgress(): LevelProgress {
  return {
    stars: 0,
    completed: false,
    bestScore: 0,
    bestTimeSec: null,
    flawless: false,
    attempts: 0,
    lastPlayedAt: null,
  };
}

export function createDefaultStats(): Stats {
  return {
    totalPlaySec: 0,
    games: 0,
    foods: 0,
    goldenFoods: 0,
    deaths: 0,
    bestCombo: 0,
    longestSnake: 0,
    huntersDestroyed: 0,
    bossesDefeated: 0,
    endlessBest: 0,
    dailyBest: 0,
  };
}

export function createDefaultDailyState(): DailyState {
  return {
    lastAttemptDate: null,
    attemptsToday: 0,
    streak: 0,
    lastStreakDate: null,
    results: {},
  };
}

export function createDefaultLeaderboards(): Leaderboards {
  return {
    endless: [],
    daily: {},
  };
}

export function createDefaultSave(now: Date = new Date()): SaveV1 {
  const timestamp = now.toISOString();

  return {
    version: SAVE_VERSION,
    createdAt: timestamp,
    updatedAt: timestamp,
    settings: createDefaultSettings(),
    levels: {},
    activeSkin: 'neon',
    achievements: [],
    stats: createDefaultStats(),
    daily: createDefaultDailyState(),
    leaderboards: createDefaultLeaderboards(),
  };
}

function isIsoDate(value: string): boolean {
  return !Number.isNaN(Date.parse(value));
}

const isoDateSchema = z.string().refine(isIsoDate, 'Expected an ISO date string');

const nonNegativeIntSchema = z.number().int().min(0).catch(0).default(0);
const nonNegativeNumberSchema = z.number().min(0).catch(0).default(0);
const boundedIntSchema = (max: number) =>
  z.number().int().min(0).max(max).catch(0).default(0);
const unitIntervalSchema = (fallback: number) =>
  z.number().min(0).max(1).catch(fallback).default(fallback);
const booleanSchema = (fallback: boolean) => z.boolean().catch(fallback).default(fallback);

export const settingsSchema = z
  .object({
    masterVolume: unitIntervalSchema(0.8),
    musicVolume: unitIntervalSchema(0.6),
    sfxVolume: unitIntervalSchema(0.8),
    muted: booleanSchema(false),
    reducedMotion: booleanSchema(false),
    screenShake: booleanSchema(true),
    colorBlind: z.enum(COLOR_BLIND_MODES).catch('off').default('off'),
    scanlines: booleanSchema(false),
    controlScheme: z.enum(CONTROL_SCHEMES).catch('both').default('both'),
    swipeSensitivity: z.number().min(0.5).max(2).catch(1).default(1),
    language: z.enum(LANGUAGES).catch('zh-CN').default('zh-CN'),
  })
  .default(createDefaultSettings);

export const levelProgressSchema = z
  .object({
    stars: boundedIntSchema(3) as z.ZodType<StarCount>,
    completed: booleanSchema(false),
    bestScore: nonNegativeIntSchema,
    bestTimeSec: z.number().min(0).nullable().catch(null).default(null),
    flawless: booleanSchema(false),
    attempts: nonNegativeIntSchema,
    lastPlayedAt: isoDateSchema.nullable().catch(null).default(null),
  })
  .default(createDefaultLevelProgress);

export const statsSchema = z
  .object({
    totalPlaySec: nonNegativeNumberSchema,
    games: nonNegativeIntSchema,
    foods: nonNegativeIntSchema,
    goldenFoods: nonNegativeIntSchema,
    deaths: nonNegativeIntSchema,
    bestCombo: nonNegativeIntSchema,
    longestSnake: nonNegativeIntSchema,
    huntersDestroyed: nonNegativeIntSchema,
    bossesDefeated: nonNegativeIntSchema,
    endlessBest: nonNegativeIntSchema,
    dailyBest: nonNegativeIntSchema,
  })
  .default(createDefaultStats);

export const dailyResultSchema = z.object({
  date: z.string().catch('').default(''),
  seed: z.string().catch('').default(''),
  modifiers: z.array(z.string()).catch([]).default([]),
  bestScore: nonNegativeIntSchema,
  runs: nonNegativeIntSchema,
  completed: booleanSchema(false),
});

export const dailyStateSchema = z
  .object({
    lastAttemptDate: z.string().nullable().catch(null).default(null),
    attemptsToday: boundedIntSchema(3),
    streak: nonNegativeIntSchema,
    lastStreakDate: z.string().nullable().catch(null).default(null),
    results: z.record(z.string(), dailyResultSchema).catch({}).default({}),
  })
  .default(createDefaultDailyState);

export const scoreEntrySchema = z.object({
  score: nonNegativeIntSchema,
  foods: nonNegativeIntSchema,
  bestCombo: nonNegativeIntSchema,
  durationSec: nonNegativeNumberSchema,
  maxSpeed: nonNegativeNumberSchema,
  dateISO: isoDateSchema.catch('1970-01-01T00:00:00.000Z').default('1970-01-01T00:00:00.000Z'),
});

export const leaderboardsSchema = z
  .object({
    endless: z.array(scoreEntrySchema).catch([]).default([]),
    daily: z.record(z.string(), z.array(scoreEntrySchema)).catch({}).default({}),
  })
  .default(createDefaultLeaderboards);

export const saveV1Schema = z.object({
  version: z.literal(SAVE_VERSION),
  createdAt: isoDateSchema.default(() => new Date().toISOString()),
  updatedAt: isoDateSchema.default(() => new Date().toISOString()),
  settings: settingsSchema,
  levels: z.record(z.string(), levelProgressSchema).default({}),
  activeSkin: z.enum(SKIN_IDS).catch('neon').default('neon'),
  achievements: z.array(z.string()).catch([]).default([]),
  stats: statsSchema,
  daily: dailyStateSchema,
  leaderboards: leaderboardsSchema,
});

export type Settings = {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  reducedMotion: boolean;
  screenShake: boolean;
  colorBlind: ColorBlindMode;
  scanlines: boolean;
  controlScheme: ControlScheme;
  swipeSensitivity: number;
  language: Language;
};

export type LevelProgress = {
  stars: StarCount;
  completed: boolean;
  bestScore: number;
  bestTimeSec: number | null;
  flawless: boolean;
  attempts: number;
  lastPlayedAt: string | null;
};

export type Stats = {
  totalPlaySec: number;
  games: number;
  foods: number;
  goldenFoods: number;
  deaths: number;
  bestCombo: number;
  longestSnake: number;
  huntersDestroyed: number;
  bossesDefeated: number;
  endlessBest: number;
  dailyBest: number;
};

export type DailyResult = z.infer<typeof dailyResultSchema>;
export type DailyState = {
  lastAttemptDate: string | null;
  attemptsToday: number;
  streak: number;
  lastStreakDate: string | null;
  results: Record<string, DailyResult>;
};

export type ScoreEntry = z.infer<typeof scoreEntrySchema>;
export type Leaderboards = {
  endless: ScoreEntry[];
  daily: Record<string, ScoreEntry[]>;
};

export type SaveV1 = {
  version: typeof SAVE_VERSION;
  createdAt: string;
  updatedAt: string;
  settings: Settings;
  levels: Record<string, LevelProgress>;
  activeSkin: SkinId;
  achievements: string[];
  stats: Stats;
  daily: DailyState;
  leaderboards: Leaderboards;
};

/** Aliases keep imports readable while the schema naming stays conventional. */
export const SaveV1Schema = saveV1Schema;
export const SettingsSchema = settingsSchema;
export const LevelProgressSchema = levelProgressSchema;
export const StatsSchema = statsSchema;
export const DailyStateSchema = dailyStateSchema;
export const LeaderboardsSchema = leaderboardsSchema;

export const SAVE_KEY = SAVE_STORAGE_KEY;
export const STORAGE_KEY = SAVE_STORAGE_KEY;
export const CORRUPT_SAVE_KEY = SAVE_CORRUPT_KEY;
export const CORRUPT_KEY = SAVE_CORRUPT_KEY;
export const FUTURE_SAVE_KEY = SAVE_FUTURE_KEY;
export const FUTURE_KEY = SAVE_FUTURE_KEY;