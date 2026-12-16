/**
 * Central tuning table. Every value here mirrors docs/03-core-gameplay.md §9;
 * systems should never hard-code gameplay numbers of their own.
 */
import type { FoodKind } from './types';

export const BOARD_COLS = 24;
export const BOARD_ROWS = 18;
export const CELL_PX = 40;

export const START_LENGTH = 4;
export const MAX_LENGTH = 120;
export const MAX_SPEED_TPS = 20;
export const MIN_SPEED_TPS = 2;
export const INPUT_BUFFER_SIZE = 2;

export const COMBO_WINDOW_SEC = 4.5;
export const COMBO_MAX_MULT = 8;

/**
 * Star rating: ★ = objective met, ★★ = one bonus condition (par time or
 * flawless), ★★★ = objective met + par time + flawless. See docs/03 §4.3.
 */
export const MAX_STARS = 3;
export const FLAWLESS_MAX_DAMAGE = 0;

export const INVULN_AFTER_RESPAWN_SEC = 2.0;
export const INVULN_AFTER_SHIELD_SEC = 1.0;

/** docs/06 §2.4: laser warn 0.75s → active 1.5s → cooldown 2.0s. */
export const LASER_WARN_SEC = 0.75;
export const LASER_ACTIVE_SEC = 1.5;
export const LASER_COOLDOWN_SEC = 2.0;

/** docs/06 §2.5: 3-cell wall, 6s round trip, 0.5s turn warning. */
export const MOVING_BLOCK_LENGTH = 3;
export const MOVING_BLOCK_PERIOD_SEC = 6.0;
export const MOVING_BLOCK_WARN_SEC = 0.5;

/** docs/06 §2.7: portal cooldown prevents ping-ponging between endpoints. */
export const PORTAL_COOLDOWN_SEC = 0.3;

/** docs/05 §3.4/3.8: timed phase and shield, blast radius. */
export const PHASE_DURATION_SEC = 5.0;
export const SHIELD_DURATION_SEC = 45.0;
export const BLAST_RADIUS = 3;

/** docs/06 §2.10: darkness reveals only a 4-cell radius around the head. */
export const DARKNESS_RADIUS_CELLS = 4;
export const DARKNESS_ALPHA = 0.94;
export const DARKNESS_EDGE_FEATHER_CELLS = 1.1;

/** docs/06 §6.1/8: fair spawn + same-screen caps. */
export const HAZARD_MIN_SPAWN_DISTANCE = 3;
export const HAZARD_FRONT_CLEARANCE = 2;
export const MAX_MINES_PER_BOARD = 12;
export const MAX_MOVING_BLOCKS = 6;
export const MAX_LASERS = 6;
export const DAMAGE_SCORE_PENALTY = 25;
export const SURVIVAL_POINTS_PER_SEC = 2;
export const SETTLEMENT_HEART_BONUS = 250;
/** docs/03 §4.2: +5 per second under par, +500 for a flawless clear. */
export const PAR_TIME_BONUS_PER_SEC = 5;
export const FLAWLESS_BONUS = 500;
export const RESPAWN_DELAY_SEC = 0.35;
export const RESPAWN_LENGTH = 4;

export const GOLDEN_LIFETIME_SEC = 10;
export const PRISM_LIFETIME_SEC = 8;
export const FRAGMENT_LIFETIME_SEC = 6;
export const GOLDEN_EVERY_FOODS = 6;
export const PRISM_EVERY_FOODS = 10;

export const FOOD_MIN_DIST_HEAD = 3;
export const FOOD_MIN_DIST_RARE = 4;

export const DEFAULT_SPEED_TPS = 5;
export const ENDLESS_SPEED_STEP = 0.15;
export const ENDLESS_FOODS_PER_STEP = 5;
export const ENDLESS_SPEED_CAP = 14;
export const ENDLESS_APPLE_COUNT = 2;
export const ENDLESS_GOLDEN_EVERY_FOODS = 8;

export const CAMPAIGN_HEARTS = 3;
export const ENDLESS_HEARTS = 1;

export const FRAGMENT_DROP_MAX = 3;

export const FOOD_SCORES: Readonly<Record<FoodKind, number>> = {
  apple: 10,
  golden: 50,
  prism: 30,
  fragment: 5,
  energy: 0,
};

export const FOOD_GROWTH: Readonly<Record<FoodKind, number>> = {
  apple: 1,
  golden: 2,
  prism: 3,
  fragment: 0,
  energy: 0,
};

export const FOOD_LIFETIMES: Readonly<Record<FoodKind, number | null>> = {
  apple: null,
  golden: GOLDEN_LIFETIME_SEC,
  prism: PRISM_LIFETIME_SEC,
  fragment: FRAGMENT_LIFETIME_SEC,
  energy: 12,
};

/** Safety cap for the optional fixed-step accumulator helper. */
export const MAX_TICKS_PER_ADVANCE = 1000;
