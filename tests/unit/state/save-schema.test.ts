import { describe, expect, it } from 'vitest';
import {
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
  SaveV1Schema,
  createDefaultSave,
  createDefaultSettings,
  saveV1Schema,
} from '@/state/save-schema';

const NOW = new Date('2026-12-11T08:00:00.000Z');

describe('save v1 schema', () => {
  it('creates a complete v1 default save', () => {
    const save = createDefaultSave(NOW);

    expect(SAVE_VERSION).toBe(1);
    expect(SAVE_STORAGE_KEY).toBe('neon-snake.save.v1');
    expect(save.version).toBe(1);
    expect(save.createdAt).toBe(NOW.toISOString());
    expect(save.updatedAt).toBe(NOW.toISOString());
    expect(save.settings).toEqual(createDefaultSettings());
    expect(save.levels).toEqual({});
    expect(save.stats).toMatchObject({
      totalPlaySec: 0,
      games: 0,
      foods: 0,
      endlessBest: 0,
    });
    expect(save.achievements).toEqual([]);
    expect(save.daily.results).toEqual({});
    expect(save.leaderboards).toEqual({ endless: [], daily: {} });
  });

  it('drops unknown fields and fills missing optional sections with defaults', () => {
    const parsed = saveV1Schema.parse({
      version: 1,
      settings: { masterVolume: 0.2, unknownSetting: true },
      stats: {},
      unknownRoot: 'ignored',
    });

    expect(parsed.settings.masterVolume).toBe(0.2);
    expect(parsed.settings.musicVolume).toBe(0.6);
    expect(parsed.stats.games).toBe(0);
    expect(parsed.levels).toEqual({});
    expect(parsed).not.toHaveProperty('unknownRoot');
    expect(parsed.settings).not.toHaveProperty('unknownSetting');
  });

  it('corrects out-of-range values to safe defaults instead of crashing', () => {
    const parsed = saveV1Schema.parse({
      version: 1,
      settings: { masterVolume: 9, swipeSensitivity: 0.1, colorBlind: 'nope' },
      levels: {
        '1-1': { stars: 9, bestScore: -50, attempts: -1, bestTimeSec: -3 },
      },
      stats: { games: -1, bestCombo: Number.NaN },
      daily: { attemptsToday: 9 },
    });

    expect(parsed.settings.masterVolume).toBe(0.8);
    expect(parsed.settings.swipeSensitivity).toBe(1);
    expect(parsed.settings.colorBlind).toBe('off');
    expect(parsed.levels['1-1']).toMatchObject({
      stars: 0,
      bestScore: 0,
      attempts: 0,
      bestTimeSec: null,
    });
    expect(parsed.stats.games).toBe(0);
    expect(parsed.stats.bestCombo).toBe(0);
    expect(parsed.daily.attemptsToday).toBe(0);
  });

  it('round-trips a populated save through JSON and the schema', () => {
    const save = createDefaultSave(NOW);
    save.settings.muted = true;
    save.settings.reducedMotion = true;
    save.levels['1-1'] = {
      stars: 3,
      completed: true,
      bestScore: 1840,
      bestTimeSec: 32,
      flawless: true,
      attempts: 2,
      lastPlayedAt: '2026-12-11T08:10:00.000Z',
    };
    save.stats.games = 4;
    save.stats.foods = 42;
    save.stats.endlessBest = 2400;

    const parsed = saveV1Schema.parse(JSON.parse(JSON.stringify(save)));

    expect(parsed).toEqual(save);
    expect(SaveV1Schema).toBe(saveV1Schema);
  });

  it('rejects a non-object or missing-version payload', () => {
    expect(saveV1Schema.safeParse(null).success).toBe(false);
    expect(saveV1Schema.safeParse([]).success).toBe(false);
    expect(saveV1Schema.safeParse({ settings: {} }).success).toBe(false);
    expect(saveV1Schema.safeParse({ version: 2 }).success).toBe(false);
  });
});