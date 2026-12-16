import { describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '@/app/audio/audio-engine';
import type { GameEvent } from '@/game/core/types';

class FakeParam {
  value = 0;

  setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }

  exponentialRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
}

class FakeNode {
  connect<T>(destination: T): T {
    return destination;
  }

  disconnect(): void {}
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeParam();
  onended: (() => void) | null = null;
  readonly start = vi.fn();
  readonly stop = vi.fn();
}

class FakeAudioContext {
  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly destination = new FakeNode() as unknown as AudioDestinationNode;
  readonly gains: FakeGain[] = [];
  readonly oscillators: FakeOscillator[] = [];
  readonly resume = vi.fn(() => Promise.resolve());
  readonly suspend = vi.fn(() => Promise.resolve());
  readonly close = vi.fn(() => Promise.resolve());

  createGain(): GainNode {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain as unknown as GainNode;
  }

  createOscillator(): OscillatorNode {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator as unknown as OscillatorNode;
  }

  createDynamicsCompressor(): DynamicsCompressorNode {
    return new FakeCompressor() as unknown as DynamicsCompressorNode;
  }
}

const EAT: GameEvent = {
  type: 'food:eaten',
  kind: 'apple',
  cell: { x: 2, y: 3 },
  score: 10,
  combo: 1,
};

function setup(): {
  readonly context: FakeAudioContext;
  readonly engine: AudioEngine;
} {
  const context = new FakeAudioContext();
  const engine = new AudioEngine({
    contextFactory: () => context as unknown as AudioContext,
  });

  return { context, engine };
}

describe('AudioEngine', () => {
  it('never creates a context or plays before the first interaction', () => {
    const factory = vi.fn(() => null);
    const engine = new AudioEngine({ contextFactory: factory });

    engine.handleEvent(EAT);

    expect(factory).not.toHaveBeenCalled();
    expect(engine.isUnlocked).toBe(false);
    expect(engine.play('eat')).toBe(false);
  });

  it('unlocks on demand, resumes the context and is idempotent', () => {
    const { context, engine } = setup();

    expect(engine.unlock()).toBe(true);
    expect(engine.isUnlocked).toBe(true);
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.gains).toHaveLength(2);

    expect(engine.unlock()).toBe(true);
    expect(context.gains).toHaveLength(2);
  });

  it('plays key game events only after unlock', () => {
    const { context, engine } = setup();

    engine.handleEvent(EAT);
    expect(context.oscillators).toHaveLength(0);

    engine.unlock();
    engine.handleEvent(EAT);

    expect(context.oscillators).toHaveLength(1);
    expect(context.oscillators[0]?.start).toHaveBeenCalledTimes(1);

    context.currentTime = 1;
    engine.handleEvent({ type: 'level:complete', score: 500, timeSec: 20, stars: 2 });
    expect(context.oscillators.length).toBeGreaterThan(1);
  });

  it('applies persisted mute/volume settings to the bus', () => {
    const { context, engine } = setup();

    engine.setSettings({ muted: true, masterVolume: 0.4, sfxVolume: 0.5 });
    engine.unlock();

    expect(context.gains[0]?.gain.value).toBe(0);
    expect(context.gains[1]?.gain.value).toBe(0.5);

    engine.setSettings({ muted: false });

    expect(context.gains[0]?.gain.value).toBe(0.4);
    expect(engine.getSettings().muted).toBe(false);
  });

  it('throttles the same sound inside the 30ms guard and suspends/resumes', () => {
    const { context, engine } = setup();

    engine.unlock();
    expect(engine.play('eat')).toBe(true);
    expect(engine.play('eat')).toBe(false);

    context.currentTime = 0.04;
    expect(engine.play('eat')).toBe(true);

    engine.suspend();
    engine.resume();
    expect(context.suspend).toHaveBeenCalledTimes(1);
    // unlock already resumed once; the explicit resume adds a second call.
    expect(context.resume).toHaveBeenCalledTimes(2);
  });
});
