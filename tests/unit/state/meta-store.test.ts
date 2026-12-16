import { describe, expect, it } from 'vitest';
import { campaignProgressFromSave, createMetaStore } from '@/state/meta-store';
import { createMemoryStorage } from '@/state/persistence';
import { isChapterUnlocked, listCampaignNodes } from '@/app/campaign/campaign-catalog';

const NOW = new Date('2026-12-11T08:00:00.000Z');
const LATER = new Date('2026-12-11T09:30:00.000Z');

describe('meta store', () => {
  it('persists level stars, best score, settings and stats across a reload', () => {
    const storage = createMemoryStorage();
    const store = createMetaStore({
      storage,
      now: () => NOW,
      installListeners: false,
    });

    store.recordLevelResult({
      levelId: '1-1',
      stars: 3,
      bestScore: 1840,
      bestTimeSec: 32,
      flawless: true,
      playedAt: NOW.toISOString(),
    });
    store.updateSettings({ muted: true, masterVolume: 0.4, reducedMotion: true });
    store.recordRun({
      mode: 'campaign',
      score: 900,
      foodsEaten: 12,
      goldenFoods: 1,
      maxCombo: 6,
      elapsedSec: 40,
      deaths: 1,
      longestSnake: 14,
    });
    expect(store.flush()).toBe(true);

    const reloaded = createMetaStore({
      storage,
      now: () => LATER,
      installListeners: false,
    });
    const state = reloaded.getState();

    expect(state.loadStatus).toBe('ok');
    expect(state.save.levels['1-1']).toMatchObject({
      stars: 3,
      bestScore: 1840,
      bestTimeSec: 32,
      flawless: true,
      completed: true,
    });
    expect(state.save.settings.muted).toBe(true);
    expect(state.save.settings.masterVolume).toBe(0.4);
    expect(state.save.stats).toMatchObject({
      games: 1,
      foods: 12,
      goldenFoods: 1,
      deaths: 1,
      bestCombo: 6,
      longestSnake: 14,
      totalPlaySec: 40,
    });
  });

  it('never lowers stars or best score on a worse replay', () => {
    const store = createMetaStore({
      storage: createMemoryStorage(),
      now: () => NOW,
      installListeners: false,
    });

    store.recordLevelResult({
      levelId: '1-1',
      stars: 3,
      bestScore: 1800,
      bestTimeSec: 30,
      flawless: true,
      playedAt: NOW.toISOString(),
    });
    store.recordLevelResult({
      levelId: '1-1',
      stars: 1,
      bestScore: 400,
      bestTimeSec: 55,
      flawless: false,
      playedAt: LATER.toISOString(),
    });

    expect(store.getState().save.levels['1-1']).toMatchObject({
      stars: 3,
      bestScore: 1800,
      bestTimeSec: 30,
      flawless: true,
      attempts: 2,
    });
  });

  it('projects save progress into the campaign view model', () => {
    const store = createMetaStore({
      storage: createMemoryStorage(),
      now: () => NOW,
      installListeners: false,
    });

    store.recordLevelResult({
      levelId: '1-1',
      stars: 2,
      bestScore: 700,
      playedAt: NOW.toISOString(),
    });

    expect(campaignProgressFromSave(store.getState().save)).toEqual({
      '1-1': { stars: 2, bestScore: 700 },
    });
  });

  it('drives campaign unlock from reloaded save progress', () => {
    const storage = createMemoryStorage();
    const first = createMetaStore({
      storage,
      now: () => NOW,
      installListeners: false,
    });

    first.recordLevelResult({
      levelId: '1-1',
      stars: 1,
      bestScore: 320,
      playedAt: NOW.toISOString(),
    });
    expect(first.flush()).toBe(true);

    const reloaded = createMetaStore({
      storage,
      now: () => LATER,
      installListeners: false,
    });
    const nodes = listCampaignNodes(1, campaignProgressFromSave(reloaded.getState().save));

    expect(nodes[0]).toMatchObject({ id: '1-1', stars: 1, bestScore: 320 });
    expect(nodes[1]).toMatchObject({ id: '1-2', unlocked: true });
    expect(nodes[2]).toMatchObject({ id: '1-3', unlocked: false });
  });

  it('keeps chapter 2 locked until all six chapter-1 clears survive a reload', () => {
    const storage = createMemoryStorage();
    const first = createMetaStore({
      storage,
      now: () => NOW,
      installListeners: false,
    });

    for (let index = 1; index <= 6; index += 1) {
      first.recordLevelResult({
        levelId: `1-${index}`,
        stars: 1,
        bestScore: 300 + index,
        bestTimeSec: 30 + index,
        playedAt: NOW.toISOString(),
      });

      if (index < 6) {
        const partial = campaignProgressFromSave(first.getState().save);

        expect(isChapterUnlocked(2, partial)).toBe(false);
      }
    }

    expect(first.flush()).toBe(true);

    const reloaded = createMetaStore({
      storage,
      now: () => LATER,
      installListeners: false,
    });
    const progress = campaignProgressFromSave(reloaded.getState().save);

    expect(isChapterUnlocked(2, progress)).toBe(true);
    const chapterTwo = listCampaignNodes(2, progress);

    expect(chapterTwo).toHaveLength(6);
    expect(chapterTwo.every((node) => node.hasDefinition)).toBe(true);
    expect(chapterTwo.map((node) => node.name)).not.toContain('待接入');
    // Only the first node of the newly opened chapter is playable; the rest
    // still require the previous level's first star.
    expect(chapterTwo.map((node) => node.unlocked)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('keeps endless and daily bests separate while accumulating stats', () => {
    const store = createMetaStore({
      storage: createMemoryStorage(),
      now: () => NOW,
      installListeners: false,
    });

    store.recordRun({
      mode: 'endless',
      score: 2400,
      foodsEaten: 10,
      maxCombo: 5,
      elapsedSec: 60,
      deaths: 1,
    });
    store.recordRun({
      mode: 'daily',
      score: 1200,
      foodsEaten: 6,
      maxCombo: 3,
      elapsedSec: 90,
    });
    store.recordRun({
      mode: 'endless',
      score: 1000,
      foodsEaten: 2,
      maxCombo: 1,
      elapsedSec: 10,
      deaths: 1,
    });

    expect(store.getState().save.stats).toMatchObject({
      games: 3,
      foods: 18,
      deaths: 2,
      endlessBest: 2400,
      dailyBest: 1200,
      totalPlaySec: 160,
    });
  });

  it('notifies subscribers and stops after dispose', () => {
    const store = createMetaStore({
      storage: createMemoryStorage(),
      now: () => NOW,
      installListeners: false,
    });
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });

    store.updateSettings({ muted: true });
    expect(calls).toBe(1);

    unsubscribe();
    store.updateSettings({ muted: false });
    expect(calls).toBe(1);

    store.dispose();
    store.updateSettings({ muted: true });
    expect(calls).toBe(1);
  });
});
