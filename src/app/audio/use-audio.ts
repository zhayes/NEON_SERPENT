import { useEffect } from 'react';
import { getAudioEngine, type AudioSettings } from './audio-engine';

/**
 * Owns browser-only audio lifecycle: one-time unlock on the first gesture,
 * settings sync, and suspend/resume with page visibility. The engine never sees
 * any of this; it only emits `GameEvent`s.
 */
export function useAudioLifecycle(settings: AudioSettings): void {
  const engine = getAudioEngine();

  useEffect(() => {
    engine.setSettings(settings);
  }, [engine, settings]);

  useEffect(() => {
    if (engine.isUnlocked) {
      return;
    }

    const onPointerDown = (): void => {
      engine.unlock();
    };
    const onKeyDown = (): void => {
      engine.unlock();
    };

    window.addEventListener('pointerdown', onPointerDown, { capture: true, once: true });
    window.addEventListener('keydown', onKeyDown, { capture: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [engine]);

  useEffect(() => {
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        engine.suspend();
      } else {
        engine.resume();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [engine]);
}
