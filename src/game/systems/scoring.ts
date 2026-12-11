import {
  DAMAGE_SCORE_PENALTY,
  FOOD_SCORES,
  SETTLEMENT_HEART_BONUS,
  SURVIVAL_POINTS_PER_SEC,
} from '../core/config';
import type { FoodKind } from '../core/types';

export function foodScore(kind: FoodKind, multiplier: number): number {
  return FOOD_SCORES[kind] * Math.max(1, Math.floor(multiplier));
}

export function applyDamagePenalty(score: number): number {
  return Math.max(0, Math.floor(score) - DAMAGE_SCORE_PENALTY);
}

export function settlementBonus(hearts: number): number {
  return Math.max(0, Math.floor(hearts)) * SETTLEMENT_HEART_BONUS;
}

export function survivalScore(seconds: number): number {
  return Math.max(0, Math.floor(seconds)) * SURVIVAL_POINTS_PER_SEC;
}
