import { describe, expect, it } from 'vitest';
import { calculateStars } from '@/game/systems/star-rating';

const BASE = {
  completed: true,
  timeSec: 40,
  parTimeSec: 40,
  damageTaken: 0,
} as const;

describe('calculateStars', () => {
  it('awards three stars for objective + par + flawless', () => {
    expect(calculateStars(BASE)).toEqual({
      stars: 3,
      metObjective: true,
      withinPar: true,
      flawless: true,
    });
  });

  it('treats completion exactly at par time as within par', () => {
    expect(calculateStars({ ...BASE, timeSec: 40 }).withinPar).toBe(true);
    expect(calculateStars({ ...BASE, timeSec: 40 }).stars).toBe(3);
  });

  it('drops the third star after taking exactly one hit', () => {
    const result = calculateStars({ ...BASE, damageTaken: 1 });

    expect(result.flawless).toBe(false);
    expect(result.stars).toBe(2);
  });

  it('drops the par bonus one tick over par', () => {
    const result = calculateStars({ ...BASE, timeSec: 40.01 });

    expect(result.withinPar).toBe(false);
    expect(result.stars).toBe(2);
  });

  it('awards one star when both bonus conditions fail', () => {
    const result = calculateStars({ ...BASE, timeSec: 60, damageTaken: 2 });

    expect(result.stars).toBe(1);
    expect(result.metObjective).toBe(true);
  });

  it('awards zero stars when the objective was not met', () => {
    expect(calculateStars({ ...BASE, completed: false, damageTaken: 0 }).stars).toBe(0);
  });

  it('uses the secondary collection target instead of par for survive levels', () => {
    const survive = {
      completed: true,
      timeSec: 60,
      parTimeSec: 30,
      damageTaken: 0,
      objectiveType: 'survive' as const,
      secondaryTarget: 8,
    };

    expect(calculateStars({ ...survive, foodsEaten: 8 }).stars).toBe(3);
    expect(calculateStars({ ...survive, foodsEaten: 7 }).stars).toBe(2);
  });

  it('treats a missing par time as meeting the time bonus', () => {
    const result = calculateStars({ completed: true, timeSec: 999, damageTaken: 0 });

    expect(result.withinPar).toBe(true);
    expect(result.stars).toBe(3);
  });
});
