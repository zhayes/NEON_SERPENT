import { describe, expect, it } from 'vitest';
import { SFX_IDS, isSfxId, mapEventToSfx, soundMap } from '@/game/audio/sound-map';
import { POWER_UP_IDS } from '@/game/levels/schema';
import type { GameEvent } from '@/game/core/types';

const CELL = { x: 3, y: 4 };

describe('sound-map', () => {
  it('maps every food kind to its eat sound', () => {
    expect(
      soundMap({ type: 'food:eaten', kind: 'apple', cell: CELL, score: 10, combo: 1 }),
    ).toEqual(['eat']);
    expect(
      soundMap({ type: 'food:eaten', kind: 'golden', cell: CELL, score: 50, combo: 1 }),
    ).toEqual(['eat:golden']);
    expect(
      soundMap({ type: 'food:eaten', kind: 'prism', cell: CELL, score: 30, combo: 1 }),
    ).toEqual(['eat:prism']);
    expect(
      soundMap({ type: 'food:eaten', kind: 'fragment', cell: CELL, score: 5, combo: 1 }),
    ).toEqual(['eat']);
  });

  it('maps damage, death and shield events', () => {
    expect(soundMap({ type: 'snake:damaged', cause: 'wall', heartsLeft: 2 })).toEqual(['hit']);
    expect(soundMap({ type: 'snake:died', cause: 'obstacle' })).toEqual(['death']);
    expect(soundMap({ type: 'snake:shielded', cause: 'obstacle', heartsLeft: 2 })).toEqual([
      'powerup:shield-break',
    ]);
    expect(soundMap({ type: 'snake:respawned', cell: CELL, invulnUntilSec: 2 })).toEqual([]);
  });

  it('maps every power-up pickup to a distinct catalogue sound', () => {
    const heard = POWER_UP_IDS.map((id) => soundMap({ type: 'powerup:collected', id, cell: CELL }));

    expect(heard).toEqual([
      ['powerup:surge'],
      ['powerup:slow'],
      ['powerup:pickup'],
      ['powerup:phase'],
      ['powerup:trim'],
      ['powerup:shield'],
      ['powerup:multi'],
      ['powerup:blast'],
      ['powerup:lucky'],
    ]);
    expect(soundMap({ type: 'powerup:spawned', id: 'phase', cell: CELL })).toEqual([
      'powerup:spawn',
    ]);
    expect(soundMap({ type: 'powerup:expired', id: 'phase' })).toEqual([]);
    expect(soundMap({ type: 'powerup:ended', id: 'surge' })).toEqual(['powerup:ending']);
    expect(soundMap({ type: 'powerup:blast', center: CELL, removed: 3 })).toEqual([
      'powerup:blast',
    ]);
    expect(soundMap({ type: 'powerup:lucky', cells: [CELL] })).toEqual(['powerup:lucky']);
  });

  it('maps combo tiers, level completion and failure', () => {
    expect(soundMap({ type: 'combo:tier', combo: 3, multiplier: 2 })).toEqual(['combo:up']);
    expect(soundMap({ type: 'combo:tier', combo: 8, multiplier: 8 })).toEqual(['combo:max']);
    expect(soundMap({ type: 'level:complete', score: 900, timeSec: 30, stars: 3 })).toEqual([
      'level:complete',
      'star',
      'star',
      'star',
    ]);
    expect(soundMap({ type: 'level:failed', reason: 'hearts' })).toEqual(['level:failed']);
  });

  it('keeps every mapped id in the documented catalogue', () => {
    const events: GameEvent[] = [
      { type: 'food:eaten', kind: 'golden', cell: CELL, score: 50, combo: 2 },
      { type: 'snake:damaged', cause: 'wall', heartsLeft: 2 },
      { type: 'snake:died', cause: 'wall' },
      { type: 'snake:shielded', cause: 'obstacle', heartsLeft: 2 },
      { type: 'powerup:collected', id: 'shield', cell: CELL },
      { type: 'level:complete', score: 100, timeSec: 1, stars: 1 },
      { type: 'level:failed', reason: 'hearts' },
    ];

    for (const event of events) {
      for (const id of soundMap(event)) {
        expect(isSfxId(id)).toBe(true);
      }
    }

    expect(mapEventToSfx).toBe(soundMap);
    expect(new Set(SFX_IDS).size).toBe(SFX_IDS.length);
    expect(isSfxId('not-a-sound')).toBe(false);
  });
});
