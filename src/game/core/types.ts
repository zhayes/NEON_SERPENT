import type { RngSnapshot } from './rng';
import type { ModifierId, ObjectiveType, PowerUpId } from '../levels/schema';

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

/** A power-up token sitting on the board until picked up or expired. */
export interface PowerUpPickup {
  readonly id: number;
  readonly powerUpId: PowerUpId;
  readonly cell: Vec;
  readonly spawnedAtSec: number;
  readonly expiresAtSec: number;
}

/** HUD-facing view of one active timed effect (docs/05 §7). */
export interface ActivePowerUpTimer {
  readonly id: PowerUpId;
  readonly remainingSec: number;
  readonly durationSec: number;
}

export type PortalPairId = 'A' | 'B' | 'C' | 'D';

export interface ConveyorCell {
  readonly cell: Vec;
  readonly direction: Direction;
}

export interface PortalPair {
  readonly pair: PortalPairId;
  readonly a: Vec;
  readonly b: Vec;
}

export type MovingBlockAxis = 'horizontal' | 'vertical';

export interface MineHazard {
  readonly id: string;
  readonly cell: Vec;
}

/** A laser cycles warn → active → cooldown; only `active` damages. */
export interface LaserHazard {
  readonly id: string;
  readonly cells: readonly Vec[];
  readonly warnSec: number;
  readonly activeSec: number;
  readonly cooldownSec: number;
  readonly offsetSec: number;
}

export interface MovingBlockHazard {
  readonly id: string;
  readonly length: number;
  readonly from: Vec;
  readonly to: Vec;
  readonly axis: MovingBlockAxis;
  readonly periodSec: number;
}

/**
 * Moving walls are stateful because docs/06 §2.5 requires them to wait rather
 * than crush a snake in the target cell. `position` is the leading-edge offset
 * from `from` along `axis`; `direction` is +1 toward `to`, -1 back.
 */
export interface MovingBlockState extends MovingBlockHazard {
  position: number;
  direction: 1 | -1;
}

export interface HazardState {
  readonly walls: Vec[];
  readonly phaseWalls: Vec[];
  readonly conveyors: ConveyorCell[];
  readonly portals: PortalPair[];
  readonly mines: MineHazard[];
  readonly lasers: LaserHazard[];
  readonly movingBlocks: MovingBlockState[];
  portalCooldownUntilSec: number;
}

/** Timed player states shared by hazards and (later) power-ups. */
export interface EffectState {
  phaseUntilSec: number;
  shieldUntilSec: number;
  surgeUntilSec: number;
  slowUntilSec: number;
  magnetUntilSec: number;
  multiplierUntilSec: number;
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
  powerUps: PowerUpPickup[];
  combo: ComboState;
  score: number;
  hearts: number;
  speedTps: number;
  stats: SessionStats;
  objective: ObjectiveState;
  respawn: RespawnState | null;
  effects: EffectState;
  hazards: HazardState;
  /** Active level-wide modifiers, resolved from `LevelDef.modifiers`. */
  modifiers: readonly ModifierId[];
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
      readonly type: 'snake:shielded';
      readonly cause: DamageCause;
      readonly heartsLeft: number;
    }
  | {
      readonly type: 'powerup:spawned';
      readonly id: PowerUpId;
      readonly cell: Vec;
    }
  | {
      readonly type: 'powerup:collected';
      readonly id: PowerUpId;
      readonly cell: Vec;
    }
  | {
      readonly type: 'powerup:expired';
      readonly id: PowerUpId;
    }
  | {
      readonly type: 'powerup:ended';
      readonly id: PowerUpId;
    }
  | {
      readonly type: 'powerup:blast';
      readonly center: Vec;
      readonly removed: number;
    }
  | {
      readonly type: 'powerup:lucky';
      readonly cells: readonly Vec[];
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
  readonly powerUps: readonly PowerUpPickup[];
  readonly combo: Readonly<ComboState>;
  readonly stats: Readonly<SessionStats>;
  readonly objective: Readonly<ObjectiveState>;
  readonly effects: Readonly<EffectState>;
  readonly activePowerUps: readonly ActivePowerUpTimer[];
  readonly hazards: Readonly<HazardSnapshot>;
  readonly modifiers: readonly ModifierId[];
  readonly rng: RngSnapshot;
}

/** Deep-copied hazard view so renderer/debug consumers cannot mutate the engine. */
export interface HazardSnapshot {
  readonly walls: readonly Vec[];
  readonly phaseWalls: readonly Vec[];
  readonly conveyors: readonly ConveyorCell[];
  readonly portals: readonly PortalPair[];
  readonly mines: readonly MineHazard[];
  readonly lasers: readonly LaserHazard[];
  readonly movingBlocks: readonly MovingBlockState[];
  readonly portalCooldownUntilSec: number;
}
