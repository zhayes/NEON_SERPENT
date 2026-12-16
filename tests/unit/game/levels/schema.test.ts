import { describe, expect, it } from 'vitest';
import {
  OBJECTIVE_TYPES,
  POWER_UP_IDS,
  levelDefSchema,
  objectiveSchema,
  primaryObjective,
  type LevelDefInput,
} from '@/game/levels/schema';

const ASCII_ROWS = ['#########', '#.......#', '#...P...#', '#.......#', '#########'];

const VALID_INPUT: LevelDefInput = {
  id: '1-1',
  chapter: 1,
  index: 1,
  name: '初次连接',
  nameEn: 'First Contact',
  ascii: ASCII_ROWS,
  objectives: [{ type: 'collect', target: 5 }],
  parTimeSec: 40,
  speed: { base: 5 },
};

describe('levelDefSchema', () => {
  it('parses a valid level and applies documented defaults', () => {
    const parsed = levelDefSchema.parse(VALID_INPUT);

    expect(parsed.id).toBe('1-1');
    expect(parsed.hearts).toBe(3);
    expect(parsed.food).toEqual({ normalOnBoard: 1 });
    expect(parsed.availablePowerUps).toBe('none');
    expect(parsed.hazardLayout).toEqual({ mines: 0, movingBlocks: 0 });
    expect(parsed.ascii).toEqual(ASCII_ROWS);
  });

  it('normalises a multiline ASCII string to rows', () => {
    const parsed = levelDefSchema.parse({ ...VALID_INPUT, ascii: ASCII_ROWS.join('\n') });

    expect(parsed.ascii).toEqual(ASCII_ROWS);
  });

  it('drops a trailing newline instead of treating it as an empty row', () => {
    const parsed = levelDefSchema.parse({
      ...VALID_INPUT,
      ascii: `${ASCII_ROWS.join('\r\n')}\r\n`,
    });

    expect(parsed.ascii).toEqual(ASCII_ROWS);
  });

  it.each(OBJECTIVE_TYPES)('accepts the "%s" objective type', (type) => {
    const parsed = objectiveSchema.parse({ type, target: 3 });

    expect(parsed).toEqual({ type, target: 3 });
  });

  it('accepts every power-up id in a whitelist', () => {
    const parsed = levelDefSchema.parse({
      ...VALID_INPUT,
      availablePowerUps: [...POWER_UP_IDS],
    });

    expect(parsed.availablePowerUps).toEqual([...POWER_UP_IDS]);
  });

  it('accepts the "all" and "none" power-up shorthands', () => {
    expect(
      levelDefSchema.parse({ ...VALID_INPUT, availablePowerUps: 'all' }).availablePowerUps,
    ).toBe('all');
    expect(
      levelDefSchema.parse({ ...VALID_INPUT, availablePowerUps: 'none' }).availablePowerUps,
    ).toBe('none');
  });

  it('rejects invalid input without throwing from safeParse', () => {
    const invalidInputs: unknown[] = [
      { ...VALID_INPUT, id: undefined },
      { ...VALID_INPUT, id: 'first-level' },
      { ...VALID_INPUT, chapter: '1' },
      { ...VALID_INPUT, objectives: undefined },
      { ...VALID_INPUT, objectives: [] },
      { ...VALID_INPUT, objectives: [{ type: 'teleport', target: 3 }] },
      { ...VALID_INPUT, objectives: [{ type: 'collect', target: 0 }] },
      { ...VALID_INPUT, speed: undefined },
      { ...VALID_INPUT, speed: { base: '5' } },
      { ...VALID_INPUT, availablePowerUps: ['teleport'] },
      { ...VALID_INPUT, parTimeSec: 20 },
      { ...VALID_INPUT, food: { normalOnBoard: 0 } },
      { ...VALID_INPUT, hazardLayout: { mines: 13 } },
      { ...VALID_INPUT, hazardLayout: { movingBlocks: 7 } },
      { ...VALID_INPUT, ascii: [] },
    ];

    for (const input of invalidInputs) {
      expect(() => levelDefSchema.safeParse(input)).not.toThrow();
      expect(levelDefSchema.safeParse(input).success).toBe(false);
    }
  });

  it('reports the failing path for a missing required field', () => {
    const result = levelDefSchema.safeParse({ ...VALID_INPUT, id: undefined });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('id'))).toBe(true);
    }
  });

  it('reports the failing path for a wrongly typed nested field', () => {
    const result = levelDefSchema.safeParse({ ...VALID_INPUT, speed: { base: 'fast' } });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.join('.') === 'speed.base')).toBe(true);
    }
  });
});

describe('primaryObjective', () => {
  it('returns the first objective', () => {
    const level = levelDefSchema.parse(VALID_INPUT);

    expect(primaryObjective(level)).toEqual({ type: 'collect', target: 5 });
  });
});
