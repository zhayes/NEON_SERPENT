import { describe, expect, it } from 'vitest';
import { COMBO_MAX_MULT, COMBO_WINDOW_SEC } from '@/game/core/config';
import { createCombo, registerFood, resetCombo, tickCombo } from '@/game/systems/combo-system';

describe('combo system', () => {
  it('starts the first food at 1x', () => {
    const combo = registerFood(createCombo());

    expect(combo.combo).toBe(1);
    expect(combo.multiplier).toBe(1);
    expect(combo.remainingSec).toBe(COMBO_WINDOW_SEC);
  });

  it('increments the multiplier while the window is open', () => {
    let combo = createCombo();

    combo = registerFood(combo);
    combo = tickCombo(combo, 1);
    combo = registerFood(combo);
    combo = tickCombo(combo, 1);
    combo = registerFood(combo);

    expect(combo.combo).toBe(3);
    expect(combo.multiplier).toBe(3);
  });

  it('caps the multiplier at 8 but keeps counting the combo', () => {
    let combo = createCombo();

    for (let index = 0; index < COMBO_MAX_MULT + 3; index += 1) {
      combo = registerFood(combo);
    }

    expect(combo.combo).toBe(COMBO_MAX_MULT + 3);
    expect(combo.multiplier).toBe(COMBO_MAX_MULT);
    expect(combo.maxCombo).toBe(COMBO_MAX_MULT + 3);
  });

  it('resets to 1x after the window expires', () => {
    let combo = registerFood(createCombo());
    combo = registerFood(combo);
    combo = tickCombo(combo, COMBO_WINDOW_SEC + 0.01);

    expect(combo.combo).toBe(0);
    expect(combo.multiplier).toBe(1);

    combo = registerFood(combo);
    expect(combo.combo).toBe(1);
    expect(combo.multiplier).toBe(1);
  });

  it('clears the combo on damage', () => {
    const combo = registerFood(registerFood(createCombo()));
    const reset = resetCombo(combo);

    expect(reset.combo).toBe(0);
    expect(reset.multiplier).toBe(1);
    expect(reset.remainingSec).toBe(0);
    expect(reset.maxCombo).toBe(2);
  });
});
