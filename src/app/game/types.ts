import type { GamePhase } from '@/game/core/types';

export interface EndlessRunStats {
  readonly score: number;
  readonly foodsEaten: number;
  readonly maxCombo: number;
  readonly elapsedSec: number;
  readonly speedTps: number;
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
