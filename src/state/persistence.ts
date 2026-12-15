/**
 * localStorage boundary for save v1: schema-checked reads, corrupt/future
 * backups, 500 ms debounced writes and an in-memory fallback when storage is
 * unavailable. Nothing in this file imports the game engine, and nothing in
 * `src/game/**` may import this module (enforced by a unit test).
 */
import {
  SAVE_CORRUPT_KEY,
  SAVE_DEBOUNCE_MS,
  SAVE_FUTURE_KEY,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
  createDefaultSave,
  saveV1Schema,
  type SaveV1,
} from './save-schema';
export {
  SAVE_CORRUPT_KEY,
  SAVE_DEBOUNCE_MS,
  SAVE_FUTURE_KEY,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
} from './save-schema';
import { FutureSaveVersionError, migrateSave, readSaveVersion } from './migrations';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SaveLoadStatus = 'empty' | 'ok' | 'migrated' | 'corrupt' | 'future';

export interface SaveLoadResult {
  readonly save: SaveV1;
  readonly status: SaveLoadStatus;
  /** Raw string that was rejected, when applicable. */
  readonly raw: string | null;
  readonly error: unknown;
}

export interface PersistenceKeys {
  readonly save: string;
  readonly corrupt: string;
  readonly future: string;
}

export const DEFAULT_KEYS: PersistenceKeys = {
  save: SAVE_STORAGE_KEY,
  corrupt: SAVE_CORRUPT_KEY,
  future: SAVE_FUTURE_KEY,
};

export function createMemoryStorage(seed: Readonly<Record<string, string>> = {}): StorageLike {
  const values = new Map<string, string>(Object.entries(seed));

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

export function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }

  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    // Access can throw in privacy mode; callers fall back to memory.
    return null;
  }
}

function safeGet(storage: StorageLike | null, key: string): string | null {
  if (!storage) {
    return null;
  }

  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: StorageLike | null, key: string, value: string): boolean {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function backupRejected(
  storage: StorageLike | null,
  keys: PersistenceKeys,
  raw: string,
  future: boolean,
): void {
  // Corrupt data is copied aside before any fallback is used. A future save is
  // additionally preserved under its own key so a downgrade cannot destroy it.
  safeSet(storage, keys.corrupt, raw);

  if (future) {
    safeSet(storage, keys.future, raw);
  }
}

/**
 * Parse, future-check and migrate one raw save string. This never throws for
 * user data: invalid JSON/schema returns `corrupt`, a newer version returns
 * `future`, and both include the raw string for the caller to back up.
 */
export function parseSaveString(raw: string, now: Date = new Date()): SaveLoadResult {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return {
      save: createDefaultSave(now),
      status: 'corrupt',
      raw,
      error,
    };
  }

  let version: number;

  try {
    version = readSaveVersion(parsed);
  } catch (error) {
    return {
      save: createDefaultSave(now),
      status: 'corrupt',
      raw,
      error,
    };
  }

  if (version > SAVE_VERSION) {
    return {
      save: createDefaultSave(now),
      status: 'future',
      raw,
      error: new FutureSaveVersionError(version),
    };
  }

  try {
    const save = migrateSave(parsed);

    return {
      save,
      status: version < SAVE_VERSION ? 'migrated' : 'ok',
      raw,
      error: null,
    };
  } catch (error) {
    if (error instanceof FutureSaveVersionError) {
      return { save: createDefaultSave(now), status: 'future', raw, error };
    }

    // Zod or migration output rejected the payload. The caller decides whether
    // to surface this as a console error so parseSaveString stays side-effect free.
    return { save: createDefaultSave(now), status: 'corrupt', raw, error };
  }
}

/** Read and validate the save, applying corrupt/future fallbacks. */
export function loadSaveWithStatus(
  storage?: StorageLike | null,
  options: {
    readonly now?: Date;
    readonly keys?: PersistenceKeys;
    readonly onError?: (error: unknown) => void;
  } = {},
): SaveLoadResult {
  const keys = options.keys ?? DEFAULT_KEYS;
  const resolved = resolveStorage(storage);
  const raw = safeGet(resolved, keys.save);

  if (raw === null) {
    return {
      save: createDefaultSave(options.now),
      status: 'empty',
      raw: null,
      error: null,
    };
  }

  const result = parseSaveString(raw, options.now);

  if (result.status === 'corrupt' || result.status === 'future') {
    backupRejected(resolved, keys, raw, result.status === 'future');

    if (result.status === 'corrupt') {
      if (options.onError) {
        options.onError(result.error);
      } else {
        console.error('Save v1 is corrupt; using defaults', result.error);
      }
    }
  } else if (result.status === 'migrated') {
    // A successful migration is safe to persist immediately; this is not a
    // user change, so it does not participate in the 500 ms debounce.
    safeSet(resolved, keys.save, JSON.stringify(result.save));
  }

  return result;
}

export function loadSave(storage?: StorageLike | null, now?: Date): SaveV1 {
  return loadSaveWithStatus(storage, { now }).save;
}

/** One-shot immediate write, useful for import/clear actions and tests. */
export function writeSave(save: SaveV1, storage?: StorageLike | null): boolean {
  const resolved = resolveStorage(storage);
  const validated = saveV1Schema.parse(save);

  return safeSet(resolved, SAVE_STORAGE_KEY, JSON.stringify(validated));
}

export interface SavePersistenceOptions {
  readonly storage?: StorageLike | null;
  readonly keys?: PersistenceKeys;
  readonly debounceMs?: number;
  readonly now?: () => Date;
  readonly onError?: (error: unknown) => void;
}

/**
 * Debounced writer. There is deliberately no timer until a mutation happens:
 * loading a save (or falling back to defaults) must never overwrite an existing
 * corrupt/future payload before the user changes something.
 */
export class SavePersistence {
  readonly keys: PersistenceKeys;
  private readonly storage: StorageLike;
  private readonly debounceMs: number;
  private readonly now: () => Date;
  private readonly onError?: (error: unknown) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: SaveV1 | null = null;
  private lastSuccessful: SaveV1 | null = null;
  private memoryOnly = false;
  private futureProtected = false;

  constructor(options: SavePersistenceOptions = {}) {
    const resolved = resolveStorage(options.storage);

    this.keys = options.keys ?? DEFAULT_KEYS;
    this.debounceMs = options.debounceMs ?? SAVE_DEBOUNCE_MS;
    this.now = options.now ?? (() => new Date());
    this.onError = options.onError;
    this.memoryOnly = resolved === null;
    this.storage = resolved ?? createMemoryStorage();
  }

  get isMemoryOnly(): boolean {
    return this.memoryOnly;
  }

  get pendingSave(): SaveV1 | null {
    return this.pending;
  }

  get lastSuccessfulSave(): SaveV1 | null {
    return this.lastSuccessful;
  }

  /** True after loading a newer-version save; disk writes stay blocked. */
  get isFutureProtected(): boolean {
    return this.futureProtected;
  }

  load(): SaveLoadResult {
    const result = loadSaveWithStatus(this.storage, {
      now: this.now(),
      keys: this.keys,
      onError: (error) => this.report(error),
    });

    this.lastSuccessful = result.save;
    this.futureProtected = result.status === 'future';

    return result;
  }

  /** Replace the pending snapshot and restart the 500 ms debounce window. */
  schedule(save: SaveV1): void {
    this.pending = save;

    if (this.timer !== null) {
      clearTimeout(this.timer);
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.debounceMs);
  }

  /** Force the pending snapshot to disk (visibility hidden / beforeunload). */
  flush(): boolean {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (!this.pending) {
      return false;
    }

    const pending = this.pending;
    this.pending = null;

    return this.writeNow(pending);
  }

  /** Immediate write that bypasses the debounce, used by explicit flush. */
  writeNow(save: SaveV1): boolean {
    let validated: SaveV1;

    try {
      validated = saveV1Schema.parse(save);
    } catch (error) {
      // Never persist an invalid payload, and never keep it queued for retry.
      this.report(error);
      return false;
    }

    // A downgrade must not clobber a save written by a newer build. Keep the
    // in-memory session usable but leave the original key untouched.
    if (this.futureProtected) {
      this.memoryOnly = true;
      this.lastSuccessful = validated;
      return false;
    }

    try {
      const serialized = JSON.stringify(validated);
      const written = safeSet(this.storage, this.keys.save, serialized);

      if (!written) {
        throw new Error('localStorage write failed');
      }

      this.memoryOnly = false;
      this.lastSuccessful = validated;

      if (this.pending === save) {
        this.pending = null;
      }

      return true;
    } catch (error) {
      // Keep the last good snapshot and the pending value so a later change or
      // explicit flush can retry without blocking gameplay.
      this.memoryOnly = true;
      this.pending = save;
      this.report(error);
      return false;
    }
  }

  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    this.pending = null;
  }

  private report(error: unknown): void {
    if (this.onError) {
      this.onError(error);
      return;
    }

    console.error('Save v1 error; continuing with in-memory progress', error);
  }
}

export interface FlushEventTarget {
  addEventListener(type: string, listener: EventListener, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(
    type: string,
    listener: EventListener,
    options?: boolean | EventListenerOptions,
  ): void;
}

export interface VisibilityEventTarget extends FlushEventTarget {
  readonly visibilityState: string;
}

export interface FlushTargets {
  readonly window?: FlushEventTarget;
  readonly document?: VisibilityEventTarget;
}

/**
 * Force a flush on hide/unload. Returns a cleanup function so React effects do
 * not leak listeners (docs/09 §8.3).
 */
export function installFlushListeners(
  persistence: SavePersistence,
  targets: FlushTargets = {},
): () => void {
  const windowTarget =
    targets.window ??
    (typeof window === 'undefined' ? undefined : (window as unknown as FlushEventTarget));
  const documentTarget =
    targets.document ??
    (typeof document === 'undefined'
      ? undefined
      : (document as unknown as VisibilityEventTarget));

  const flush = (): void => {
    persistence.flush();
  };
  const onVisibilityChange = (): void => {
    if (documentTarget?.visibilityState === 'hidden') {
      persistence.flush();
    }
  };
  const onPageHide = (): void => {
    persistence.flush();
  };

  documentTarget?.addEventListener('visibilitychange', onVisibilityChange);
  windowTarget?.addEventListener('beforeunload', flush);
  windowTarget?.addEventListener('pagehide', onPageHide);

  return () => {
    documentTarget?.removeEventListener('visibilitychange', onVisibilityChange);
    windowTarget?.removeEventListener('beforeunload', flush);
    windowTarget?.removeEventListener('pagehide', onPageHide);
  };
}

export const createSavePersistence = (options: SavePersistenceOptions = {}): SavePersistence =>
  new SavePersistence(options);

export const createPersistence = createSavePersistence;
export const readSave = loadSave;
export const persistSave = writeSave;