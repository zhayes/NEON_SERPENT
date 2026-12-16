/**
 * Browser-side WebAudio shell (docs/08). It is intentionally outside
 * `src/game/**`: the engine only emits typed events, while this module owns the
 * AudioContext, gain bus and unlock lifecycle.
 */
import type { GameEvent } from '@/game/core/types';
import { soundMap, type SfxId } from '@/game/audio/sound-map';
import { createDefaultSettings } from '@/state/save-schema';
import { playSfx } from './synth';

export interface AudioSettings {
  readonly masterVolume: number;
  readonly musicVolume: number;
  readonly sfxVolume: number;
  readonly muted: boolean;
}

const DEFAULTS = createDefaultSettings();

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = Object.freeze({
  masterVolume: DEFAULTS.masterVolume,
  musicVolume: DEFAULTS.musicVolume,
  sfxVolume: DEFAULTS.sfxVolume,
  muted: DEFAULTS.muted,
});

/** docs/08 §3: compressor settings shared by every voice. */
export const AUDIO_COMPRESSOR = Object.freeze({
  thresholdDb: -18,
  ratio: 4,
  attackSec: 0.003,
  releaseSec: 0.25,
});

/** docs/08 §3: duplicate sounds inside this window are dropped. */
export const SFX_RETRIGGER_GUARD_SEC = 0.03;

export type AudioContextFactory = () => AudioContext | null;

export interface AudioEngineOptions {
  /** Injectable for headless tests; defaults to `window.AudioContext`. */
  readonly contextFactory?: AudioContextFactory;
}

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(1, Math.max(0, value));
}

function createBrowserAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') {
    return null;
  }

  try {
    return new window.AudioContext();
  } catch {
    // Autoplay policy, unsupported hardware and private modes all end up here.
    return null;
  }
}

/**
 * Stateful WebAudio facade. No context is created until `unlock()` runs from a
 * real user gesture, which satisfies docs/08 §2 and the app's audio policy.
 */
export class AudioEngine {
  private readonly contextFactory: AudioContextFactory;
  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  private unlocked = false;
  private readonly lastPlayedAt = new Map<SfxId, number>();

  constructor(options: AudioEngineOptions = {}) {
    this.contextFactory = options.contextFactory ?? createBrowserAudioContext;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  getSettings(): AudioSettings {
    return this.settings;
  }

  setSettings(patch: Partial<AudioSettings>): void {
    this.settings = {
      masterVolume: clampUnit(
        patch.masterVolume ?? this.settings.masterVolume,
        this.settings.masterVolume,
      ),
      musicVolume: clampUnit(
        patch.musicVolume ?? this.settings.musicVolume,
        this.settings.musicVolume,
      ),
      sfxVolume: clampUnit(patch.sfxVolume ?? this.settings.sfxVolume, this.settings.sfxVolume),
      muted: patch.muted ?? this.settings.muted,
    };
    this.applySettings();
  }

  /**
   * Create/resume the context. Must be called from a pointerdown/keydown
   * handler the first time; later calls are safe no-ops.
   */
  unlock(): boolean {
    if (this.unlocked) {
      this.resume();
      return true;
    }

    const context = this.contextFactory();

    if (!context) {
      return false;
    }

    const masterGain = context.createGain();
    const sfxGain = context.createGain();
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = AUDIO_COMPRESSOR.thresholdDb;
    compressor.ratio.value = AUDIO_COMPRESSOR.ratio;
    compressor.attack.value = AUDIO_COMPRESSOR.attackSec;
    compressor.release.value = AUDIO_COMPRESSOR.releaseSec;

    // docs/08 §3: SFX → SFX bus → compressor → master → destination.
    sfxGain.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(context.destination);

    this.context = context;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.unlocked = true;
    this.applySettings();
    this.resume();
    return true;
  }

  suspend(): void {
    if (!this.context || !this.unlocked) {
      return;
    }

    try {
      void Promise.resolve(this.context.suspend()).catch(() => undefined);
    } catch {
      // A closed/suspended context can throw in Safari; audio is optional.
    }
  }

  resume(): void {
    if (!this.context || !this.unlocked) {
      return;
    }

    try {
      void Promise.resolve(this.context.resume()).catch(() => undefined);
    } catch {
      // The next real gesture will retry; never surface audio as a game error.
    }
  }

  /** Map one engine event and play every resulting sound (docs/08 §6). */
  handleEvent(event: GameEvent): void {
    if (!this.unlocked) {
      return;
    }

    for (const id of soundMap(event)) {
      this.play(id);
    }
  }

  play(id: SfxId): boolean {
    const context = this.context;
    const destination = this.sfxGain;

    if (!this.unlocked || !context || !destination) {
      return false;
    }

    const last = this.lastPlayedAt.get(id) ?? Number.NEGATIVE_INFINITY;

    if (context.currentTime - last < SFX_RETRIGGER_GUARD_SEC) {
      return false;
    }

    this.lastPlayedAt.set(id, context.currentTime);

    return playSfx(context, destination, id);
  }

  dispose(): void {
    const context = this.context;

    this.context = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.unlocked = false;
    this.lastPlayedAt.clear();

    if (context && typeof context.close === 'function') {
      try {
        void Promise.resolve(context.close()).catch(() => undefined);
      } catch {
        // Already closed.
      }
    }
  }

  private applySettings(): void {
    if (this.masterGain) {
      this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
    }

    if (this.sfxGain) {
      this.sfxGain.gain.value = this.settings.sfxVolume;
    }
  }
}

let audioEngine: AudioEngine | null = null;

/** App-wide lazy singleton; importing it never touches WebAudio. */
export function getAudioEngine(): AudioEngine {
  audioEngine ??= new AudioEngine();
  return audioEngine;
}

/** Test/teardown helper. */
export function setAudioEngine(engine: AudioEngine | null): void {
  audioEngine?.dispose();
  audioEngine = engine;
}

export function resetAudioEngine(): void {
  setAudioEngine(null);
}
