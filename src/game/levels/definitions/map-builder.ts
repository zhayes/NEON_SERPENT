/**
 * Small authoring helper for chapter maps. Level data still ships as ASCII
 * (the parser is the single runtime source), but building it from typed
 * coordinates keeps 24×18 maps readable and prevents column-count mistakes.
 */
import type { Direction, PortalPairId, Vec } from '../../core/types';

export const CAMPAIGN_COLS = 24;
export const CAMPAIGN_ROWS = 18;

export interface ConveyorSpec {
  readonly cell: Vec;
  readonly direction: Direction;
}

export interface PortalSpec {
  readonly pair: PortalPairId;
  readonly cell: Vec;
}

export interface MapSpec {
  readonly spawn: Vec;
  readonly walls?: readonly Vec[];
  readonly phaseWalls?: readonly Vec[];
  readonly conveyors?: readonly ConveyorSpec[];
  readonly portals?: readonly PortalSpec[];
  readonly mines?: readonly Vec[];
  readonly foods?: readonly Vec[];
  readonly goldenFoods?: readonly Vec[];
  readonly cols?: number;
  readonly rows?: number;
}

const CONVEYOR_CHARS: Readonly<Record<Direction, string>> = {
  up: '^',
  down: 'v',
  left: '<',
  right: '>',
};

export function rectCells(x0: number, y0: number, x1: number, y1: number): Vec[] {
  const cells: Vec[] = [];

  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 1) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) {
      cells.push({ x, y });
    }
  }

  return cells;
}

export function ringCells(x0: number, y0: number, x1: number, y1: number): Vec[] {
  const cells: Vec[] = [];

  for (let x = x0; x <= x1; x += 1) {
    cells.push({ x, y: y0 }, { x, y: y1 });
  }

  for (let y = y0 + 1; y < y1; y += 1) {
    cells.push({ x: x0, y }, { x: x1, y });
  }

  return cells;
}

/**
 * Convert a typed map spec into the ASCII rows consumed by `parseLevel`.
 * Overlaying two different entities on one cell fails fast with coordinates so
 * a typo never silently drops a wall or a mine.
 */
export function buildAsciiMap(spec: MapSpec): string[] {
  const cols = spec.cols ?? CAMPAIGN_COLS;
  const rows = spec.rows ?? CAMPAIGN_ROWS;

  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 4 || rows < 4) {
    throw new Error(`Invalid map size ${cols}x${rows}`);
  }

  const grid = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => ({ x, y, char: '.' })),
  );
  const place = (cell: Vec, char: string): void => {
    const row = grid[cell.y];

    if (!row || cell.x < 0 || cell.x >= cols) {
      throw new Error(`Map cell (${cell.x}, ${cell.y}) is outside ${cols}x${rows}`);
    }

    const slot = row[cell.x];

    if (!slot) {
      throw new Error(`Map cell (${cell.x}, ${cell.y}) is outside ${cols}x${rows}`);
    }

    if (slot.char !== '.' && slot.char !== char) {
      throw new Error(
        `Map cell (${cell.x}, ${cell.y}) already holds "${slot.char}", cannot place "${char}"`,
      );
    }

    slot.char = char;
  };

  place(spec.spawn, 'P');

  for (const cell of spec.goldenFoods ?? []) {
    place(cell, 'G');
  }

  for (const cell of spec.foods ?? []) {
    place(cell, 'o');
  }

  for (const cell of spec.mines ?? []) {
    place(cell, 'M');
  }

  for (const portal of spec.portals ?? []) {
    place(portal.cell, portal.pair);
  }

  for (const conveyor of spec.conveyors ?? []) {
    place(conveyor.cell, CONVEYOR_CHARS[conveyor.direction]);
  }

  for (const cell of spec.phaseWalls ?? []) {
    place(cell, '=');
  }

  for (const cell of spec.walls ?? []) {
    place(cell, '#');
  }

  return grid.map((row) => row.map((slot) => slot.char).join(''));
}
