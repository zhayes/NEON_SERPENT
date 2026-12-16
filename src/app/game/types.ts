import type { ActivePowerUpTimer, FailReason, GamePhase } from '@/game/core/types';

export interface EndlessRunStats {
  readonly score: number;
  readonly foodsEaten: number;
  readonly maxCombo: number;
  readonly elapsedSec: number;
  readonly speedTps: number;
}

/**
 * Snapshot handed to the result screen. `phase` tells whether the run ended by
 * completion or failure; `stars`/`failReason` come from the terminal event so
 * the screen never re-derives rules from partial state.
 */
export interface FinishedRunStats extends EndlessRunStats {
  readonly phase: Extract<GamePhase, 'complete' | 'failed'>;
  readonly stars: number;
  readonly failReason: FailReason | null;
  readonly hearts: number;
  readonly damageTaken: number;
  readonly baseScore: number;
  readonly comboScore: number;
  readonly damagePenalty: number;
  /** Optional meta-stat fields; older callers can omit them. */
  readonly goldenFoods?: number;
  readonly deaths?: number;
  readonly longestSnake?: number;
}

export interface EndlessRunSummary extends EndlessRunStats {
  readonly best: number;
  readonly isNewBest: boolean;
}

export interface GameHudState extends EndlessRunStats {
  readonly phase: GamePhase;
  /** Fixed logic ticks advanced; exposed on the screen for smoke-test assertions. */
  readonly tick: number;
  readonly combo: number;
  readonly multiplier: number;
  readonly comboRemainingSec: number;
  readonly hearts: number;
  /** Active timed power-ups, already clamped to the remaining seconds. */
  readonly powerUps: readonly ActivePowerUpTimer[];
}

/** Read-only primitive snapshot consumed by the debug overlay. */
export interface DebugStatsSnapshot {
  readonly fps: number;
  readonly tickMeanMs: number;
  readonly tickPeakMs: number;
  readonly snakeLength: number;
  readonly foodCount: number;
  readonly seed: string;
  readonly phase: GamePhase;
}
