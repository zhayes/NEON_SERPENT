/**
 * Framework-free hazard rules (docs/06 §2). Hazards are pure data from the
 * level definition; this module only reads state and never touches the DOM,
 * React or wall-clock time. Every position/phase is derived from the engine's
 * fixed `timeSec`, so identical seeds and inputs replay identically.
 */
import { MOVING_BLOCK_WARN_SEC, PORTAL_COOLDOWN_SEC } from '../core/config';
import { cellKey, isInside, manhattan, sameCell } from '../core/grid';
import type {
  BoardSize,
  ConveyorCell,
  DamageCause,
  HazardState,
  LaserHazard,
  MineHazard,
  MovingBlockHazard,
  MovingBlockState,
  PortalPair,
  Vec,
} from '../core/types';
import type { HazardDef } from '../levels/schema';

export type LaserMode = 'warn' | 'active' | 'cooldown';

export interface LaserCycle {
  readonly mode: LaserMode;
  /** Seconds left in the current mode; renderer uses it for blink cadence. */
  readonly remainingSec: number;
}

export type HazardContactKind = 'wall' | 'phase-wall' | 'mine' | 'laser' | 'moving-block';

export interface HazardContact {
  readonly kind: HazardContactKind;
  /** docs/06 §4: phase ignores every column except static walls. */
  readonly phasePassable: boolean;
  readonly cause: DamageCause;
  readonly cell: Vec;
  readonly hazardId?: string;
}

export interface PortalStep {
  readonly head: Vec;
  readonly pair: PortalPair;
}

export interface HazardRemoval {
  readonly kind: 'mine' | 'moving-block';
  readonly id: string;
  readonly cell: Vec;
}

export interface HazardLayoutInput {
  readonly walls: readonly Vec[];
  readonly phaseWalls: readonly Vec[];
  readonly conveyors: readonly ConveyorCell[];
  readonly portalPairs: readonly PortalPair[];
  readonly mines: readonly Vec[];
}

function copyCell(cell: Vec): Vec {
  return { x: cell.x, y: cell.y };
}

function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

export function createEmptyHazardState(): HazardState {
  return {
    walls: [],
    phaseWalls: [],
    conveyors: [],
    portals: [],
    mines: [],
    lasers: [],
    movingBlocks: [],
    portalCooldownUntilSec: 0,
  };
}

/** Build the runtime hazard board from parsed ASCII plus dynamic level data. */
export function createHazardState(
  layout: HazardLayoutInput,
  hazards: readonly HazardDef[] = [],
  asciiMines: readonly Vec[] = layout.mines,
): HazardState {
  const mines: MineHazard[] = asciiMines.map((cell, index) => ({
    id: `mine-${index + 1}`,
    cell: copyCell(cell),
  }));
  const lasers: LaserHazard[] = [];
  const movingBlocks: MovingBlockState[] = [];

  for (const hazard of hazards) {
    if (hazard.type === 'mine') {
      mines.push({ id: hazard.id, cell: copyCell(hazard.cell) });
    } else if (hazard.type === 'laser') {
      lasers.push({
        id: hazard.id,
        cells: hazard.cells.map(copyCell),
        warnSec: hazard.warnSec,
        activeSec: hazard.activeSec,
        cooldownSec: hazard.cooldownSec,
        offsetSec: hazard.offsetSec ?? 0,
      });
    } else {
      movingBlocks.push({
        id: hazard.id,
        length: hazard.length,
        from: copyCell(hazard.from),
        to: copyCell(hazard.to),
        axis: hazard.axis,
        periodSec: hazard.periodSec,
        position: 0,
        direction: 1,
      });
    }
  }

  return {
    walls: layout.walls.map(copyCell),
    phaseWalls: layout.phaseWalls.map(copyCell),
    conveyors: layout.conveyors.map((conveyor) => ({
      cell: copyCell(conveyor.cell),
      direction: conveyor.direction,
    })),
    portals: layout.portalPairs.map((pair) => ({
      pair: pair.pair,
      a: copyCell(pair.a),
      b: copyCell(pair.b),
    })),
    mines,
    lasers,
    movingBlocks,
    portalCooldownUntilSec: 0,
  };
}

/** Deep copy used by `restart()` and by `snapshot()` boundaries. */
export function cloneHazardState(state: HazardState): HazardState {
  return {
    walls: state.walls.map(copyCell),
    phaseWalls: state.phaseWalls.map(copyCell),
    conveyors: state.conveyors.map((conveyor) => ({
      cell: copyCell(conveyor.cell),
      direction: conveyor.direction,
    })),
    portals: state.portals.map((pair) => ({
      pair: pair.pair,
      a: copyCell(pair.a),
      b: copyCell(pair.b),
    })),
    mines: state.mines.map((mine) => ({ id: mine.id, cell: copyCell(mine.cell) })),
    lasers: state.lasers.map((laser) => ({
      id: laser.id,
      cells: laser.cells.map(copyCell),
      warnSec: laser.warnSec,
      activeSec: laser.activeSec,
      cooldownSec: laser.cooldownSec,
      offsetSec: laser.offsetSec,
    })),
    movingBlocks: state.movingBlocks.map((block) => ({
      id: block.id,
      length: block.length,
      from: copyCell(block.from),
      to: copyCell(block.to),
      axis: block.axis,
      periodSec: block.periodSec,
      position: block.position,
      direction: block.direction,
    })),
    portalCooldownUntilSec: state.portalCooldownUntilSec,
  };
}

export function laserCycleAt(laser: LaserHazard, timeSec: number): LaserCycle {
  const cycleSec = laser.warnSec + laser.activeSec + laser.cooldownSec;

  if (cycleSec <= 0) {
    return { mode: 'active', remainingSec: 0 };
  }

  const elapsed = positiveModulo(timeSec + laser.offsetSec, cycleSec);

  if (elapsed < laser.warnSec) {
    return { mode: 'warn', remainingSec: laser.warnSec - elapsed };
  }

  if (elapsed < laser.warnSec + laser.activeSec) {
    return {
      mode: 'active',
      remainingSec: laser.warnSec + laser.activeSec - elapsed,
    };
  }

  return {
    mode: 'cooldown',
    remainingSec: cycleSec - elapsed,
  };
}

/** Full swept span from `from` (left/top edge) to `to` (right/bottom edge). */
export function movingBlockDistance(block: MovingBlockHazard): number {
  return manhattan(block.from, block.to);
}

/**
 * Docs/06 §2.5 treats `from`/`to` as the outer edges of the swept band, so a
 * length-3 block only slides `distance - 2` cells. The travel is zero when the
 * block exactly fills the band.
 */
export function movingBlockTravel(block: MovingBlockHazard): number {
  return Math.max(0, movingBlockDistance(block) - (Math.max(1, block.length) - 1));
}

/** `periodSec` is a full round trip, so one leg takes half the period. */
export function movingBlockSpeed(block: MovingBlockHazard): number {
  const travel = movingBlockTravel(block);

  if (travel <= 0 || block.periodSec <= 0) {
    return 0;
  }

  return travel / (block.periodSec / 2);
}

export function movingBlockCellsAt(block: MovingBlockHazard, position: number): Vec[] {
  const travel = movingBlockTravel(block);

  if (travel <= 0) {
    return Array.from({ length: Math.max(1, block.length) }, (_, index) => ({
      x:
        block.from.x +
        (block.axis === 'horizontal' ? Math.sign(block.to.x - block.from.x) * index : 0),
      y:
        block.from.y +
        (block.axis === 'vertical' ? Math.sign(block.to.y - block.from.y) * index : 0),
    }));
  }

  const stepX = block.axis === 'horizontal' ? Math.sign(block.to.x - block.from.x) : 0;
  const stepY = block.axis === 'vertical' ? Math.sign(block.to.y - block.from.y) : 0;
  const offset = Math.min(travel, Math.max(0, Math.round(position)));
  const cells: Vec[] = [];

  for (let index = 0; index < Math.max(1, block.length); index += 1) {
    cells.push({
      x: block.from.x + stepX * (offset + index),
      y: block.from.y + stepY * (offset + index),
    });
  }

  return cells;
}

export function movingBlockCells(block: MovingBlockState): Vec[] {
  return movingBlockCellsAt(block, block.position);
}

/** True during the final warning window before either endpoint turns. */
export function isMovingBlockWarning(block: MovingBlockState): boolean {
  const travel = movingBlockTravel(block);

  if (travel <= 0) {
    return true;
  }

  const warningDistance = movingBlockSpeed(block) * MOVING_BLOCK_WARN_SEC;
  return block.direction > 0
    ? block.position >= travel - warningDistance
    : block.position <= warningDistance;
}

function containsAny(cells: readonly Vec[], blockers: readonly Vec[]): boolean {
  for (const cell of cells) {
    for (const blocker of blockers) {
      if (sameCell(cell, blocker)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Advance moving walls by one tick. A wall never slides onto a snake cell: it
 * holds its position (docs/06 §2.5) instead of crushing the player.
 */
export function advanceMovingBlocks(
  blocks: readonly MovingBlockState[],
  deltaSec: number,
  blockers: readonly Vec[],
): void {
  if (deltaSec <= 0) {
    return;
  }

  for (const block of blocks) {
    const travel = movingBlockTravel(block);

    if (travel <= 0) {
      continue;
    }

    const step = movingBlockSpeed(block) * deltaSec;
    const unclamped = block.position + block.direction * step;
    const next = Math.min(travel, Math.max(0, unclamped));
    const cells = movingBlockCellsAt(block, next);

    if (containsAny(cells, blockers)) {
      continue;
    }

    const reachedEnd = next >= travel;
    const reachedStart = next <= 0;
    block.position = next;

    if (reachedEnd) {
      block.direction = -1;
    } else if (reachedStart) {
      block.direction = 1;
    }
  }
}

export function conveyorAt(state: HazardState, cell: Vec): ConveyorCell | null {
  for (const conveyor of state.conveyors) {
    if (sameCell(conveyor.cell, cell)) {
      return conveyor;
    }
  }

  return null;
}

export function portalPairAt(state: HazardState, cell: Vec): PortalPair | null {
  for (const pair of state.portals) {
    if (sameCell(pair.a, cell) || sameCell(pair.b, cell)) {
      return pair;
    }
  }

  return null;
}

export function isHazardCellBlocked(state: HazardState, cell: Vec): boolean {
  return (
    state.walls.some((wall) => sameCell(wall, cell)) ||
    state.phaseWalls.some((wall) => sameCell(wall, cell)) ||
    state.mines.some((mine) => sameCell(mine.cell, cell)) ||
    state.lasers.some((laser) => laser.cells.some((entry) => sameCell(entry, cell))) ||
    state.movingBlocks.some((block) =>
      movingBlockCells(block).some((entry) => sameCell(entry, cell)),
    )
  );
}

/**
 * Find the nearest free cell around a portal endpoint using the documented
 * 上 → 右 → 下 → 左 preference. Returns `null` when no exit exists; the caller
 * then cancels the teleport for this tick.
 */
export function findPortalExit(
  state: HazardState,
  board: BoardSize,
  endpoint: Vec,
  snakeCells: readonly Vec[],
): Vec | null {
  const blocked = (cell: Vec): boolean =>
    !isInside(board, cell) ||
    isHazardCellBlocked(state, cell) ||
    snakeCells.some((snakeCell) => sameCell(snakeCell, cell));

  if (!blocked(endpoint)) {
    return copyCell(endpoint);
  }

  const neighbours: readonly Vec[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];
  const visited = new Set<string>();
  const queue: Vec[] = [{ x: endpoint.x, y: endpoint.y }];
  visited.add(cellKey(endpoint));

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];

    if (!current) {
      continue;
    }

    for (const offset of neighbours) {
      const next = { x: current.x + offset.x, y: current.y + offset.y };

      if (!isInside(board, next)) {
        continue;
      }

      const key = cellKey(next);

      if (visited.has(key)) {
        continue;
      }

      visited.add(key);

      if (!blocked(next)) {
        return next;
      }

      queue.push(next);
    }
  }

  return null;
}

export function resolvePortalStep(
  state: HazardState,
  board: BoardSize,
  head: Vec,
  snakeCells: readonly Vec[],
  timeSec: number,
): PortalStep | null {
  if (timeSec < state.portalCooldownUntilSec) {
    return null;
  }

  const pair = portalPairAt(state, head);

  if (!pair) {
    return null;
  }

  const endpoint = sameCell(pair.a, head) ? pair.b : pair.a;
  const exit = findPortalExit(state, board, endpoint, snakeCells);

  if (!exit) {
    return null;
  }

  state.portalCooldownUntilSec = timeSec + PORTAL_COOLDOWN_SEC;
  return { head: exit, pair };
}

/**
 * Classify the first damaging hazard at a cell. `active` lasers only damage
 * during their beam window; warn/cooldown are safe.
 */
export function contactAt(state: HazardState, cell: Vec, timeSec: number): HazardContact | null {
  if (state.walls.some((wall) => sameCell(wall, cell))) {
    return {
      kind: 'wall',
      phasePassable: false,
      cause: 'wall',
      cell: copyCell(cell),
    };
  }

  if (state.phaseWalls.some((wall) => sameCell(wall, cell))) {
    return {
      kind: 'phase-wall',
      phasePassable: true,
      cause: 'obstacle',
      cell: copyCell(cell),
    };
  }

  for (const mine of state.mines) {
    if (sameCell(mine.cell, cell)) {
      return {
        kind: 'mine',
        phasePassable: true,
        cause: 'obstacle',
        cell: copyCell(cell),
        hazardId: mine.id,
      };
    }
  }

  for (const laser of state.lasers) {
    if (!laser.cells.some((entry) => sameCell(entry, cell))) {
      continue;
    }

    if (laserCycleAt(laser, timeSec).mode === 'active') {
      return {
        kind: 'laser',
        phasePassable: true,
        cause: 'obstacle',
        cell: copyCell(cell),
        hazardId: laser.id,
      };
    }
  }

  for (const block of state.movingBlocks) {
    if (movingBlockCells(block).some((entry) => sameCell(entry, cell))) {
      return {
        kind: 'moving-block',
        phasePassable: true,
        cause: 'obstacle',
        cell: copyCell(cell),
        hazardId: block.id,
      };
    }
  }

  return null;
}

export function hazardBlockedCells(state: HazardState): Vec[] {
  const cells: Vec[] = [
    ...state.walls,
    ...state.phaseWalls,
    ...state.conveyors.map((conveyor) => conveyor.cell),
    ...state.portals.flatMap((pair) => [pair.a, pair.b]),
    ...state.mines.map((mine) => mine.cell),
  ];

  for (const laser of state.lasers) {
    cells.push(...laser.cells);
  }

  for (const block of state.movingBlocks) {
    cells.push(...movingBlockCells(block));
  }

  return cells;
}

/**
 * docs/05 §3.8: blast removes mines and whole moving walls within Manhattan
 * radius 3. Static walls, phase walls, lasers and portals are never destroyed.
 */
export function blastHazards(state: HazardState, center: Vec, radius: number): HazardRemoval[] {
  const removed: HazardRemoval[] = [];

  for (let index = state.mines.length - 1; index >= 0; index -= 1) {
    const mine = state.mines[index];

    if (mine && manhattan(mine.cell, center) <= radius) {
      removed.push({ kind: 'mine', id: mine.id, cell: copyCell(mine.cell) });
      state.mines.splice(index, 1);
    }
  }

  for (let index = state.movingBlocks.length - 1; index >= 0; index -= 1) {
    const block = state.movingBlocks[index];

    if (!block) {
      continue;
    }

    const cells = movingBlockCells(block);

    if (cells.some((cell) => manhattan(cell, center) <= radius)) {
      removed.push({
        kind: 'moving-block',
        id: block.id,
        cell: cells[0] ? copyCell(cells[0]) : { x: block.from.x, y: block.from.y },
      });
      state.movingBlocks.splice(index, 1);
    }
  }

  return removed;
}
