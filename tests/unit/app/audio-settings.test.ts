import { describe, expect, it } from 'vitest';
import { createMetaStore } from '@/state/meta-store';
import { createMemoryStorage } from '@/state/persistence';

describe('audio settings persistence', () => {
  it('keeps master/music/sfx levels and mute across a reload', () => {
    const storage = createMemoryStorage();
    const first = createMetaStore({
      storage,
      now: () => new Date('2026-12-11T08:00:00.000Z'),
      installListeners: false,
    });

    first.updateSettings({
      masterVolume: 0.55,
      musicVolume: 0.25,
      sfxVolume: 0.9,
      muted: true,
    });
    expect(first.flush()).toBe(true);

    const reloaded = createMetaStore({
      storage,
      now: () => new Date('2026-12-11T09:00:00.000Z'),
      installListeners: false,
    });

    expect(reloaded.getState().save.settings).toMatchObject({
      masterVolume: 0.55,
      musicVolume: 0.25,
      sfxVolume: 0.9,
      muted: true,
    });
  });
});
