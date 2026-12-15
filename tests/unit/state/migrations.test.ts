import { describe, expect, it } from 'vitest';
import {
  FutureSaveVersionError,
  MissingMigrationError,
  SaveMigrationError,
  migrate,
  migrateSave,
  migrateV0ToV1,
  migrations,
  readSaveVersion,
} from '@/state/migrations';
import { createDefaultSettings, createDefaultStats } from '@/state/save-schema';

const V0 = {
  version: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  settings: { masterVolume: 0.4, language: 'en-US' },
  progress: {
    '1-1': { stars: 2, bestScore: 700, flawless: true, attempts: 3 },
    '1-2': 120,
  },
  stats: { games: 3, foods: 12, bestCombo: 5 },
};

describe('save migrations', () => {
  it('runs the v0 → v1 step without skipping versions', () => {
    const migrated = migrateSave(V0);

    expect(migrated.version).toBe(1);
    expect(migrated.createdAt).toBe(V0.createdAt);
    expect(migrated.updatedAt).toBe(V0.updatedAt);
    expect(migrated.settings.masterVolume).toBe(0.4);
    expect(migrated.settings.language).toBe('en-US');
    expect(migrated.settings.musicVolume).toBe(createDefaultSettings().musicVolume);
    expect(migrated.levels['1-1']).toMatchObject({
      stars: 2,
      completed: true,
      bestScore: 700,
      flawless: true,
      attempts: 3,
    });
    expect(migrated.levels['1-2']).toMatchObject({ stars: 0, bestScore: 120 });
    expect(migrated.stats).toMatchObject({
      games: 3,
      foods: 12,
      bestCombo: 5,
      endlessBest: createDefaultStats().endlessBest,
    });
  });

  it('exposes the v0 → v1 step directly', () => {
    const migrated = migrateV0ToV1(V0);

    expect(migrated.version).toBe(1);
    expect(migrations[0]).toBe(migrateV0ToV1);
  });

  it('throws when an intermediate migration step is missing', () => {
    expect(() =>
      migrateSave(V0, {
        targetVersion: 2,
        migrations: { 0: migrateV0ToV1 },
      }),
    ).toThrow(MissingMigrationError);
  });

  it('rejects a migration that jumps over a version', () => {
    expect(() =>
      migrateSave(V0, {
        targetVersion: 2,
        migrations: {
          0: () => ({ version: 2 }),
        },
      }),
    ).toThrow(MissingMigrationError);
  });

  it('rejects saves from a newer version instead of downgrading them', () => {
    expect(() => migrateSave({ version: 2 })).toThrow(FutureSaveVersionError);
  });

  it('rejects saves without an integer version', () => {
    expect(() => readSaveVersion({ version: '1' })).toThrow(SaveMigrationError);
    expect(() => migrateSave({ levels: {} })).toThrow(SaveMigrationError);
    expect(() => migrateSave({ version: -1 })).toThrow(SaveMigrationError);
  });

  it('is exported as migrate for callers that prefer the short name', () => {
    expect(migrate(V0).version).toBe(1);
  });
});