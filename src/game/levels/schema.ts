/**
 * Declarative level data. This module only describes shape and validation; it
 * never reads the DOM or storage, so level definitions stay usable in Node.
 *
 * The zod schema is the single source of truth for the runtime type: `LevelDef`
 * is derived from it, while the parser turns the ASCII map into board entities.
 */
import { z } from 'zod';
import { MAX_MINES_PER_BOARD, MAX_MOVING_BLOCKS } from '../core/config';

export const POWER_UP_IDS = [
  'surge',
  'slow',
  'magnet',
  'phase',
  'trim',
  'shield',
  'multiplier',
  'blast',
  'lucky',
] as const;

export type PowerUpId = (typeof POWER_UP_IDS)[number];

export const powerUpIdSchema = z.enum(POWER_UP_IDS);

export const OBJECTIVE_TYPES = ['collect', 'golden', 'survive', 'length', 'score'] as const;

export type ObjectiveType = (typeof OBJECTIVE_TYPES)[number];

/**
 * `target` is a count for collect/golden/length/score and seconds for survive.
 * Keeping one numeric field lets the objective system treat every objective
 * uniformly; the objective type decides how progress is counted.
 */
export const objectiveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('collect'), target: z.number().int().positive() }),
  z.object({ type: z.literal('golden'), target: z.number().int().positive() }),
  z.object({ type: z.literal('survive'), target: z.number().int().positive() }),
  z.object({ type: z.literal('length'), target: z.number().int().positive() }),
  z.object({ type: z.literal('score'), target: z.number().int().positive() }),
]);

export type Objective = z.infer<typeof objectiveSchema>;

export const speedConfigSchema = z.object({
  base: z.number().positive(),
  rampPerFood: z.number().nonnegative().optional(),
  cap: z.number().positive().optional(),
});

export type SpeedConfig = z.infer<typeof speedConfigSchema>;

export const foodConfigSchema = z
  .object({
    normalOnBoard: z.number().int().min(1).default(1),
    goldenEvery: z.number().int().positive().optional(),
    goldenAtStart: z.boolean().optional(),
    prismEvery: z.number().int().positive().optional(),
    secondaryTarget: z.number().int().positive().optional(),
  })
  .default({ normalOnBoard: 1 });

export type FoodConfig = z.infer<typeof foodConfigSchema>;

export const powerUpSpawnConfigSchema = z.object({
  minSec: z.number().nonnegative(),
  maxSec: z.number().nonnegative(),
});

export type PowerUpSpawnConfig = z.infer<typeof powerUpSpawnConfigSchema>;

export const cellSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
});

export type HazardType = 'mine' | 'laser' | 'moving-block';

export const mineHazardSchema = z.object({
  type: z.literal('mine'),
  id: z.string().min(1),
  cell: cellSchema,
});

export const laserHazardSchema = z.object({
  type: z.literal('laser'),
  id: z.string().min(1),
  cells: z.array(cellSchema).min(2),
  warnSec: z.number().positive(),
  activeSec: z.number().positive(),
  cooldownSec: z.number().nonnegative(),
  offsetSec: z.number().nonnegative().default(0),
});

export const movingBlockHazardSchema = z.object({
  type: z.literal('moving-block'),
  id: z.string().min(1),
  length: z.number().int().positive(),
  from: cellSchema,
  to: cellSchema,
  axis: z.enum(['horizontal', 'vertical']),
  periodSec: z.number().positive(),
});

/**
 * Dynamic hazards live in level data (`hazards`) while static walls, phase
 * walls, conveyors, portals and ASCII mines are authored directly in the map.
 * Both routes feed the same runtime `HazardState`.
 */
export const hazardDefSchema = z.discriminatedUnion('type', [
  mineHazardSchema,
  laserHazardSchema,
  movingBlockHazardSchema,
]);

export type HazardDef = z.infer<typeof hazardDefSchema>;
export type MineHazardDef = z.infer<typeof mineHazardSchema>;
export type LaserHazardDef = z.infer<typeof laserHazardSchema>;
export type MovingBlockHazardDef = z.infer<typeof movingBlockHazardSchema>;

/**
 * Counts for procedurally laid-out hazards (docs/06 §6). Placement happens at
 * match start from a seed-derived Rng, so levels only declare how many mines or
 * moving walls they want, not where they are. Explicit `hazards` remain the
 * route for hand-authored set pieces.
 */
export const hazardLayoutSchema = z
  .object({
    mines: z.number().int().min(0).max(MAX_MINES_PER_BOARD).default(0),
    movingBlocks: z.number().int().min(0).max(MAX_MOVING_BLOCKS).default(0),
  })
  .default({ mines: 0, movingBlocks: 0 });

export type HazardLayoutConfig = z.infer<typeof hazardLayoutSchema>;

/**
 * Level-wide, non-entity rules (docs/06 §2.10). `wrap` opens the board edge;
 * `darkness` limits rendered visibility around the head. Every modifier is
 * pure level data so a level can opt in without a mode-specific code branch.
 */
export const MODIFIER_IDS = ['wrap', 'darkness'] as const;

export type ModifierId = (typeof MODIFIER_IDS)[number];

export const modifierIdSchema = z.enum(MODIFIER_IDS);

/**
 * ASCII maps may be authored either as a multiline string or as an array of
 * rows. The schema normalises both forms to `string[]` so parsing and level
 * comparison only ever deal with one representation.
 */
export const asciiMapSchema = z
  .union([z.string().min(1), z.array(z.string()).min(1)])
  .transform((value) => {
    if (typeof value !== 'string') {
      return value.map((row) => row.replace(/\r$/, ''));
    }

    const normalized = value.replace(/\r\n?/g, '\n');
    const rows = normalized.split('\n');

    // Keep schema normalisation in sync with parseLevel: a trailing newline is
    // a formatting artifact, not an extra row.
    if (rows.length > 1 && rows[rows.length - 1] === '') {
      rows.pop();
    }

    return rows;
  });

export const levelDefSchema = z.object({
  id: z.string().regex(/^\d+-\d+$/, 'Level id must use the "chapter-index" format, e.g. "1-1"'),
  chapter: z.number().int().min(1).max(5),
  index: z.number().int().min(1).max(6),
  name: z.string().min(1),
  nameEn: z.string().min(1).optional(),
  ascii: asciiMapSchema,
  objectives: z.array(objectiveSchema).min(1),
  hearts: z.number().int().min(1).max(5).default(3),
  timeLimitSec: z.number().positive().optional(),
  parTimeSec: z.number().min(30).optional(),
  speed: speedConfigSchema,
  food: foodConfigSchema,
  availablePowerUps: z
    .union([z.array(powerUpIdSchema), z.literal('none'), z.literal('all')])
    .default('none'),
  powerUpSpawn: powerUpSpawnConfigSchema.optional(),
  /** Dynamic hazards (lasers, moving walls, optionally fixed mines). */
  hazards: z.array(hazardDefSchema).default([]),
  /** Seed-derived mine / moving-wall counts for docs/06 §6 fairness placement. */
  hazardLayout: hazardLayoutSchema,
  /**
   * Canonical level-modifier list. Unknown ids are rejected so a typo cannot
   * silently disable a mechanic. Aliases below are kept for level authors and
   * older definitions; `resolveLevelModifiers` folds them into this list.
   */
  modifiers: z.array(modifierIdSchema).default([]),
  /**
   * Explicit opt-in to boundary wrapping. Kept as a readable alias for
   * `modifiers: ['wrap']`; the board edge is otherwise a solid wall.
   */
  wrap: z.boolean().default(false),
  /** Alias for `modifiers: ['darkness']`; limits rendered visibility. */
  darkness: z.boolean().default(false),
  seed: z.string().min(1).optional(),
});

export type LevelDef = z.infer<typeof levelDefSchema>;
export type LevelDefInput = z.input<typeof levelDefSchema>;

/**
 * Fold the canonical modifier array and the two boolean aliases into one
 * deterministic list. Keeping this in the schema layer means the engine,
 * validator and renderer all observe the same active rules.
 */
export interface ModifierConfig {
  readonly modifiers?: readonly ModifierId[];
  readonly wrap?: boolean;
  readonly darkness?: boolean;
}

export function resolveLevelModifiers(level: ModifierConfig): ModifierId[] {
  const active = new Set<ModifierId>(level.modifiers ?? []);

  if (level.wrap) {
    active.add('wrap');
  }

  if (level.darkness) {
    active.add('darkness');
  }

  // Canonical order keeps snapshots and tests stable regardless of authoring order.
  return MODIFIER_IDS.filter((id) => active.has(id));
}

/** PascalCase alias kept alongside the camelCase schema for call-site clarity. */
export const LevelDefSchema = levelDefSchema;
export const ObjectiveSchema = objectiveSchema;

/** Convenience for systems that only care about the primary objective. */
export function primaryObjective(level: Pick<LevelDef, 'objectives'>): Objective {
  const [first] = level.objectives;

  if (!first) {
    throw new Error('Level definition has no objectives');
  }

  return first;
}
