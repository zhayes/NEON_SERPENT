/**
 * Tiny procedural SFX recipes (docs/08 §4). Skeleton scope: the key feedback
 * events from M3 (eat, hurt, power-up, level result) plus UI/combo so the
 * skeleton already has a consistent voice. Music is intentionally deferred to
 * M6; no samples, timers or network requests are involved.
 */
import type { SfxId } from '@/game/audio/sound-map';

export interface ToneStep {
  readonly type: OscillatorType;
  readonly fromHz: number;
  readonly toHz?: number;
  /** Total envelope length in seconds. */
  readonly durationSec: number;
  readonly volume: number;
  /** Offset from the moment the event is handled. */
  readonly delaySec?: number;
}

const ATTACK_SEC = 0.005;
const FLOOR_GAIN = 0.0001;

function tone(
  type: OscillatorType,
  fromHz: number,
  toHz: number | undefined,
  durationSec: number,
  volume: number,
  delaySec = 0,
): ToneStep {
  return { type, fromHz, toHz, durationSec, volume, delaySec };
}

/** Arpeggio helper keeps level/star recipes readable. */
function arpeggio(
  notes: readonly number[],
  stepSec: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'triangle',
): ToneStep[] {
  return notes.map((note, index) => tone(type, note, note, durationSec, volume, index * stepSec));
}

export const SFX_RECIPES: Partial<Record<SfxId, readonly ToneStep[]>> = {
  'ui:click': [tone('sine', 1200, 1200, 0.03, 0.08)],
  'ui:back': [tone('sine', 500, 350, 0.06, 0.07)],
  countdown: [tone('square', 660, 660, 0.1, 0.1)],
  'countdown:go': [tone('square', 990, 990, 0.18, 0.12)],
  eat: [tone('sine', 660, 880, 0.09, 0.22)],
  'eat:golden': arpeggio([880, 1174, 1568], 0.05, 0.08, 0.2),
  'eat:prism': arpeggio([784, 988, 1318], 0.055, 0.09, 0.18),
  'combo:up': [tone('square', 440, 466, 0.07, 0.12)],
  'combo:max': arpeggio([523, 659, 784, 1047], 0.04, 0.12, 0.12),
  'powerup:spawn': arpeggio([520, 660, 780], 0.05, 0.06, 0.06, 'sine'),
  'powerup:pickup': [tone('triangle', 660, 990, 0.12, 0.14)],
  'powerup:surge': [tone('sawtooth', 200, 900, 0.22, 0.14)],
  'powerup:slow': [tone('sine', 900, 200, 0.26, 0.12)],
  'powerup:phase': [tone('sine', 440, 660, 0.3, 0.12)],
  'powerup:shield': arpeggio([523, 784], 0.02, 0.2, 0.14),
  'powerup:shield-break': [tone('triangle', 1200, 300, 0.26, 0.18)],
  'powerup:blast': [tone('sine', 120, 40, 0.42, 0.26)],
  'powerup:trim': [tone('square', 900, 900, 0.1, 0.12)],
  'powerup:multi': arpeggio([523, 659, 784], 0.06, 0.12, 0.14),
  'powerup:ending': [tone('sine', 880, 880, 0.08, 0.05)],
  'powerup:lucky': arpeggio([523, 659, 784, 988, 1318], 0.045, 0.1, 0.14),
  hit: [tone('sawtooth', 180, 60, 0.24, 0.3)],
  death: [tone('sawtooth', 300, 50, 0.6, 0.28)],
  'level:complete': arpeggio([523, 659, 784, 1047], 0.12, 0.3, 0.2),
  'level:failed': arpeggio([392, 330, 262], 0.14, 0.28, 0.18, 'sine'),
  star: [tone('triangle', 784, 784, 0.12, 0.12)],
};

/**
 * Schedule one recipe on the shared SFX bus. Nodes disconnect themselves on
 * `ended`, so the hot path does not retain oscillators (docs/08 §8).
 */
export function playSfx(context: AudioContext, destination: AudioNode, id: SfxId): boolean {
  const recipe = SFX_RECIPES[id];

  if (!recipe) {
    return false;
  }

  const startAt = context.currentTime;

  for (const step of recipe) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const begin = startAt + (step.delaySec ?? 0);
    const end = begin + step.durationSec;

    oscillator.type = step.type;
    oscillator.frequency.setValueAtTime(step.fromHz, begin);

    if (step.toHz !== undefined && step.toHz !== step.fromHz) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, step.toHz), end);
    }

    gain.gain.setValueAtTime(FLOOR_GAIN, begin);
    gain.gain.exponentialRampToValueAtTime(Math.max(FLOOR_GAIN, step.volume), begin + ATTACK_SEC);
    gain.gain.exponentialRampToValueAtTime(FLOOR_GAIN, end);

    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(begin);
    oscillator.stop(end + 0.01);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  return true;
}
