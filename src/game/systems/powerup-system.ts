/**
 * Pure power-up rules (docs/05). No DOM, React or wall-clock access: every
 * duration is compared against the engine's fixed `timeSec`, and weighted
 * draws go through the injected `Rng`.
 */
import {
  MAGNET_PULL_INTERVAL_SEC,
  MAGNET_RADIUS,
  MAX_SPEED_TPS,
  MIN_SPEED_TPS,
  POWERUPS,
  POWERUP_LIFETIME_SEC,
  POWERUP_MAX_ON_BOARD,
  POWERUP_MIN_DIST_HEAD,
  POWERUP_MULTIPLIER_FACTOR,
  POWERUP_MULTIPLIER_MAX,
  POWERUP_SLOW_FACTOR,
  POWERUP_SURGE_FACTOR,
} from '../core/config';
import { manhattan, sameCell } from '../core/grid';
import type { Rng } from '../core/rng';
import type { ActivePowerUpTimer, EffectState, Food, PowerUpPickup, Vec } from '../core/types';
import { POWER_UP_IDS, type PowerUpId } from '../levels/schema';

export const INSTANT_POWER_UPS: readonly PowerUpId[] = ['trim', 'blast', 'lucky'];

export function isTimedPowerUp(id: PowerUpId): boolean {
  return POWERUPS[id].durationSec !== null;
}

export function effectUntilSec(effects: EffectState, id: PowerUpId): number {
  switch (id) {
    case 'surge':
      return effects.surgeUntilSec;
    case 'slow':
      return effects.slowUntilSec;
    case 'magnet':
      return effects.magnetUntilSec;
    case 'phase':
      return effects.phaseUntilSec;
    case 'shield':
      return effects.shieldUntilSec;
    case 'multiplier':
      return effects.multiplierUntilSec;
    case 'trim':
    case 'blast':
    case 'lucky':
      return 0;
  }
}

export function setEffectUntilSec(effects: EffectState, id: PowerUpId, untilSec: number): void {
  switch (id) {
    case 'surge':
      effects.surgeUntilSec = untilSec;
      return;
    case 'slow':
      effects.slowUntilSec = untilSec;
      return;
    case 'magnet':
      effects.magnetUntilSec = untilSec;
      return;
    case 'phase':
      effects.phaseUntilSec = untilSec;
      return;
    case 'shield':
      effects.shieldUntilSec = untilSec;
      return;
    case 'multiplier':
      effects.multiplierUntilSec = untilSec;
      return;
    case 'trim':
    case 'blast':
    case 'lucky':
      return;
  }
}

/**
 * Docs/05 §5.1: timed pickups refresh to the full duration, they never stack
 * extra seconds. The caller owns messages/events so this stays a pure rule.
 */
export function activateTimedPowerUp(
  effects: EffectState,
  id: PowerUpId,
  timeSec: number,
): boolean {
  const duration = POWERUPS[id].durationSec;

  if (duration === null) {
    return false;
  }

  setEffectUntilSec(effects, id, timeSec + duration);
  return true;
}

/** Clears elapsed timers and returns only the ones that actually ended now. */
export function expireTimedPowerUps(effects: EffectState, timeSec: number): PowerUpId[] {
  const ended: PowerUpId[] = [];

  for (const id of POWER_UP_IDS) {
    const until = effectUntilSec(effects, id);

    if (until > 0 && timeSec >= until) {
      setEffectUntilSec(effects, id, 0);
      ended.push(id);
    }
  }

  return ended;
}

export function activePowerUpTimers(effects: EffectState, timeSec: number): ActivePowerUpTimer[] {
  const timers: ActivePowerUpTimer[] = [];

  for (const id of POWER_UP_IDS) {
    const durationSec = POWERUPS[id].durationSec;

    if (durationSec === null) {
      continue;
    }

    const remainingSec = effectUntilSec(effects, id) - timeSec;

    if (remainingSec > 0) {
      timers.push({ id, remainingSec, durationSec });
    }
  }

  return timers;
}

/** docs/05 §3.7: multiplier doubles the combo multiplier but never exceeds 16. */
export function effectiveComboMultiplier(
  comboMultiplier: number,
  effects: EffectState,
  timeSec: number,
): number {
  const powered = timeSec < effects.multiplierUntilSec;
  const raw = comboMultiplier * (powered ? POWERUP_MULTIPLIER_FACTOR : 1);
  return Math.min(raw, POWERUP_MULTIPLIER_MAX);
}

/** docs/05 §5.3: surge/slow multiply after the base+ramp value and clamp. */
export function effectiveSpeedTps(baseTps: number, effects: EffectState, timeSec: number): number {
  const surge = timeSec < effects.surgeUntilSec ? POWERUP_SURGE_FACTOR : 1;
  const slow = timeSec < effects.slowUntilSec ? POWERUP_SLOW_FACTOR : 1;

  return Math.min(MAX_SPEED_TPS, Math.max(MIN_SPEED_TPS, baseTps * surge * slow));
}

export function resolvePowerUpWhitelist(
  available: readonly PowerUpId[] | 'none' | 'all' | undefined,
): PowerUpId[] {
  if (!available || available === 'none') {
    return [];
  }

  if (available === 'all') {
    return [...POWER_UP_IDS];
  }

  return POWER_UP_IDS.filter((id) => available.includes(id));
}

/** Weighted draw from a whitelist; missing/zero weights are ignored safely. */
export function pickWeightedPowerUp(ids: readonly PowerUpId[], rng: Rng): PowerUpId | null {
  const weighted = ids
    .map((id) => ({ id, weight: POWERUPS[id].weight }))
    .filter((entry) => entry.weight > 0);

  if (weighted.length === 0) {
    return null;
  }

  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = rng.next() * total;

  for (const entry of weighted) {
    roll -= entry.weight;

    if (roll < 0) {
      return entry.id;
    }
  }

  return weighted[weighted.length - 1]?.id ?? null;
}

export function createPowerUpPickup(
  id: number,
  powerUpId: PowerUpId,
  cell: Vec,
  nowSec: number,
): PowerUpPickup {
  return {
    id,
    powerUpId,
    cell: { x: cell.x, y: cell.y },
    spawnedAtSec: nowSec,
    expiresAtSec: nowSec + POWERUP_LIFETIME_SEC,
  };
}

export function isPowerUpExpired(pickup: PowerUpPickup, nowSec: number): boolean {
  return nowSec >= pickup.expiresAtSec;
}

export function findPowerUpAt(
  pickups: readonly PowerUpPickup[],
  cell: Vec,
): PowerUpPickup | undefined {
  return pickups.find((pickup) => sameCell(pickup.cell, cell));
}

export function isPowerUpCellFree(
  board: { readonly cols: number; readonly rows: number },
  pickups: readonly PowerUpPickup[],
  occupied: readonly Vec[],
  cell: Vec,
): boolean {
  return (
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < board.cols &&
    cell.y < board.rows &&
    !occupied.some((entry) => sameCell(entry, cell)) &&
    !pickups.some((pickup) => sameCell(pickup.cell, cell))
  );
}

/** Magnet only attracts real food, never fragments or the pickups themselves. */
export function isMagnetTarget(food: Food): boolean {
  return food.kind !== 'fragment';
}

export function magnetTargets(
  foods: readonly Food[],
  head: Vec,
  radius: number = MAGNET_RADIUS,
): Food[] {
  return foods
    .filter((food) => isMagnetTarget(food) && manhattan(food.cell, head) <= radius)
    .sort((a, b) => manhattan(a.cell, head) - manhattan(b.cell, head) || a.id - b.id);
}

/**
 * One cardinal step toward the head. The dominant axis is tried first and the
 * other axis second, so a wall on one side does not freeze the food. The caller
 * validates that the destination is free.
 */
export function magnetStepCandidates(food: Food, head: Vec): Vec[] {
  const dx = Math.sign(head.x - food.cell.x);
  const dy = Math.sign(head.y - food.cell.y);
  const horizontal = { x: food.cell.x + dx, y: food.cell.y };
  const vertical = { x: food.cell.x, y: food.cell.y + dy };
  const candidates: Vec[] = [];

  if (Math.abs(head.x - food.cell.x) >= Math.abs(head.y - food.cell.y)) {
    if (dx !== 0) {
      candidates.push(horizontal);
    }

    if (dy !== 0) {
      candidates.push(vertical);
    }
  } else {
    if (dy !== 0) {
      candidates.push(vertical);
    }

    if (dx !== 0) {
      candidates.push(horizontal);
    }
  }

  return candidates;
}

export const POWERUP_RULES = {
  lifetimeSec: POWERUP_LIFETIME_SEC,
  maxOnBoard: POWERUP_MAX_ON_BOARD,
  minDistanceHead: POWERUP_MIN_DIST_HEAD,
  magnetRadius: MAGNET_RADIUS,
  magnetPullSec: MAGNET_PULL_INTERVAL_SEC,
} as const;
