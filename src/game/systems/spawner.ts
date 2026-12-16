/**
 * Deterministic, fairness-checked placement for items and procedurally laid out
 * hazards (docs/06 §6). Every random choice goes through the injected `Rng`;
 * the module never reads wall-clock time and never touches DOM/React.
 *
 * Placement order is fixed for replayability: scan row-major, draw the position
 * with `Rng`, then (for generated hazards) repeat per entity. Unfair cells are
 * filtered before the draw; reachability is verified after the draw and a
 * sealing candidate is discarded.
 */
import {
  HAZARD_FRONT_CLEARANCE,
  HAZARD_MIN_SPAWN_DISTANCE,
  MAX_MINES_PER_BOARD,
  MAX_MOVING_BLOCKS,
  MOVING_BLOCK_LENGTH,
  MOVING_BLOCK_PERIOD_SEC,
  POWERUP_FRONT_CLEARANCE,
  POWERUP_MIN_DIST_HEAD,
  POWERUP_MIN_DIST_OTHER,
} from '../core/config';
import { addCell, cellKey, isInside, manhattan, sameCell } from '../core/grid';
import type { Rng } from '../core/rng';
import type { BoardSize, Direction, Vec } from '../core/types';
import type { MineHazardDef, MovingBlockHazardDef } from '../levels/schema';

export type SpawnEntityKind = 'powerup' | 'mine' | 'moving-block';

export interface SpawnContext {
  readonly board: BoardSize;
  readonly head: Vec;
  readonly direction: Direction;
  /** Every current snake cell; a new entity may never appear on the body. */
  readonly snake: readonly Vec[];
  readonly foods?: readonly Vec[];
  readonly powerUps?: readonly Vec[];
  /** Walls, conveyors, portals and existing hazards. */
  readonly blocked?: readonly Vec[];
  /** ASCII spawn point used for the danger-free radius. */
  readonly spawn?: Vec;
  /** Generated layouts use the same wrap rule as the level. */
  readonly wrap?: boolean;
}

export interface SpawnRules {
  /** Manhattan cells kept clear around the head; defaults per entity kind. */
  readonly minHeadDistance?: number;
  /** Cells directly ahead of the head that never receive a new entity. */
  readonly frontClearance?: number;
  /** Danger entities keep this many cells clear around the spawn point. */
  readonly minSpawnDistance?: number;
  /** Mines keep this much distance from food (docs/06 §2.3). */
  readonly minFoodDistance?: number;
}

export interface PowerUpPlacementOptions extends SpawnRules {
  /**
   * docs/05 §4: after repeated placement failures the next attempt drops the
   * distance/front preference, but still never lands on an occupied cell.
   */
  readonly force?: boolean;
  /** Prefer cells at least this far from existing pickups. */
  readonly minOtherDistance?: number;
}

export interface HazardLayoutRequest {
  readonly mines?: number;
  readonly movingBlocks?: number;
}

export interface HazardLayout {
  readonly mines: readonly MineHazardDef[];
  readonly movingBlocks: readonly MovingBlockHazardDef[];
}

interface BlockCandidate {
  readonly axis: 'horizontal' | 'vertical';
  readonly from: Vec;
  readonly to: Vec;
  readonly cells: readonly Vec[];
}

function clampCount(value: number | undefined, max: number): number {
  if (!value || !Number.isFinite(value)) {
    return 0;
  }

  return Math.min(max, Math.max(0, Math.floor(value)));
}

function keySet(cells: readonly Vec[]): Set<string> {
  return new Set(cells.map((cell) => cellKey(cell)));
}

function occupiedKeys(context: SpawnContext): Set<string> {
  return keySet([
    ...context.snake,
    ...(context.foods ?? []),
    ...(context.powerUps ?? []),
    ...(context.blocked ?? []),
  ]);
}

/** True when `cell` is one of the two cells the head will enter next. */
export function isInFrontOfHead(
  head: Vec,
  direction: Direction,
  cell: Vec,
  clearance: number,
): boolean {
  let cursor = { ...head };

  for (let step = 0; step < clearance; step += 1) {
    cursor = addCell(cursor, direction);

    if (sameCell(cursor, cell)) {
      return true;
    }
  }

  return false;
}

interface ResolvedSpawnRules {
  readonly minHeadDistance: number;
  readonly frontClearance: number;
  readonly minSpawnDistance: number;
  readonly minFoodDistance: number;
}

function rulesFor(kind: SpawnEntityKind, rules: SpawnRules): ResolvedSpawnRules {
  const isPowerUp = kind === 'powerup';

  return {
    minHeadDistance:
      rules.minHeadDistance ?? (isPowerUp ? POWERUP_MIN_DIST_HEAD : HAZARD_MIN_SPAWN_DISTANCE),
    frontClearance:
      rules.frontClearance ?? (isPowerUp ? POWERUP_FRONT_CLEARANCE : HAZARD_FRONT_CLEARANCE),
    minSpawnDistance: rules.minSpawnDistance ?? HAZARD_MIN_SPAWN_DISTANCE,
    minFoodDistance: rules.minFoodDistance ?? (isPowerUp ? 0 : 2),
  };
}

function isFairAgainst(
  context: SpawnContext,
  cell: Vec,
  kind: SpawnEntityKind,
  rules: ResolvedSpawnRules,
  occupied: ReadonlySet<string>,
): boolean {
  if (!isInside(context.board, cell)) {
    return false;
  }

  if (occupied.has(cellKey(cell))) {
    return false;
  }

  if (manhattan(cell, context.head) < rules.minHeadDistance) {
    return false;
  }

  if (
    context.spawn &&
    kind !== 'powerup' &&
    manhattan(cell, context.spawn) <= rules.minSpawnDistance
  ) {
    return false;
  }

  if (
    rules.frontClearance > 0 &&
    isInFrontOfHead(context.head, context.direction, cell, rules.frontClearance)
  ) {
    return false;
  }

  if (rules.minFoodDistance > 0) {
    const tooCloseToFood = (context.foods ?? []).some(
      (food) => manhattan(food, cell) < rules.minFoodDistance,
    );

    if (tooCloseToFood) {
      return false;
    }
  }

  return true;
}

/**
 * Fairness gate from docs/06 §6.1: in bounds, not on the snake/items/walls,
 * not within the head or spawn safety radius, and not directly in front.
 */
export function isFairSpawnCell(
  context: SpawnContext,
  cell: Vec,
  kind: SpawnEntityKind,
  rules: SpawnRules = {},
): boolean {
  return isFairAgainst(context, cell, kind, rulesFor(kind, rules), occupiedKeys(context));
}

/** Row-major list keeps deterministic tie-breaking independent of Rng calls. */
export function listFairSpawnCells(
  context: SpawnContext,
  kind: SpawnEntityKind,
  rules: SpawnRules = {},
): Vec[] {
  const cells: Vec[] = [];
  const resolved = rulesFor(kind, rules);
  const occupied = occupiedKeys(context);

  for (let y = 0; y < context.board.rows; y += 1) {
    for (let x = 0; x < context.board.cols; x += 1) {
      const cell = { x, y };

      if (isFairAgainst(context, cell, kind, resolved, occupied)) {
        cells.push(cell);
      }
    }
  }

  return cells;
}

/**
 * Pick one item cell, preferring spacing from other pickups. Returns null when
 * the board has no legal cell; the caller decides whether to retry later.
 */
export function findPowerUpSpawnCell(
  context: SpawnContext,
  rng: Rng,
  options: PowerUpPlacementOptions = {},
): Vec | null {
  const preferred: Vec[] = [];
  const fallback: Vec[] = [];
  const minOtherDistance = options.minOtherDistance ?? POWERUP_MIN_DIST_OTHER;
  const occupied = occupiedKeys(context);
  const resolved = rulesFor('powerup', options);

  for (let y = 0; y < context.board.rows; y += 1) {
    for (let x = 0; x < context.board.cols; x += 1) {
      const cell = { x, y };

      if (occupied.has(cellKey(cell))) {
        continue;
      }

      if (!options.force && !isFairAgainst(context, cell, 'powerup', resolved, occupied)) {
        continue;
      }

      const spaced = (context.powerUps ?? []).every(
        (pickup) => manhattan(pickup, cell) >= minOtherDistance,
      );

      if (spaced) {
        preferred.push(cell);
      } else {
        fallback.push(cell);
      }
    }
  }

  const candidates = preferred.length > 0 ? preferred : fallback;

  if (candidates.length === 0) {
    return null;
  }

  return candidates[rng.int(0, candidates.length)] ?? null;
}

/** BFS over non-blocked cells; snake bodies are transient and do not count. */
function hasReachableFood(
  context: SpawnContext,
  extraBlocked: readonly Vec[],
  foods: readonly Vec[],
): boolean {
  if (foods.length === 0) {
    return true;
  }

  const blocked = keySet([...(context.blocked ?? []), ...extraBlocked]);
  const foodKeys = keySet(foods);
  const seen = new Set<string>([cellKey(context.head)]);
  const queue: Vec[] = [{ ...context.head }];
  const directions: readonly Vec[] = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ];

  while (queue.length > 0) {
    const current = queue.shift();

    if (!current) {
      break;
    }

    for (const delta of directions) {
      let next = { x: current.x + delta.x, y: current.y + delta.y };

      if (!isInside(context.board, next)) {
        if (!context.wrap) {
          continue;
        }

        next = {
          x: ((next.x % context.board.cols) + context.board.cols) % context.board.cols,
          y: ((next.y % context.board.rows) + context.board.rows) % context.board.rows,
        };
      }

      const key = cellKey(next);

      if (seen.has(key) || blocked.has(key)) {
        continue;
      }

      if (foodKeys.has(key)) {
        return true;
      }

      seen.add(key);
      queue.push(next);
    }
  }

  return false;
}

function movingBlockCandidates(context: SpawnContext, rules: SpawnRules = {}): BlockCandidate[] {
  const candidates: BlockCandidate[] = [];
  const length = MOVING_BLOCK_LENGTH;
  const resolved = rulesFor('moving-block', rules);
  const occupied = occupiedKeys(context);

  const bandIsFair = (cells: readonly Vec[]): boolean =>
    cells.every((cell) => isFairAgainst(context, cell, 'moving-block', resolved, occupied));

  for (let y = 0; y < context.board.rows; y += 1) {
    for (let startX = 0; startX + length < context.board.cols; startX += 1) {
      for (let endX = startX + length; endX < context.board.cols; endX += 1) {
        const cells: Vec[] = [];

        for (let x = startX; x <= endX; x += 1) {
          cells.push({ x, y });
        }

        if (bandIsFair(cells)) {
          candidates.push({
            axis: 'horizontal',
            from: { x: startX, y },
            to: { x: endX, y },
            cells,
          });
        }
      }
    }
  }

  for (let x = 0; x < context.board.cols; x += 1) {
    for (let startY = 0; startY + length < context.board.rows; startY += 1) {
      for (let endY = startY + length; endY < context.board.rows; endY += 1) {
        const cells: Vec[] = [];

        for (let y = startY; y <= endY; y += 1) {
          cells.push({ x, y });
        }

        if (bandIsFair(cells)) {
          candidates.push({
            axis: 'vertical',
            from: { x, y: startY },
            to: { x, y: endY },
            cells,
          });
        }
      }
    }
  }

  return candidates;
}

/**
 * Lay out mines and moving walls without blocking the snake from at least one
 * food. Fair placement is filtered before the Rng draw; reachability is checked
 * after the draw (a sealing candidate is discarded and the next one drawn), so
 * the same seed and context always produce the same layout.
 */
export function generateHazardLayout(
  context: SpawnContext,
  request: HazardLayoutRequest,
  rng: Rng,
): HazardLayout {
  const mines: MineHazardDef[] = [];
  const movingBlocks: MovingBlockHazardDef[] = [];
  const generatedCells: Vec[] = [];
  const foodCells = context.foods ?? [];

  const workingContext = (): SpawnContext => ({
    ...context,
    blocked: [...(context.blocked ?? []), ...generatedCells],
  });

  const targetMines = clampCount(request.mines, MAX_MINES_PER_BOARD);

  while (mines.length < targetMines) {
    const candidateContext = workingContext();
    const candidates = listFairSpawnCells(candidateContext, 'mine');
    let cell: Vec | null = null;

    while (candidates.length > 0 && !cell) {
      const [candidate] = candidates.splice(rng.int(0, candidates.length), 1);

      if (candidate && hasReachableFood(candidateContext, [candidate], foodCells)) {
        cell = candidate;
      }
    }

    if (!cell) {
      break;
    }

    mines.push({ type: 'mine', id: `spawn-mine-${mines.length + 1}`, cell: { ...cell } });
    generatedCells.push(cell);
  }

  const targetBlocks = clampCount(request.movingBlocks, MAX_MOVING_BLOCKS);

  while (movingBlocks.length < targetBlocks) {
    const candidateContext = workingContext();
    const candidates = movingBlockCandidates(candidateContext);
    let candidate: BlockCandidate | null = null;

    while (candidates.length > 0 && !candidate) {
      const [next] = candidates.splice(rng.int(0, candidates.length), 1);

      if (next && hasReachableFood(candidateContext, next.cells, foodCells)) {
        candidate = next;
      }
    }

    if (!candidate) {
      break;
    }

    movingBlocks.push({
      type: 'moving-block',
      id: `spawn-block-${movingBlocks.length + 1}`,
      length: MOVING_BLOCK_LENGTH,
      from: { ...candidate.from },
      to: { ...candidate.to },
      axis: candidate.axis,
      periodSec: MOVING_BLOCK_PERIOD_SEC,
    });
    generatedCells.push(...candidate.cells);
  }

  return { mines, movingBlocks };
}

export function generateMineLayout(
  context: SpawnContext,
  count: number,
  rng: Rng,
): readonly MineHazardDef[] {
  return generateHazardLayout(context, { mines: count }, rng).mines;
}

export function generateMovingBlockLayout(
  context: SpawnContext,
  count: number,
  rng: Rng,
): readonly MovingBlockHazardDef[] {
  return generateHazardLayout(context, { movingBlocks: count }, rng).movingBlocks;
}
