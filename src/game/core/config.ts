/**
 * Central tuning table. Every value here mirrors docs/03-core-gameplay.md §9;
 * systems should never hard-code gameplay numbers of their own.
 */
import type { FoodKind } from './types';
import type { PowerUpId } from '../levels/schema';

export const BOARD_COLS = 24;
export const BOARD_ROWS = 18;
export const CELL_PX = 40;

export const START_LENGTH = 4;
export const MAX_LENGTH = 120;
export const MAX_SPEED_TPS = 20;
export const MIN_SPEED_TPS = 2;
export const INPUT_BUFFER_SIZE = 2;

/** docs/02 §8: a touch swipe must travel at least 24 CSS px to become a turn. */
export const TOUCH_SWIPE_THRESHOLD_PX = 24;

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

/**
 * docs/05 §2: the single power-up catalogue (duration, weight, colour, icon).
 * `durationSec` is null for instant effects; weights are normalised at draw
 * time so level whitelists do not need to re-balance.
 */
export type PowerUpShape =
  | 'chevrons'
  | 'hourglass'
  | 'magnet'
  | 'ghost'
  | 'scissors'
  | 'hexagon'
  | 'star'
  | 'burst'
  | 'clover';

export interface PowerUpConfig {
  readonly id: PowerUpId;
  readonly name: string;
  readonly nameEn: string;
  readonly durationSec: number | null;
  readonly weight: number;
  readonly color: string;
  /** Colour-blind fallback printed inside the HUD icon (docs/05 §7). */
  readonly shortLabel: string;
  readonly shape: PowerUpShape;
}

export const POWERUPS: Readonly<Record<PowerUpId, PowerUpConfig>> = {
  surge: {
    id: 'surge',
    name: '加速',
    nameEn: 'Surge',
    durationSec: 6,
    weight: 10,
    color: '#FFC94A',
    shortLabel: 'S',
    shape: 'chevrons',
  },
  slow: {
    id: 'slow',
    name: '减速',
    nameEn: 'Slow',
    durationSec: 6,
    weight: 14,
    color: '#38F2FF',
    shortLabel: 'SL',
    shape: 'hourglass',
  },
  magnet: {
    id: 'magnet',
    name: '磁铁',
    nameEn: 'Magnet',
    durationSec: 8,
    weight: 13,
    color: '#FF3DBE',
    shortLabel: 'M',
    shape: 'magnet',
  },
  phase: {
    id: 'phase',
    name: '相位',
    nameEn: 'Phase',
    durationSec: 5,
    weight: 12,
    color: '#9B6BFF',
    shortLabel: 'P',
    shape: 'ghost',
  },
  trim: {
    id: 'trim',
    name: '剪断',
    nameEn: 'Trim',
    durationSec: null,
    weight: 8,
    color: '#B8FF4A',
    shortLabel: 'T',
    shape: 'scissors',
  },
  shield: {
    id: 'shield',
    name: '护盾',
    nameEn: 'Shield',
    durationSec: 45,
    weight: 16,
    color: '#E8F1FF',
    shortLabel: 'SH',
    shape: 'hexagon',
  },
  multiplier: {
    id: 'multiplier',
    name: '倍率',
    nameEn: 'Multiplier',
    durationSec: 10,
    weight: 12,
    color: '#FF5C7A',
    shortLabel: '×2',
    shape: 'star',
  },
  blast: {
    id: 'blast',
    name: '爆破',
    nameEn: 'Blast',
    durationSec: null,
    weight: 8,
    color: '#FF3355',
    shortLabel: 'B',
    shape: 'burst',
  },
  lucky: {
    id: 'lucky',
    name: '幸运',
    nameEn: 'Lucky',
    durationSec: null,
    weight: 5,
    color: '#7CFFB2',
    shortLabel: 'L',
    shape: 'clover',
  },
};

export const POWERUP_SURGE_FACTOR = 1.4;
export const POWERUP_SLOW_FACTOR = 0.65;
export const POWERUP_MULTIPLIER_FACTOR = 2;
export const POWERUP_MULTIPLIER_MAX = 16;

export const POWERUP_LIFETIME_SEC = 12;
export const POWERUP_FADE_SEC = 3;
export const POWERUP_MAX_ON_BOARD = 2;
export const POWERUP_MIN_DIST_HEAD = 3;
export const POWERUP_FRONT_CLEARANCE = 2;
export const POWERUP_MIN_DIST_OTHER = 3;
export const POWERUP_FIRST_MIN_SEC = 8;
export const POWERUP_FIRST_MAX_SEC = 12;
export const POWERUP_INTERVAL_MIN_SEC = 12;
export const POWERUP_INTERVAL_MAX_SEC = 18;
export const POWERUP_SPAWN_MISS_LIMIT = 3;

export const MAGNET_RADIUS = 4;
export const MAGNET_PULL_INTERVAL_SEC = 0.25;
/** Safety cap when a whole tick's worth of pull intervals is processed at once. */
export const MAGNET_MAX_PULLS_PER_TICK = 8;

export const TRIM_REMOVE_CELLS = 4;
export const TRIM_MIN_LENGTH = 3;
export const TRIM_SCORE = 100;

export const LUCKY_FOOD_COUNT = 5;
export const LUCKY_FOOD_MIN_DIST = 2;
export const LUCKY_FOOD_MAX_DIST = 4;
export const LUCKY_FOOD_CAP = 8;
