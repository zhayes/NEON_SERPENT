/**
 * Star rating is a pure calculation over a finished run. All tunable
 * thresholds live in config.ts or the LevelDef (par time / secondary target);
 * this module only encodes the documented 1/2/3-star relationship.
 *
 * ★   = objective met
 * ★★  = objective met + one bonus (within par, or no damage)
 * ★★★ = objective met + within par + no damage
 *
 * Survive levels replace the par-time bonus with "collect >= secondaryTarget",
 * as described in docs/04 §2 and docs/03 §4.3.
 */
import { FLAWLESS_MAX_DAMAGE, MAX_STARS } from '../core/config';
import type { ObjectiveType } from '../levels/schema';

export type StarCount = 0 | 1 | 2 | 3;

export interface StarRatingInput {
  readonly completed: boolean;
  readonly timeSec: number;
  /** Optional: levels without a par time treat the time bonus as met. */
  readonly parTimeSec?: number;
  /** Number of damage events taken during the run (0 = flawless). */
  readonly damageTaken: number;
  /** Primary objective type; survive uses the secondary collection target. */
  readonly objectiveType?: ObjectiveType;
  readonly foodsEaten?: number;
  readonly secondaryTarget?: number;
}

export interface StarRatingResult {
  readonly stars: StarCount;
  readonly metObjective: boolean;
  readonly withinPar: boolean;
  readonly flawless: boolean;
}

function isWithinPar(input: StarRatingInput): boolean {
  if (input.objectiveType === 'survive' && input.secondaryTarget !== undefined) {
    return (input.foodsEaten ?? 0) >= input.secondaryTarget;
  }

  if (input.parTimeSec === undefined) {
    return true;
  }

  // Exactly par counts as "within" par; the boundary must stay inclusive.
  return Math.max(0, input.timeSec) <= input.parTimeSec;
}

/** Rating for a completed run. An incomplete run always yields zero stars. */
export function calculateStars(input: StarRatingInput): StarRatingResult {
  const metObjective = input.completed;
  const withinPar = isWithinPar(input);
  const flawless = Math.max(0, Math.floor(input.damageTaken)) <= FLAWLESS_MAX_DAMAGE;

  if (!metObjective) {
    return { stars: 0, metObjective, withinPar, flawless };
  }

  const bonusCount = (withinPar ? 1 : 0) + (flawless ? 1 : 0);
  const stars = Math.min(MAX_STARS, 1 + bonusCount) as StarCount;

  return { stars, metObjective, withinPar, flawless };
}
