import { describe, expect, it } from 'vitest';
import { DAMAGE_SCORE_PENALTY } from '@/game/core/config';
import { applyDamagePenalty, foodScore, settlementBonus } from '@/game/systems/scoring';

describe('scoring', () => {
  it('applies the combo multiplier to food values', () => {
    expect(foodScore('apple', 1)).toBe(10);
    expect(foodScore('apple', 3)).toBe(30);
    expect(foodScore('golden', 2)).toBe(100);
    expect(foodScore('prism', 8)).toBe(240);
    expect(foodScore('fragment', 4)).toBe(20);
  });

  it('never applies a multiplier below 1', () => {
    expect(foodScore('apple', 0)).toBe(10);
    expect(foodScore('apple', -2)).toBe(10);
  });

  it('subtracts damage but clamps score at zero', () => {
    expect(applyDamagePenalty(100)).toBe(100 - DAMAGE_SCORE_PENALTY);
    expect(applyDamagePenalty(10)).toBe(0);
  });

  it('settles hearts as a bonus for campaign scoring', () => {
    expect(settlementBonus(0)).toBe(0);
    expect(settlementBonus(3)).toBe(750);
  });
});
