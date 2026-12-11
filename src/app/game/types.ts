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
  readonly combo: number;
  readonly multiplier: number;
  readonly comboRemainingSec: number;
  readonly hearts: number;
}