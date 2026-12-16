/**
 * Pure GameEvent → sound-id mapping (docs/08 §6). This module deliberately
 * contains no browser API so the mapping can be unit-tested in Node; the
 * WebAudio implementation lives in `src/app/audio/` and consumes this table.
 */
import type { GameEvent } from '../core/types';
import type { PowerUpId } from '../levels/schema';

export const SFX_IDS = [
  'ui:hover',
  'ui:click',
  'ui:back',
  'countdown',
  'countdown:go',
  'eat',
  'eat:golden',
  'eat:prism',
  'combo:up',
  'combo:max',
  'powerup:spawn',
  'powerup:pickup',
  'powerup:surge',
  'powerup:slow',
  'powerup:phase',
  'powerup:shield',
  'powerup:shield-break',
  'powerup:blast',
  'powerup:trim',
  'powerup:multi',
  'powerup:ending',
  'powerup:lucky',
  'hit',
  'death',
  'portal:in',
  'portal:out',
  'laser:warn',
  'laser:on',
  'conveyor:on',
  'mine:close',
  'hunter:close',
  'rival:spawn',
  'echo:pass',
  'level:complete',
  'level:failed',
  'star',
  'record',
  'boss:hit',
  'boss:phase',
  'boss:defeat',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

const SFX_ID_SET: ReadonlySet<string> = new Set(SFX_IDS);

export function isSfxId(value: string): value is SfxId {
  return SFX_ID_SET.has(value);
}

const POWERUP_SOUND: Readonly<Record<PowerUpId, SfxId>> = {
  surge: 'powerup:surge',
  slow: 'powerup:slow',
  magnet: 'powerup:pickup',
  phase: 'powerup:phase',
  trim: 'powerup:trim',
  shield: 'powerup:shield',
  multiplier: 'powerup:multi',
  blast: 'powerup:blast',
  lucky: 'powerup:lucky',
};

/**
 * docs/08 §6 mapping table. Unknown/future events return an empty list so the
 * audio shell never has to branch on event shape.
 */
export function soundMap(event: GameEvent): SfxId[] {
  switch (event.type) {
    case 'food:eaten':
      if (event.kind === 'golden') {
        return ['eat:golden'];
      }

      if (event.kind === 'prism') {
        return ['eat:prism'];
      }

      return ['eat'];
    case 'snake:damaged':
      return ['hit'];
    case 'snake:died':
      return ['death'];
    case 'snake:shielded':
      return ['powerup:shield-break'];
    case 'snake:respawned':
      return [];
    case 'powerup:spawned':
      return ['powerup:spawn'];
    case 'powerup:collected':
      return [POWERUP_SOUND[event.id]];
    case 'powerup:expired':
      return [];
    case 'powerup:ended':
      return ['powerup:ending'];
    case 'powerup:blast':
      return ['powerup:blast'];
    case 'powerup:lucky':
      return ['powerup:lucky'];
    case 'combo:tier':
      return event.combo >= 8 ? ['combo:max'] : ['combo:up'];
    case 'level:complete': {
      const stars = Math.max(0, Math.min(3, Math.trunc(event.stars)));

      return ['level:complete', ...Array.from({ length: stars }, () => 'star' as const)];
    }
    case 'level:failed':
      return ['level:failed'];
    default:
      return [];
  }
}

/** Naming alias kept for callers that prefer an explicit verb. */
export const mapEventToSfx = soundMap;
