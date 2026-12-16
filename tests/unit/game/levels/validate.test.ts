import { describe, expect, it } from 'vitest';
import { parseLevel, type ParsedLevel } from '@/game/levels/parse';
import { levelDefSchema, type LevelDef, type LevelDefInput } from '@/game/levels/schema';
import {
  LevelValidationError,
  assertLevelsValid,
  formatLevelValidationIssues,
  validateLevel,
  validateLevels,
  validateParsedLevel,
} from '@/game/levels/validate';

const BASE_ROWS: readonly string[] = [
  '##########',
  '#........#',
  '#...P....#',
  '#........#',
  '##########',
];

function replaceChar(rows: readonly string[], x: number, y: number, char: string): string[] {
  const next = [...rows];
  const row = next[y];

  if (row === undefined) {
    throw new Error(`missing row ${y}`);
  }

  next[y] = `${row.slice(0, x)}${char}${row.slice(x + 1)}`;
  return next;
}

function makeLevel(overrides: Partial<LevelDefInput> = {}): LevelDef {
  return levelDefSchema.parse({
    id: '1-1',
    chapter: 1,
    index: 1,
    name: 'Test Level',
    ascii: BASE_ROWS,
    objectives: [{ type: 'collect', target: 3 }],
    speed: { base: 5 },
    ...overrides,
  });
}

describe('validateLevel', () => {
  it('accepts a well-formed level', () => {
    expect(validateLevel(makeLevel())).toEqual([]);
  });

  it('reports food that cannot be reached from the spawn using static walls', () => {
    const level = makeLevel({
      ascii: ['#########', '#...P...#', '#.#####.#', '#.#o..#.#', '#.#####.#', '#########'],
    });

    const issues = validateLevel(level);

    expect(issues).toContainEqual(
      expect.objectContaining({ levelId: '1-1', code: 'unreachable-food' }),
    );
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-1] Food at (3, 3) is unreachable',
    );
  });

  it('reports food overlapping a static wall', () => {
    const parsed = parseLevel(replaceChar(BASE_ROWS, 2, 2, 'o'));
    const overlapping: ParsedLevel = {
      ...parsed,
      walls: [...parsed.walls, { x: 2, y: 2 }],
    };

    const issues = validateParsedLevel('1-1', overlapping);

    expect(issues).toContainEqual(
      expect.objectContaining({ levelId: '1-1', code: 'entity-overlap' }),
    );
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-1] Food at (2, 2) overlaps Wall at (2, 2)',
    );
  });

  it('accepts a level whose perimeter is open because the engine board edge is a wall', () => {
    const level = makeLevel({
      ascii: ['.........', '...P.....', '.........', '.........', '.........'],
    });

    expect(validateLevel(level)).toEqual([]);
  });

  it('uses the explicit wrap declaration when checking reachability across the board edge', () => {
    const ascii = ['....#....', '...P#..o.', '....#....', '....#....', '....#....'];

    expect(validateLevel(makeLevel({ ascii }))).toContainEqual(
      expect.objectContaining({ code: 'unreachable-food' }),
    );
    expect(validateLevel(makeLevel({ ascii, wrap: true }))).toEqual([]);
  });

  it('reports multiple spawn points with the level id and parser reason', () => {
    const level = makeLevel({ ascii: replaceChar(BASE_ROWS, 7, 2, 'P') });

    const issues = validateLevel(level);

    expect(issues.some((issue) => issue.code === 'spawn-multiple')).toBe(true);
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-1] Multiple spawn points',
    );
  });

  it('reports a spawn point placed inside a static wall', () => {
    const parsed = parseLevel(BASE_ROWS);
    const blocked: ParsedLevel = {
      ...parsed,
      walls: [...parsed.walls, parsed.spawn],
    };

    const issues = validateParsedLevel('1-1', blocked);

    expect(issues).toContainEqual(
      expect.objectContaining({ levelId: '1-1', code: 'spawn-in-wall' }),
    );
  });

  it('reports overlapping entities passed in a parsed map', () => {
    const parsed = parseLevel(replaceChar(replaceChar(BASE_ROWS, 2, 2, 'o'), 3, 3, 'M'));
    const overlapping: ParsedLevel = {
      ...parsed,
      mines: [...parsed.mines, { x: 2, y: 2 }],
    };

    const issues = validateParsedLevel('1-1', overlapping);

    expect(issues).toContainEqual(
      expect.objectContaining({ levelId: '1-1', code: 'entity-overlap' }),
    );
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-1] Mine at (2, 2) overlaps Food at (2, 2)',
    );
  });
});

describe('validateLevel — M3 hazards', () => {
  it('accepts a correctly paired portal', () => {
    const ascii = replaceChar(replaceChar(BASE_ROWS, 2, 1, 'A'), 7, 3, 'a');

    expect(validateLevel(makeLevel({ ascii }))).toEqual([]);
  });

  it('rejects an unpaired portal endpoint', () => {
    const level = makeLevel({ ascii: replaceChar(BASE_ROWS, 2, 1, 'A') });
    const issues = validateLevel(level);

    expect(issues).toContainEqual(expect.objectContaining({ code: 'portal-pair' }));
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      'Portal pair "A" has 1 endpoint; expected exactly 2',
    );
  });

  it('rejects a laser that is not a straight contiguous segment', () => {
    const level = makeLevel({
      hazards: [
        {
          type: 'laser',
          id: 'bent',
          cells: [
            { x: 2, y: 1 },
            { x: 3, y: 2 },
          ],
          warnSec: 0.75,
          activeSec: 1.5,
          cooldownSec: 2,
        },
      ],
    });

    expect(validateLevel(level)).toContainEqual(
      expect.objectContaining({ code: 'hazard-invalid' }),
    );
  });

  it('rejects dangerous entities inside the spawn safety radius', () => {
    const level = makeLevel({
      ascii: replaceChar(BASE_ROWS, 5, 2, 'M'),
    });

    const issues = validateLevel(level);

    expect(issues.some((issue) => issue.message.includes('within 3 cells of spawn'))).toBe(true);
  });

  it('counts procedurally generated hazards against the board caps', () => {
    const level = makeLevel({
      hazardLayout: { mines: 12 },
      hazards: Array.from({ length: 12 }, (_, index) => ({
        type: 'mine' as const,
        id: `authored-mine-${index}`,
        cell: { x: 1 + (index % 8), y: 1 + Math.floor(index / 8) },
      })),
    });

    const issues = validateLevel(level);

    expect(issues.some((issue) => issue.message.includes('including generated layout'))).toBe(true);
  });

  it('rejects a moving wall that sweeps outside the board', () => {
    const level = makeLevel({
      hazards: [
        {
          type: 'moving-block',
          id: 'runaway',
          length: 3,
          from: { x: 6, y: 3 },
          to: { x: 11, y: 3 },
          axis: 'horizontal',
          periodSec: 6,
        },
      ],
    });

    const issues = validateLevel(level);

    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'hazard-invalid', levelId: '1-1' }),
    );
    expect(issues.map((issue) => issue.message).join('\n')).toContain('sweeps outside');
  });

  it('rejects a dynamic hazard overlapping a static wall', () => {
    const level = makeLevel({
      hazards: [
        {
          type: 'mine',
          id: 'wall-mine',
          cell: { x: 0, y: 1 },
        },
      ],
    });

    expect(validateLevel(level)).toContainEqual(
      expect.objectContaining({ code: 'hazard-invalid' }),
    );
  });
});

describe('validateLevels', () => {
  it('accepts a contiguous chapter with unique ids', () => {
    const levels = [makeLevel({ id: '1-1', index: 1 }), makeLevel({ id: '1-2', index: 2 })];

    expect(validateLevels(levels)).toEqual([]);
  });

  it('reports duplicate ids with the id and reason', () => {
    const levels = [makeLevel({ id: '1-1', index: 1 }), makeLevel({ id: '1-1', index: 2 })];

    const issues = validateLevels(levels);

    expect(issues).toContainEqual(
      expect.objectContaining({ levelId: '1-1', code: 'duplicate-id' }),
    );
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-1] Duplicate level id "1-1"',
    );
  });

  it('reports a gap in chapter indices', () => {
    const levels = [makeLevel({ id: '1-1', index: 1 }), makeLevel({ id: '1-3', index: 3 })];

    const issues = validateLevels(levels);

    expect(issues).toContainEqual(expect.objectContaining({ levelId: '1-3', code: 'level-order' }));
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-3] Chapter 1 index 3 is not contiguous; expected 2',
    );
  });

  it('reports an id that disagrees with chapter/index', () => {
    const issues = validateLevels([makeLevel({ id: '1-2', index: 1 })]);

    expect(issues).toContainEqual(expect.objectContaining({ levelId: '1-2', code: 'level-id' }));
    expect(issues.map((issue) => issue.message).join('\n')).toContain(
      '[1-2] id "1-2" does not match chapter/index "1-1"',
    );
  });

  it('throws an aggregate error that keeps every level id and reason', () => {
    const levels = [makeLevel({ id: '1-1', index: 1 }), makeLevel({ id: '1-1', index: 2 })];

    expect(() => assertLevelsValid(levels)).toThrowError(LevelValidationError);

    try {
      assertLevelsValid(levels);
    } catch (error) {
      expect(error).toBeInstanceOf(LevelValidationError);
      expect(formatLevelValidationIssues((error as LevelValidationError).issues)).toContain(
        '[1-1] Duplicate level id "1-1"',
      );
    }
  });
});
