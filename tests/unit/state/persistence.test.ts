import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEYS,
  SAVE_CORRUPT_KEY,
  SAVE_FUTURE_KEY,
  SAVE_STORAGE_KEY,
  SAVE_DEBOUNCE_MS,
  SavePersistence,
  createMemoryStorage,
  installFlushListeners,
  loadSave,
  loadSaveWithStatus,
} from '@/state/persistence';
import {
  SAVE_VERSION,
  createDefaultSave,
  type SaveV1,
} from '@/state/save-schema';

const NOW = new Date('2026-12-11T08:00:00.000Z');

function sampleSave(): SaveV1 {
  const save = createDefaultSave(NOW);

  return {
    ...save,
    settings: {
      ...save.settings,
      masterVolume: 0.35,
      muted: true,
      reducedMotion: true,
      colorBlind: 'deuteranopia',
    },
    levels: {
      '1-1': {
        stars: 3,
        completed: true,
        bestScore: 1840,
        bestTimeSec: 32,
        flawless: true,
        attempts: 2,
        lastPlayedAt: '2026-12-11T08:10:00.000Z',
      },
    },
    stats: {
      ...save.stats,
      totalPlaySec: 540,
      games: 4,
      foods: 42,
      goldenFoods: 3,
      deaths: 1,
      bestCombo: 8,
      longestSnake: 18,
      endlessBest: 2400,
    },
  };
}

function readStored(storage: ReturnType<typeof createMemoryStorage>): SaveV1 {
  const raw = storage.getItem(SAVE_STORAGE_KEY);
  expect(raw).not.toBeNull();
  return JSON.parse(raw ?? '{}') as SaveV1;
}

class MockEventTarget {
  readonly listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListener): void {
    const set = this.listeners.get(type) ?? new Set<EventListener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new Event(type));
    }
  }
}

class MockDocumentTarget extends MockEventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
}

describe('save persistence', () => {
  it('uses the documented storage keys and 500 ms debounce', () => {
    expect(SAVE_STORAGE_KEY).toBe('neon-snake.save.v1');
    expect(SAVE_CORRUPT_KEY).toBe('neon-snake.save.corrupt');
    expect(SAVE_FUTURE_KEY).toBe('neon-snake.save.future');
    expect(SAVE_DEBOUNCE_MS).toBe(500);
    expect(DEFAULT_KEYS).toEqual({
      save: SAVE_STORAGE_KEY,
      corrupt: SAVE_CORRUPT_KEY,
      future: SAVE_FUTURE_KEY,
    });
    expect(SAVE_VERSION).toBe(1);
  });

  it('does not write at 499 ms and writes at exactly 500 ms', () => {
    vi.useFakeTimers();

    try {
      const storage = createMemoryStorage();
      const persistence = new SavePersistence({
        storage,
        now: () => NOW,
      });

      persistence.schedule(sampleSave());
      vi.advanceTimersByTime(499);
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

      vi.advanceTimersByTime(1);
      expect(readStored(storage).levels['1-1']?.stars).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restarts the debounce window when a newer snapshot arrives', () => {
    vi.useFakeTimers();

    try {
      const storage = createMemoryStorage();
      const persistence = new SavePersistence({ storage, now: () => NOW });
      const first = sampleSave();
      const second = {
        ...sampleSave(),
        stats: { ...sampleSave().stats, endlessBest: 9999 },
      };

      persistence.schedule(first);
      vi.advanceTimersByTime(400);
      persistence.schedule(second);
      vi.advanceTimersByTime(499);
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

      vi.advanceTimersByTime(1);
      expect(readStored(storage).stats.endlessBest).toBe(9999);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flushes immediately when the page becomes hidden or before unload', () => {
    const storage = createMemoryStorage();
    const persistence = new SavePersistence({ storage, now: () => NOW });
    const documentTarget = new MockDocumentTarget();
    const windowTarget = new MockEventTarget();
    const cleanup = installFlushListeners(persistence, {
      document: documentTarget,
      window: windowTarget,
    });

    persistence.schedule(sampleSave());
    documentTarget.visibilityState = 'hidden';
    documentTarget.dispatch('visibilitychange');
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    persistence.schedule({
      ...sampleSave(),
      stats: { ...sampleSave().stats, games: 99 },
    });
    windowTarget.dispatch('beforeunload');
    expect(readStored(storage).stats.games).toBe(99);

    cleanup();
    expect(documentTarget.listeners.get('visibilitychange')?.size ?? 0).toBe(0);
    expect(windowTarget.listeners.get('beforeunload')?.size ?? 0).toBe(0);
  });

  it('writes and reads settings, level progress and stats round-trip', () => {
    const storage = createMemoryStorage();
    const save = sampleSave();
    const persistence = new SavePersistence({ storage, now: () => NOW });

    expect(persistence.writeNow(save)).toBe(true);

    const reloaded = loadSaveWithStatus(storage, { now: NOW });
    expect(reloaded.status).toBe('ok');
    expect(reloaded.save).toEqual(save);
    expect(reloaded.save.settings.masterVolume).toBe(0.35);
    expect(reloaded.save.levels['1-1']?.bestScore).toBe(1840);
    expect(reloaded.save.stats.foods).toBe(42);
  });

  it('backs up invalid JSON and falls back to defaults without touching the raw key', () => {
    const storage = createMemoryStorage();
    const raw = '{"version": 1, "settings":';
    storage.setItem(SAVE_STORAGE_KEY, raw);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const result = loadSaveWithStatus(storage, { now: NOW });

      expect(result.status).toBe('corrupt');
      expect(result.save).toEqual(createDefaultSave(NOW));
      expect(storage.getItem(SAVE_CORRUPT_KEY)).toBe(raw);
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(raw);
    } finally {
      error.mockRestore();
    }
  });

  it('backs up schema-invalid saves and returns defaults', () => {
    const storage = createMemoryStorage();
    const raw = JSON.stringify({ version: 1, levels: [] });
    storage.setItem(SAVE_STORAGE_KEY, raw);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const result = loadSave(storage, NOW);

      expect(result.version).toBe(1);
      expect(result.levels).toEqual({});
      expect(storage.getItem(SAVE_CORRUPT_KEY)).toBe(raw);
    } finally {
      error.mockRestore();
    }
  });

  it('preserves future-version saves and never overwrites them with defaults', () => {
    const storage = createMemoryStorage();
    const raw = JSON.stringify({ version: 2, settings: {}, levels: {} });
    storage.setItem(SAVE_STORAGE_KEY, raw);

    const result = loadSaveWithStatus(storage, { now: NOW });

    expect(result.status).toBe('future');
    expect(result.save.version).toBe(1);
    expect(storage.getItem(SAVE_FUTURE_KEY)).toBe(raw);
    expect(storage.getItem(SAVE_CORRUPT_KEY)).toBe(raw);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(raw);

    const persistence = new SavePersistence({ storage, now: () => NOW });
    expect(persistence.load().status).toBe('future');
    expect(persistence.isFutureProtected).toBe(true);
    expect(persistence.writeNow(createDefaultSave(NOW))).toBe(false);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(raw);
  });

  it('migrates v0 to v1 and persists the upgraded payload', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 0,
        settings: { masterVolume: 0.4 },
        progress: { '1-1': { stars: 2, bestScore: 700 } },
      }),
    );

    const result = loadSaveWithStatus(storage, { now: NOW });

    expect(result.status).toBe('migrated');
    expect(result.save.version).toBe(1);
    expect(result.save.settings.masterVolume).toBe(0.4);
    expect(result.save.settings.musicVolume).toBe(0.6);
    expect(result.save.levels['1-1']?.stars).toBe(2);
    expect(readStored(storage).version).toBe(1);
  });

  it('rejects schema-invalid payloads before writing and does not queue them', () => {
    const storage = createMemoryStorage();
    const persistence = new SavePersistence({ storage, now: () => NOW });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const invalid = { ...sampleSave(), levels: [] } as unknown as SaveV1;

    try {
      expect(persistence.writeNow(invalid)).toBe(false);
      expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
      expect(persistence.pendingSave).toBeNull();
    } finally {
      error.mockRestore();
    }
  });

  it('falls back to memory when storage throws but keeps the pending snapshot', () => {
    const storage = createMemoryStorage();
    const throwing = {
      getItem: (key: string) => storage.getItem(key),
      setItem: () => {
        throw new Error('quota exceeded');
      },
      removeItem: (key: string) => storage.removeItem(key),
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const persistence = new SavePersistence({ storage: throwing, now: () => NOW });
      const save = sampleSave();

      expect(persistence.writeNow(save)).toBe(false);
      expect(persistence.isMemoryOnly).toBe(true);
      expect(persistence.pendingSave).toEqual(save);
    } finally {
      error.mockRestore();
    }
  });
});