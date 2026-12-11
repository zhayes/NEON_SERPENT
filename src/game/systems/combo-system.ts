import { COMBO_MAX_MULT, COMBO_WINDOW_SEC } from '../core/config';
import type { ComboState } from '../core/types';

export function createCombo(): ComboState {
  return {
    combo: 0,
    multiplier: 1,
    remainingSec: 0,
    maxCombo: 0,
  };
}

export function comboMultiplier(combo: number): number {
  return Math.min(Math.max(combo, 1), COMBO_MAX_MULT);
}

export function tickCombo(combo: ComboState, deltaSec: number): ComboState {
  if (combo.combo === 0) {
    return combo;
  }

  const remainingSec = Math.max(0, combo.remainingSec - Math.max(0, deltaSec));

  if (remainingSec === 0) {
    return {
      ...combo,
      combo: 0,
      multiplier: 1,
      remainingSec: 0,
    };
  }

  return { ...combo, remainingSec };
}

export function registerFood(combo: ComboState): ComboState {
  const nextCombo = (combo.remainingSec > 0 ? combo.combo : 0) + 1;
  const multiplier = comboMultiplier(nextCombo);

  return {
    combo: nextCombo,
    multiplier,
    remainingSec: COMBO_WINDOW_SEC,
    maxCombo: Math.max(combo.maxCombo, nextCombo),
  };
}

export function resetCombo(combo: ComboState): ComboState {
  return {
    ...combo,
    combo: 0,
    multiplier: 1,
    remainingSec: 0,
  };
}
