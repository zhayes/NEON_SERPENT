import type { RngSnapshot } from './rng';
import type { ObjectiveType } from '../levels/schema';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Vec {
  readonly x: number;
  readonly y: number;
}

export interface BoardSize {
  readonly cols: number;
  readonly rows: number;
}

export type GameMode = 'campaign' | 'endless' | 'daily';

export type GamePhase = 'intro' | 'playing' | 'paused' | 'complete' | 'failed';

export type FoodKind = 'apple' | 'golden' | 'prism' | 'fragment' | 'energy';

export interface Food {
  readonly id: number;
  readonly kind: FoodKind;
  readonly cell: Vec;
  readonly spawnedAtSec: number;
  readonly expiresAtSec: number | null;
}

export interface Snake {
  cells: Vec[];
  direction: Direction;
  growth: number;
  alive: boolean;
  invulnUntilSec: number;
}

export interface ComboState {
  combo: number;
  multiplier: number;
  remainingSec: number;
  maxCombo: number;
}

export interface SessionStats {
  foodsEaten: number;
  goldenFoodsEaten: number;
  maxCombo: number;
  elapsedSec: number;
  deaths: number;
  /** Heart losses this session; star rating's "flawless" input. */
  damageTaken: number;
  /** Gross food value before the combo multiplier; settlement row 1. */
  baseScore: number;
  /** Extra points earned by combo multipliers; settlement row 2. */
  comboScore: number;
  /** Points actually removed by damage, so base + combo - penalty = score. */
  damagePenalty: number;
}

export type DamageCause = 'wall' | 'self' | 'obstacle' | 'enemy' | 'boss';

export type FailReason = 'hearts' | 'timeout' | 'race' | 'boss' | 'board-full';

/**
 * Runtime progress for one declarative objective. `current` is the raw counter
 * (HUD code clamps it for display); `completed` latches once the target is met
 * so a later score penalty cannot un-complete the level.
 */
export interface ObjectiveProgress {
  readonly type: ObjectiveType;
  readonly target: number;
  readonly current: number;
  readonly completed: boolean;
}

export interface ObjectiveState {
  readonly progress: readonly ObjectiveProgress[];
  /** Seconds observed by the objective system; authoritative for survive/timeout. */
  readonly elapsedSec: number;
  /** Primary objective (index 0) met. Level completion is latched. */
  readonly completed: boolean;
  readonly failed: boolean;
  readonly failureReason: FailReason | null;
}

export interface RespawnState {
  remainingSec: number;
}

export interface GameState {
  tick: number;
  timeSec: number;
  phase: GamePhase;
  mode: GameMode;
  board: BoardSize;
  snake: Snake;
  foods: Food[];
  combo: ComboState;
  score: number;
  hearts: number;
  speedTps: number;
  stats: SessionStats;
  objective: ObjectiveState;
  respawn: RespawnState | null;
  rng: RngSnapshot;
  events: GameEvent[];
}

export type GameEvent =
  | {
      readonly type: 'food:eaten';
      readonly kind: FoodKind;
      readonly cell: Vec;
      readonly score: number;
      readonly combo: number;
    }
  | {
      readonly type: 'snake:damaged';
      readonly cause: DamageCause;
      readonly heartsLeft: number;
    }
  | {
      readonly type: 'snake:died';
      readonly cause: DamageCause;
    }
  | {
      readonly type: 'snake:respawned';
      readonly cell: Vec;
      readonly invulnUntilSec: number;
    }
  | {
      readonly type: 'combo:tier';
      readonly combo: number;
      readonly multiplier: number;
    }
  | {
      readonly type: 'level:complete';
      readonly score: number;
      readonly timeSec: number;
      readonly stars: number;
    }
  | {
      readonly type: 'level:failed';
      readonly reason: FailReason;
    };

export interface GameSnapshot {
  readonly tick: number;
  readonly timeSec: number;
  readonly phase: GamePhase;
  readonly mode: GameMode;
  readonly board: BoardSize;
  readonly score: number;
  readonly hearts: number;
  readonly speedTps: number;
  readonly snake: {
    readonly cells: readonly Vec[];
    readonly direction: Direction;
    readonly growth: number;
    readonly alive: boolean;
    readonly invulnUntilSec: number;
  };
  readonly foods: readonly Food[];
  readonly combo: Readonly<ComboState>;
  readonly stats: Readonly<SessionStats>;
  readonly objective: Readonly<ObjectiveState>;
  readonly rng: RngSnapshot;
}
