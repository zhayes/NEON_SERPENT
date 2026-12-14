/**
 * Pure ASCII map parser. See docs/04-levels-and-campaign.md §11.2 for the
 * character table. The parser performs structural checks only (rectangular
 * rows, supported dimensions, one spawn); gameplay validators build on top of
 * its output.
 */
import type { Direction, Vec } from '../core/types';

export const MIN_LEVEL_WIDTH = 4;
export const MAX_LEVEL_WIDTH = 64;
export const MIN_LEVEL_HEIGHT = 4;
export const MAX_LEVEL_HEIGHT = 64;

export type AsciiMap = string | readonly string[];

export type LevelParseErrorCode =
  | 'empty-map'
  | 'size-out-of-bounds'
  | 'non-rectangular'
  | 'unknown-character'
  | 'missing-spawn'
  | 'multiple-spawns';

export interface LevelParseErrorDetails {
  readonly code: LevelParseErrorCode;
  readonly row?: number;
  readonly column?: number;
}

/** Parse failures carry 1-based row/column coordinates for actionable errors. */
export class LevelParseError extends Error {
  readonly code: LevelParseErrorCode;
  readonly row: number | undefined;
  readonly column: number | undefined;

  constructor(message: string, details: LevelParseErrorDetails) {
    super(message);
    this.name = 'LevelParseError';
    this.code = details.code;
    this.row = details.row;
    this.column = details.column;
  }
}

export interface SpawnPoint {
  readonly x: number;
  readonly y: number;
  /** ASCII `P` means "facing right"; the body is appended to the left. */
  readonly dir: Direction;
}

export interface ConveyorCell {
  readonly cell: Vec;
  readonly direction: Direction;
}

export type PortalPairId = 'A' | 'B' | 'C' | 'D';

export interface PortalEndpoint {
  readonly pair: PortalPairId;
  readonly cell: Vec;
}

export interface PortalPair {
  readonly pair: PortalPairId;
  readonly a: Vec;
  readonly b: Vec;
}

export interface ParsedLevel {
  readonly width: number;
  readonly height: number;
  readonly walls: readonly Vec[];
  readonly phaseWalls: readonly Vec[];
  readonly conveyors: readonly ConveyorCell[];
  /** Every portal endpoint, including any unpaired one (validators reject those). */
  readonly portals: readonly PortalEndpoint[];
  /** Convenience grouping for pairs that have exactly two endpoints. */
  readonly portalPairs: readonly PortalPair[];
  readonly spawn: SpawnPoint;
  readonly foods: readonly Vec[];
  readonly goldenFoods: readonly Vec[];
  readonly mines: readonly Vec[];
}

const CONVEYOR_DIRECTIONS: Readonly<Record<string, Direction | undefined>> = {
  '>': 'right',
  '<': 'left',
  '^': 'up',
  v: 'down',
};

const PORTAL_MARKERS: Readonly<Record<string, PortalPairId | undefined>> = {
  A: 'A',
  a: 'A',
  B: 'B',
  b: 'B',
  C: 'C',
  c: 'C',
  D: 'D',
  d: 'D',
};

const PORTAL_IDS: readonly PortalPairId[] = ['A', 'B', 'C', 'D'];

function toLines(ascii: AsciiMap): string[] {
  if (typeof ascii !== 'string') {
    return ascii.map((line) => line.replace(/\r$/, ''));
  }

  const normalized = ascii.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  // A trailing newline is a formatting artifact, not an extra empty row.
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines;
}

function parseError(
  message: string,
  code: LevelParseErrorCode,
  row: number,
  column: number,
): LevelParseError {
  return new LevelParseError(`${message} (row ${row}, column ${column})`, {
    code,
    row,
    column,
  });
}

function collectPortalPairs(endpoints: readonly PortalEndpoint[]): PortalPair[] {
  const pairs: PortalPair[] = [];

  for (const pair of PORTAL_IDS) {
    const cells = endpoints
      .filter((endpoint) => endpoint.pair === pair)
      .map((endpoint) => endpoint.cell);
    const [a, b] = cells;

    if (a && b) {
      pairs.push({ pair, a, b });
    }
  }

  return pairs;
}

/**
 * Convert an ASCII level map into board entities.
 *
 * @throws {LevelParseError} when the map is empty, has unsupported dimensions,
 * is not rectangular, contains an unknown character, or does not contain
 * exactly one spawn point.
 */
export function parseLevel(ascii: AsciiMap): ParsedLevel {
  const lines = toLines(ascii);

  if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
    throw parseError('Level map is empty', 'empty-map', 1, 1);
  }

  const width = lines[0]?.length ?? 0;
  const height = lines.length;

  if (width < MIN_LEVEL_WIDTH || width > MAX_LEVEL_WIDTH) {
    throw parseError(
      `Level map width ${width} is outside the supported ${MIN_LEVEL_WIDTH}..${MAX_LEVEL_WIDTH} columns`,
      'size-out-of-bounds',
      1,
      Math.max(1, width),
    );
  }

  if (height < MIN_LEVEL_HEIGHT || height > MAX_LEVEL_HEIGHT) {
    throw parseError(
      `Level map height ${height} is outside the supported ${MIN_LEVEL_HEIGHT}..${MAX_LEVEL_HEIGHT} rows`,
      'size-out-of-bounds',
      Math.max(1, height),
      1,
    );
  }

  const walls: Vec[] = [];
  const phaseWalls: Vec[] = [];
  const conveyors: ConveyorCell[] = [];
  const portals: PortalEndpoint[] = [];
  const foods: Vec[] = [];
  const goldenFoods: Vec[] = [];
  const mines: Vec[] = [];
  let spawn: SpawnPoint | null = null;
  let spawnAt: Vec | null = null;

  for (let y = 0; y < height; y += 1) {
    const line = lines[y];

    if (line === undefined) {
      continue;
    }

    if (line.length !== width) {
      throw parseError(
        `Level map is not rectangular: row ${y + 1} has ${line.length} columns, expected ${width}`,
        'non-rectangular',
        y + 1,
        line.length + 1,
      );
    }

    for (let x = 0; x < width; x += 1) {
      const char = line.charAt(x);
      const cell = { x, y };
      const conveyorDirection = CONVEYOR_DIRECTIONS[char];
      const portalPair = PORTAL_MARKERS[char];

      if (char === '.') {
        continue;
      }

      if (char === '#') {
        walls.push(cell);
        continue;
      }

      if (char === 'P') {
        if (spawn) {
          throw parseError(
            `Multiple spawn points: first at row ${(spawnAt?.y ?? 0) + 1}, column ${(spawnAt?.x ?? 0) + 1}; another found`,
            'multiple-spawns',
            y + 1,
            x + 1,
          );
        }

        spawn = { x, y, dir: 'right' };
        spawnAt = cell;
        continue;
      }

      if (char === '=') {
        phaseWalls.push(cell);
        continue;
      }

      if (conveyorDirection) {
        conveyors.push({ cell, direction: conveyorDirection });
        continue;
      }

      if (portalPair) {
        portals.push({ pair: portalPair, cell });
        continue;
      }

      if (char === 'o') {
        foods.push(cell);
        continue;
      }

      if (char === 'G') {
        goldenFoods.push(cell);
        continue;
      }

      if (char === 'M') {
        mines.push(cell);
        continue;
      }

      throw parseError(`Unknown level character "${char}"`, 'unknown-character', y + 1, x + 1);
    }
  }

  if (!spawn) {
    throw parseError(
      "Level map must contain exactly one spawn point 'P'; found none",
      'missing-spawn',
      1,
      1,
    );
  }

  return {
    width,
    height,
    walls,
    phaseWalls,
    conveyors,
    portals,
    portalPairs: collectPortalPairs(portals),
    spawn,
    foods,
    goldenFoods,
    mines,
  };
}
