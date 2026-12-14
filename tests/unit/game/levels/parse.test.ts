import { describe, expect, it } from 'vitest';
import {
  LevelParseError,
  MAX_LEVEL_HEIGHT,
  MAX_LEVEL_WIDTH,
  MIN_LEVEL_HEIGHT,
  MIN_LEVEL_WIDTH,
  parseLevel,
  type ParsedLevel,
} from '@/game/levels/parse';

const BASE_ROWS: readonly string[] = [
  '#########',
  '#.......#',
  '#...P...#',
  '#.......#',
  '#########',
] as const;

function replaceChar(rows: readonly string[], x: number, y: number, char: string): string[] {
  const next = [...rows];
  const row = next[y];

  if (row === undefined) {
    throw new Error(`missing row ${y}`);
  }

  next[y] = `${row.slice(0, x)}${char}${row.slice(x + 1)}`;
  return next;
}

function mapWith(char: string, x = 2, y = 1): string[] {
  return replaceChar(BASE_ROWS, x, y, char);
}

function expectCell(list: readonly { x: number; y: number }[], x: number, y: number): void {
  expect(list).toContainEqual({ x, y });
}

interface CharCase {
  readonly char: string;
  readonly mapped: (parsed: ParsedLevel) => void;
}

const CHAR_CASES: readonly CharCase[] = [
  {
    char: '#',
    mapped: (parsed) => expectCell(parsed.walls, 2, 1),
  },
  {
    char: '=',
    mapped: (parsed) => expectCell(parsed.phaseWalls, 2, 1),
  },
  {
    char: '>',
    mapped: (parsed) =>
      expect(parsed.conveyors).toContainEqual({ cell: { x: 2, y: 1 }, direction: 'right' }),
  },
  {
    char: '<',
    mapped: (parsed) =>
      expect(parsed.conveyors).toContainEqual({ cell: { x: 2, y: 1 }, direction: 'left' }),
  },
  {
    char: '^',
    mapped: (parsed) =>
      expect(parsed.conveyors).toContainEqual({ cell: { x: 2, y: 1 }, direction: 'up' }),
  },
  {
    char: 'v',
    mapped: (parsed) =>
      expect(parsed.conveyors).toContainEqual({ cell: { x: 2, y: 1 }, direction: 'down' }),
  },
  {
    char: 'A',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'A', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'a',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'A', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'B',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'B', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'b',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'B', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'C',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'C', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'c',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'C', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'D',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'D', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'd',
    mapped: (parsed) => expect(parsed.portals).toContainEqual({ pair: 'D', cell: { x: 2, y: 1 } }),
  },
  {
    char: 'o',
    mapped: (parsed) => expectCell(parsed.foods, 2, 1),
  },
  {
    char: 'G',
    mapped: (parsed) => expectCell(parsed.goldenFoods, 2, 1),
  },
  {
    char: 'M',
    mapped: (parsed) => expectCell(parsed.mines, 2, 1),
  },
  {
    char: '.',
    mapped: (parsed) => {
      expect(parsed.walls).not.toContainEqual({ x: 2, y: 1 });
      expect(parsed.phaseWalls).not.toContainEqual({ x: 2, y: 1 });
      expect(parsed.foods).not.toContainEqual({ x: 2, y: 1 });
      expect(parsed.goldenFoods).not.toContainEqual({ x: 2, y: 1 });
      expect(parsed.mines).not.toContainEqual({ x: 2, y: 1 });
    },
  },
];

describe('parseLevel', () => {
  it('parses dimensions and derives the right-facing spawn from P', () => {
    const parsed = parseLevel(BASE_ROWS);

    expect(parsed.width).toBe(9);
    expect(parsed.height).toBe(5);
    expect(parsed.spawn).toEqual({ x: 4, y: 2, dir: 'right' });
  });

  it.each(CHAR_CASES)('maps the docs/04 character "$char"', ({ char, mapped }) => {
    const parsed = parseLevel(mapWith(char));
    mapped(parsed);
  });

  it('maps P to the spawn point and keeps it out of every entity list', () => {
    const parsed = parseLevel(BASE_ROWS);

    expect(parsed.spawn).toEqual({ x: 4, y: 2, dir: 'right' });
    expect(parsed.walls).not.toContainEqual({ x: 4, y: 2 });
    expect(parsed.foods).not.toContainEqual({ x: 4, y: 2 });
  });

  it('groups both endpoints of a portal pair', () => {
    const rows = mapWith('A', 2, 1);
    const paired = replaceChar(rows, 6, 1, 'a');
    const parsed = parseLevel(paired);

    expect(parsed.portals).toHaveLength(2);
    expect(parsed.portalPairs).toEqual([
      {
        pair: 'A',
        a: { x: 2, y: 1 },
        b: { x: 6, y: 1 },
      },
    ]);
  });

  it('accepts multiline strings with CRLF and a trailing newline', () => {
    const parsed = parseLevel(`${BASE_ROWS.join('\r\n')}\r\n`);

    expect(parsed.width).toBe(9);
    expect(parsed.height).toBe(5);
    expect(parsed.spawn).toEqual({ x: 4, y: 2, dir: 'right' });
  });

  it('accepts any rectangular map within the supported dimensions', () => {
    const width = MIN_LEVEL_WIDTH;
    const height = MIN_LEVEL_HEIGHT;
    const rows: string[] = [];

    for (let y = 0; y < height; y += 1) {
      rows.push('.'.repeat(width));
    }

    rows[1] = `P${'.'.repeat(width - 1)}`;

    const parsed = parseLevel(rows);

    expect(parsed.width).toBe(width);
    expect(parsed.height).toBe(height);
  });

  describe('invalid input', () => {
    it('reports an unknown character with row and column', () => {
      const input = mapWith('X', 2, 1);

      expect(() => parseLevel(input)).toThrowError(/Unknown level character "X"/);
      expect(() => parseLevel(input)).toThrowError(/row 2, column 3/);

      try {
        parseLevel(input);
      } catch (error) {
        expect(error).toBeInstanceOf(LevelParseError);
        expect(error).toMatchObject({ code: 'unknown-character', row: 2, column: 3 });
      }
    });

    it('reports every spawn point when there is more than one', () => {
      const input = replaceChar(replaceChar(BASE_ROWS, 2, 3, 'P'), 4, 2, 'P');

      expect(() => parseLevel(input)).toThrowError(/Multiple spawn points/);
      expect(() => parseLevel(input)).toThrowError(/first at row 3, column 5/);
      expect(() => parseLevel(input)).toThrowError(/row 4, column 3/);
    });

    it('rejects a map without a spawn point', () => {
      const input = replaceChar(BASE_ROWS, 4, 2, '.');

      expect(() => parseLevel(input)).toThrowError(/exactly one spawn point 'P'/);
    });

    it('rejects non-rectangular maps with the offending row', () => {
      const input = [...BASE_ROWS];
      input[2] = '#...P..#';

      expect(() => parseLevel(input)).toThrowError(/not rectangular/);
      expect(() => parseLevel(input)).toThrowError(/row 3/);
    });

    it('rejects maps narrower or wider than the supported bounds', () => {
      const narrow = ['###', '#P#', '###'];
      const wide = Array.from({ length: MIN_LEVEL_HEIGHT }, () => '#'.repeat(MAX_LEVEL_WIDTH + 1));

      expect(() => parseLevel(narrow)).toThrowError(/width 3/);
      expect(() => parseLevel(wide)).toThrowError(new RegExp(`width ${MAX_LEVEL_WIDTH + 1}`));
    });

    it('rejects maps shorter or taller than the supported bounds', () => {
      const short = ['####', '#P.#'];
      const tall = Array.from({ length: MAX_LEVEL_HEIGHT + 1 }, () => '#####');

      expect(() => parseLevel(short)).toThrowError(/height 2/);
      expect(() => parseLevel(tall)).toThrowError(new RegExp(`height ${MAX_LEVEL_HEIGHT + 1}`));
    });

    it('rejects empty maps in string or array form', () => {
      expect(() => parseLevel('')).toThrowError(/empty/i);
      expect(() => parseLevel([])).toThrowError(/empty/i);
    });

    it('marks parse failures with a typed error name', () => {
      expect(() => parseLevel('not a map')).toThrowError(LevelParseError);
    });
  });
});
