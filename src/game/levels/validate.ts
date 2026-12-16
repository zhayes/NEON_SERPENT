/**
 * Pure level validation. The same functions back `npm run validate:levels` and
 * Vitest, so tooling and tests cannot drift apart. Nothing here touches the
 * DOM, storage, or browser APIs.
 */
import {
  HAZARD_MIN_SPAWN_DISTANCE,
  MAX_LASERS,
  MAX_MINES_PER_BOARD,
  MAX_MOVING_BLOCKS,
  START_LENGTH,
} from '../core/config';
import { manhattan } from '../core/grid';
import type { Vec } from '../core/types';
import { movingBlockCellsAt, movingBlockTravel } from '../systems/hazard-system';
import {
  LevelParseError,
  MAX_LEVEL_HEIGHT,
  MAX_LEVEL_WIDTH,
  MIN_LEVEL_HEIGHT,
  MIN_LEVEL_WIDTH,
  parseLevel,
  type ParsedLevel,
} from './parse';
import { resolveLevelModifiers, type LevelDef } from './schema';

export type LevelValidationCode =
  | 'map-invalid'
  | 'map-size'
  | 'spawn-missing'
  | 'spawn-multiple'
  | 'spawn-in-wall'
  | 'spawn-body'
  | 'entity-overlap'
  | 'unreachable-food'
  | 'objective-invalid'
  | 'duplicate-id'
  | 'level-id'
  | 'level-order'
  | 'hazard-invalid'
  | 'portal-pair';

export interface LevelValidationIssue {
  readonly levelId: string;
  readonly code: LevelValidationCode;
  /** Always starts with `[levelId]` so CLI output is actionable on its own. */
  readonly message: string;
}

export interface ParsedLevelValidationOptions {
  /** Explicit boundary wrap declaration; false means the board edge is closed. */
  readonly wrap?: boolean;
}

interface EntityEntry {
  readonly label: string;
  readonly cell: Vec;
}

interface EntityList {
  readonly label: string;
  readonly cells: readonly Vec[];
}

function issue(levelId: string, code: LevelValidationCode, reason: string): LevelValidationIssue {
  return { levelId, code, message: `[${levelId}] ${reason}` };
}

function isInside(parsed: Pick<ParsedLevel, 'width' | 'height'>, cell: Vec): boolean {
  return cell.x >= 0 && cell.y >= 0 && cell.x < parsed.width && cell.y < parsed.height;
}

function cellKey(cell: Vec, width: number): number {
  return cell.y * width + cell.x;
}

function describeCell(cell: Vec): string {
  return `(${cell.x}, ${cell.y})`;
}

function validateDimensions(
  levelId: string,
  width: number,
  height: number,
): LevelValidationIssue[] {
  const issues: LevelValidationIssue[] = [];

  if (!Number.isInteger(width) || width < MIN_LEVEL_WIDTH || width > MAX_LEVEL_WIDTH) {
    issues.push(
      issue(
        levelId,
        'map-size',
        `Map width ${width} is outside the supported ${MIN_LEVEL_WIDTH}..${MAX_LEVEL_WIDTH} columns`,
      ),
    );
  }

  if (!Number.isInteger(height) || height < MIN_LEVEL_HEIGHT || height > MAX_LEVEL_HEIGHT) {
    issues.push(
      issue(
        levelId,
        'map-size',
        `Map height ${height} is outside the supported ${MIN_LEVEL_HEIGHT}..${MAX_LEVEL_HEIGHT} rows`,
      ),
    );
  }

  return issues;
}

function collectEntityLists(parsed: ParsedLevel): EntityList[] {
  return [
    { label: 'Wall', cells: parsed.walls },
    { label: 'Phase wall', cells: parsed.phaseWalls },
    { label: 'Food', cells: parsed.foods },
    { label: 'Golden food', cells: parsed.goldenFoods },
    { label: 'Mine', cells: parsed.mines },
    { label: 'Conveyor', cells: parsed.conveyors.map((conveyor) => conveyor.cell) },
    { label: 'Portal', cells: parsed.portals.map((portal) => portal.cell) },
  ];
}

/**
 * Check a parsed board. Splitting this from `validateLevel` keeps failing-path
 * tests independent of ASCII limitations (for example, two entity lists that
 * both claim the same cell).
 */
export function validateParsedLevel(
  levelId: string,
  parsed: ParsedLevel,
  options: ParsedLevelValidationOptions = {},
): LevelValidationIssue[] {
  const issues = validateDimensions(levelId, parsed.width, parsed.height);

  if (issues.length > 0) {
    return issues;
  }

  const wrap = options.wrap === true;
  const wallKeys = new Set(parsed.walls.map((wall) => cellKey(wall, parsed.width)));
  const blockedKeys = new Set([
    ...wallKeys,
    ...parsed.phaseWalls.map((wall) => cellKey(wall, parsed.width)),
  ]);
  const lists = collectEntityLists(parsed);
  const occupied = new Map<number, EntityEntry>();

  for (const list of lists) {
    for (const cell of list.cells) {
      if (!isInside(parsed, cell)) {
        issues.push(
          issue(
            levelId,
            'map-size',
            `${list.label} at ${describeCell(cell)} is outside the ${parsed.width}x${parsed.height} map`,
          ),
        );
        continue;
      }

      const key = cellKey(cell, parsed.width);
      const existing = occupied.get(key);

      if (existing) {
        issues.push(
          issue(
            levelId,
            'entity-overlap',
            `${list.label} at ${describeCell(cell)} overlaps ${existing.label} at ${describeCell(existing.cell)}`,
          ),
        );
        continue;
      }

      occupied.set(key, { label: list.label, cell });
    }
  }

  const spawn = parsed.spawn;
  const spawnInside = isInside(parsed, spawn);

  if (!spawnInside) {
    issues.push(
      issue(
        levelId,
        'spawn-in-wall',
        `Spawn point at ${describeCell(spawn)} is outside the ${parsed.width}x${parsed.height} map`,
      ),
    );
  } else if (blockedKeys.has(cellKey(spawn, parsed.width))) {
    issues.push(
      issue(levelId, 'spawn-in-wall', `Spawn point at ${describeCell(spawn)} is inside a wall`),
    );
  }

  if (spawnInside) {
    for (let offset = 1; offset < START_LENGTH; offset += 1) {
      const bodyCell = { x: spawn.x - offset, y: spawn.y };

      if (!isInside(parsed, bodyCell)) {
        issues.push(
          issue(
            levelId,
            'spawn-body',
            `Spawn body cell at ${describeCell(bodyCell)} is outside the ${parsed.width}x${parsed.height} map`,
          ),
        );
        continue;
      }

      const bodyKey = cellKey(bodyCell, parsed.width);
      const occupiedBy = occupied.get(bodyKey);

      if (occupiedBy) {
        issues.push(
          issue(
            levelId,
            'spawn-body',
            `Spawn body cell at ${describeCell(bodyCell)} overlaps ${occupiedBy.label} at ${describeCell(occupiedBy.cell)}`,
          ),
        );
      }
    }
  }

  const skipReachability = !spawnInside || blockedKeys.has(cellKey(spawn, parsed.width));

  if (!skipReachability) {
    const reachable = collectReachableCells(parsed, wrap);
    const spawnText = describeCell(spawn);

    for (const food of parsed.foods) {
      if (isInside(parsed, food) && !reachable.has(cellKey(food, parsed.width))) {
        issues.push(
          issue(
            levelId,
            'unreachable-food',
            `Food at ${describeCell(food)} is unreachable from spawn ${spawnText} using static walls`,
          ),
        );
      }
    }

    for (const food of parsed.goldenFoods) {
      if (isInside(parsed, food) && !reachable.has(cellKey(food, parsed.width))) {
        issues.push(
          issue(
            levelId,
            'unreachable-food',
            `Golden food at ${describeCell(food)} is unreachable from spawn ${spawnText} using static walls`,
          ),
        );
      }
    }
  }

  return issues;
}

/** BFS through every in-bounds cell that is not a static wall. */
function collectReachableCells(parsed: ParsedLevel, wrap: boolean): Set<number> {
  const wallKeys = new Set(parsed.walls.map((wall) => cellKey(wall, parsed.width)));
  const start = cellKey(parsed.spawn, parsed.width);
  const visited = new Set<number>();

  if (wallKeys.has(start)) {
    return visited;
  }

  const queue: number[] = [start];
  let cursor = 0;
  visited.add(start);

  while (cursor < queue.length) {
    const key = queue[cursor];
    cursor += 1;

    if (key === undefined) {
      continue;
    }

    const x = key % parsed.width;
    const y = Math.floor(key / parsed.width);
    const neighbours: Vec[] = wrap
      ? [
          { x: (x + 1) % parsed.width, y },
          { x: (x - 1 + parsed.width) % parsed.width, y },
          { x, y: (y + 1) % parsed.height },
          { x, y: (y - 1 + parsed.height) % parsed.height },
        ]
      : [
          { x: x + 1, y },
          { x: x - 1, y },
          { x, y: y + 1 },
          { x, y: y - 1 },
        ];

    for (const neighbour of neighbours) {
      if (!isInside(parsed, neighbour)) {
        continue;
      }

      const neighbourKey = cellKey(neighbour, parsed.width);

      if (visited.has(neighbourKey) || wallKeys.has(neighbourKey)) {
        continue;
      }

      visited.add(neighbourKey);
      queue.push(neighbourKey);
    }
  }

  return visited;
}

function parseIssue(levelId: string, error: LevelParseError): LevelValidationIssue {
  switch (error.code) {
    case 'multiple-spawns':
      return issue(levelId, 'spawn-multiple', error.message);
    case 'missing-spawn':
      return issue(levelId, 'spawn-missing', error.message);
    case 'size-out-of-bounds':
      return issue(levelId, 'map-size', error.message);
    default:
      return issue(levelId, 'map-invalid', error.message);
  }
}

function cellKeyFor(width: number, cell: Vec): string {
  return `${cell.y * width + cell.x}`;
}

function describeHazardCell(cell: Vec): string {
  return `(${cell.x}, ${cell.y})`;
}

function contiguous(values: readonly number[]): boolean {
  const sorted = [...new Set(values)].sort((a, b) => a - b);

  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];

    if (previous === undefined || current === undefined || current !== previous + 1) {
      return false;
    }
  }

  return true;
}

/**
 * M3 hazard rules from docs/04 §13 / docs/06 §6.1: portal endpoints pair up,
 * dynamic hazards stay in bounds, do not overlap fixed entities, and keep the
 * spawn area clear.
 */
function validateHazards(level: LevelDef, parsed: ParsedLevel): LevelValidationIssue[] {
  const issues: LevelValidationIssue[] = [];
  const width = parsed.width;
  const inBounds = (cell: Vec): boolean =>
    cell.x >= 0 && cell.y >= 0 && cell.x < parsed.width && cell.y < parsed.height;
  const staticKeys = new Set(parsed.walls.map((wall) => cellKeyFor(width, wall)));
  const occupied = new Map<string, string>();
  const seenIds = new Map<string, string>();

  for (const list of collectEntityLists(parsed)) {
    for (const cell of list.cells) {
      occupied.set(cellKeyFor(width, cell), `${list.label} at ${describeHazardCell(cell)}`);
    }
  }

  const claim = (cell: Vec, label: string, allowStaticWall = false): void => {
    if (!inBounds(cell)) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `${label} at ${describeHazardCell(cell)} is outside the ${parsed.width}x${parsed.height} map`,
        ),
      );
      return;
    }

    const key = cellKeyFor(width, cell);

    if (!allowStaticWall && staticKeys.has(key)) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `${label} at ${describeHazardCell(cell)} overlaps a static wall`,
        ),
      );
      return;
    }

    const existing = occupied.get(key);

    if (existing) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `${label} at ${describeHazardCell(cell)} overlaps ${existing}`,
        ),
      );
      return;
    }

    occupied.set(key, `${label} at ${describeHazardCell(cell)}`);
  };

  const claimDanger = (cell: Vec, label: string): void => {
    claim(cell, label);

    if (inBounds(cell) && manhattan(cell, parsed.spawn) <= HAZARD_MIN_SPAWN_DISTANCE) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `${label} at ${describeHazardCell(cell)} is within ${HAZARD_MIN_SPAWN_DISTANCE} cells of spawn ${describeHazardCell(parsed.spawn)}`,
        ),
      );
    }
  };

  const paired = new Map<string, number>();

  for (const portal of parsed.portals) {
    paired.set(portal.pair, (paired.get(portal.pair) ?? 0) + 1);
  }

  for (const [pair, count] of paired) {
    if (count !== 2) {
      issues.push(
        issue(
          level.id,
          'portal-pair',
          `Portal pair "${pair}" has ${count} endpoint${count === 1 ? '' : 's'}; expected exactly 2`,
        ),
      );
    }
  }

  for (const mine of parsed.mines) {
    if (manhattan(mine, parsed.spawn) <= HAZARD_MIN_SPAWN_DISTANCE) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `Mine at ${describeHazardCell(mine)} is within ${HAZARD_MIN_SPAWN_DISTANCE} cells of spawn ${describeHazardCell(parsed.spawn)}`,
        ),
      );
    }
  }

  const defs = level.hazards;
  const layout = level.hazardLayout ?? { mines: 0, movingBlocks: 0 };
  const mineCount =
    parsed.mines.length + defs.filter((hazard) => hazard.type === 'mine').length + layout.mines;
  const laserCount = defs.filter((hazard) => hazard.type === 'laser').length;
  const blockCount =
    defs.filter((hazard) => hazard.type === 'moving-block').length + layout.movingBlocks;

  if (mineCount > MAX_MINES_PER_BOARD) {
    issues.push(
      issue(
        level.id,
        'hazard-invalid',
        `Board has ${mineCount} mines including generated layout; limit is ${MAX_MINES_PER_BOARD}`,
      ),
    );
  }

  if (laserCount > MAX_LASERS) {
    issues.push(
      issue(level.id, 'hazard-invalid', `Board has ${laserCount} lasers; limit is ${MAX_LASERS}`),
    );
  }

  if (blockCount > MAX_MOVING_BLOCKS) {
    issues.push(
      issue(
        level.id,
        'hazard-invalid',
        `Board has ${blockCount} moving walls including generated layout; limit is ${MAX_MOVING_BLOCKS}`,
      ),
    );
  }

  for (const hazard of defs) {
    if (seenIds.has(hazard.id)) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `Duplicate hazard id "${hazard.id}" (also used by ${seenIds.get(hazard.id)})`,
        ),
      );
    } else {
      seenIds.set(hazard.id, hazard.type);
    }

    if (hazard.type === 'mine') {
      claimDanger(hazard.cell, `Mine "${hazard.id}"`);
      continue;
    }

    if (hazard.type === 'laser') {
      const xs = hazard.cells.map((cell) => cell.x);
      const ys = hazard.cells.map((cell) => cell.y);
      const vertical = xs.every((x) => x === xs[0]);
      const horizontal = ys.every((y) => y === ys[0]);

      if (!vertical && !horizontal) {
        issues.push(
          issue(
            level.id,
            'hazard-invalid',
            `Laser "${hazard.id}" must be a straight horizontal or vertical segment`,
          ),
        );
      } else if (vertical && !contiguous(ys)) {
        issues.push(
          issue(level.id, 'hazard-invalid', `Laser "${hazard.id}" cells must be contiguous`),
        );
      } else if (horizontal && !contiguous(xs)) {
        issues.push(
          issue(level.id, 'hazard-invalid', `Laser "${hazard.id}" cells must be contiguous`),
        );
      }

      for (const cell of hazard.cells) {
        claimDanger(cell, `Laser "${hazard.id}"`);
      }

      continue;
    }

    const horizontal = hazard.axis === 'horizontal';
    const axisValid = horizontal
      ? hazard.from.y === hazard.to.y && hazard.from.x !== hazard.to.x
      : hazard.from.x === hazard.to.x && hazard.from.y !== hazard.to.y;

    if (!axisValid) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `Moving wall "${hazard.id}" from/to must differ along its ${hazard.axis} axis`,
        ),
      );
      continue;
    }

    const distance = manhattan(hazard.from, hazard.to);
    const travel = movingBlockTravel(hazard);

    if (distance < Math.max(1, hazard.length) - 1) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `Moving wall "${hazard.id}" is longer than its from→to travel band`,
        ),
      );
      continue;
    }

    const sweep = new Set<number>();
    let outOfBounds = false;

    for (let offset = 0; offset <= travel; offset += 1) {
      for (const cell of movingBlockCellsAt(hazard, offset)) {
        if (!inBounds(cell)) {
          outOfBounds = true;
          break;
        }

        sweep.add(cell.y * width + cell.x);
      }

      if (outOfBounds) {
        break;
      }
    }

    if (outOfBounds) {
      issues.push(
        issue(
          level.id,
          'hazard-invalid',
          `Moving wall "${hazard.id}" sweeps outside the ${parsed.width}x${parsed.height} map`,
        ),
      );
      continue;
    }

    for (const key of sweep) {
      const cell = { x: key % width, y: Math.floor(key / width) };
      claimDanger(cell, `Moving wall "${hazard.id}"`);
    }
  }

  return issues;
}

function validateObjectiveRules(level: LevelDef): LevelValidationIssue[] {
  const issues: LevelValidationIssue[] = [];

  for (const objective of level.objectives) {
    if (objective.type === 'survive' && level.timeLimitSec === undefined) {
      issues.push(
        issue(
          level.id,
          'objective-invalid',
          `Survive objective requires timeLimitSec (target ${objective.target}s)`,
        ),
      );
    }
  }

  if (
    level.timeLimitSec !== undefined &&
    level.parTimeSec !== undefined &&
    level.timeLimitSec <= level.parTimeSec
  ) {
    issues.push(
      issue(
        level.id,
        'objective-invalid',
        `timeLimitSec (${level.timeLimitSec}) must be greater than parTimeSec (${level.parTimeSec})`,
      ),
    );
  }

  return issues;
}

/**
 * Validate one level definition. Collects every issue instead of throwing so
 * callers can show all problems at once; use `assertLevelsValid` when a
 * fail-fast contract is preferred.
 */
export function validateLevel(level: LevelDef): LevelValidationIssue[] {
  let parsed: ParsedLevel;

  try {
    parsed = parseLevel(level.ascii);
  } catch (error) {
    if (error instanceof LevelParseError) {
      return [parseIssue(level.id, error)];
    }

    throw error;
  }

  return [
    ...validateParsedLevel(level.id, parsed, {
      wrap: resolveLevelModifiers(level).includes('wrap'),
    }),
    ...validateHazards(level, parsed),
    ...validateObjectiveRules(level),
  ];
}

function expectedLevelId(level: LevelDef): string {
  return `${level.chapter}-${level.index}`;
}

function compareLevels(a: LevelDef, b: LevelDef): number {
  return a.chapter - b.chapter || a.index - b.index || a.id.localeCompare(b.id);
}

/**
 * Validate a whole level set: unique ids, id/chapter/index agreement,
 * contiguous chapter indices, and every individual map.
 */
export function validateLevels(levels: readonly LevelDef[]): LevelValidationIssue[] {
  const issues: LevelValidationIssue[] = [];
  const seenIds = new Set<string>();
  const duplicateIds = new Set<string>();

  for (const level of levels) {
    if (seenIds.has(level.id) && !duplicateIds.has(level.id)) {
      duplicateIds.add(level.id);
      issues.push(
        issue(
          level.id,
          'duplicate-id',
          `Duplicate level id "${level.id}"; level ids must be unique`,
        ),
      );
    }

    seenIds.add(level.id);

    if (level.id !== expectedLevelId(level)) {
      issues.push(
        issue(
          level.id,
          'level-id',
          `id "${level.id}" does not match chapter/index "${expectedLevelId(level)}"`,
        ),
      );
    }
  }

  const chapters = new Map<number, LevelDef[]>();

  for (const level of levels) {
    const group = chapters.get(level.chapter);

    if (group) {
      group.push(level);
    } else {
      chapters.set(level.chapter, [level]);
    }
  }

  let expectedChapter = 1;

  for (const chapter of [...chapters.keys()].sort((a, b) => a - b)) {
    const chapterLevels = [...(chapters.get(chapter) ?? [])].sort(compareLevels);
    const first = chapterLevels[0];

    if (chapter !== expectedChapter && first) {
      issues.push(
        issue(
          first.id,
          'level-order',
          `Chapter ${chapter} is not contiguous; expected chapter ${expectedChapter}`,
        ),
      );
    }

    let expectedIndex = 1;

    for (const level of chapterLevels) {
      if (level.index !== expectedIndex) {
        issues.push(
          issue(
            level.id,
            'level-order',
            `Chapter ${level.chapter} index ${level.index} is not contiguous; expected ${expectedIndex}`,
          ),
        );
      }

      expectedIndex = level.index + 1;
    }

    expectedChapter = chapter + 1;
  }

  for (const level of [...levels].sort(compareLevels)) {
    issues.push(...validateLevel(level));
  }

  return issues;
}

export function formatLevelValidationIssues(issues: readonly LevelValidationIssue[]): string {
  return issues.map((entry) => entry.message).join('\n');
}

export class LevelValidationError extends Error {
  readonly issues: readonly LevelValidationIssue[];

  constructor(issues: readonly LevelValidationIssue[]) {
    super(`Level validation failed:\n${formatLevelValidationIssues(issues)}`);
    this.name = 'LevelValidationError';
    this.issues = [...issues];
  }
}

export function assertLevelsValid(levels: readonly LevelDef[]): void {
  const issues = validateLevels(levels);

  if (issues.length > 0) {
    throw new LevelValidationError(issues);
  }
}

/** Convenience adapter for the shared registry and any registry-like source. */
export interface LevelRegistryLike {
  listLevels(): readonly LevelDef[];
}

export function validateLevelRegistry(registry: LevelRegistryLike): LevelValidationIssue[] {
  return validateLevels(registry.listLevels());
}
