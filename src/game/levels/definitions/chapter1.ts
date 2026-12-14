/**
 * Chapter 1 — Neon Genesis (1-1..1-6).
 *
 * Values mirror the table in docs/04-levels-and-campaign.md §4. Static pillar
 * cells are authored here as ASCII so the data is ready for the M3 collision
 * layer; M2 uses only movement, food, golden food, speed ramps and survival
 * objectives. Dynamic wall spawning and power-up drops stay out of M2.
 */
import type { Vec } from '../../core/types';
import { levelDefSchema, type LevelDef, type LevelDefInput } from '../schema';

const BOARD_WIDTH = 24;
const BOARD_HEIGHT = 18;
const SPAWN = { x: 12, y: 9 } as const;

/** Top-left corners of the four symmetric 2x2 pillars (docs/04 §12). */
const FOUR_PILLARS: readonly Vec[] = [
  { x: 4, y: 4 },
  { x: 18, y: 4 },
  { x: 4, y: 12 },
  { x: 18, y: 12 },
];

function buildMap(pillars: readonly Vec[] = []): string[] {
  const blocked = new Set<string>();

  for (const corner of pillars) {
    for (let dy = 0; dy < 2; dy += 1) {
      for (let dx = 0; dx < 2; dx += 1) {
        blocked.add(`${corner.x + dx},${corner.y + dy}`);
      }
    }
  }

  return Array.from({ length: BOARD_HEIGHT }, (_, y) =>
    Array.from({ length: BOARD_WIDTH }, (_, x) => {
      if (x === SPAWN.x && y === SPAWN.y) {
        return 'P';
      }

      return blocked.has(`${x},${y}`) ? '#' : '.';
    }).join(''),
  );
}

const EMPTY_MAP = buildMap();
const PILLAR_MAP = buildMap(FOUR_PILLARS);

function defineLevel(input: LevelDefInput): LevelDef {
  return levelDefSchema.parse(input);
}

/**
 * Campaign chapter 1. Objective targets, par times, hearts, speed curves and
 * star bonuses all live here; no system branch is specific to a single level.
 */
export const chapter1Levels: readonly LevelDef[] = [
  defineLevel({
    id: '1-1',
    chapter: 1,
    index: 1,
    name: '初次连接',
    nameEn: 'First Contact',
    ascii: EMPTY_MAP,
    objectives: [{ type: 'collect', target: 5 }],
    hearts: 3,
    parTimeSec: 40,
    speed: { base: 5.0 },
    food: { normalOnBoard: 1 },
    availablePowerUps: 'none',
  }),
  defineLevel({
    id: '1-2',
    chapter: 1,
    index: 2,
    name: '数据流',
    nameEn: 'Data Stream',
    ascii: EMPTY_MAP,
    objectives: [{ type: 'collect', target: 8 }],
    hearts: 3,
    parTimeSec: 55,
    speed: { base: 5.0, rampPerFood: 0.1, cap: 6.0 },
    food: { normalOnBoard: 1 },
    availablePowerUps: 'none',
  }),
  defineLevel({
    id: '1-3',
    chapter: 1,
    index: 3,
    name: '边界协议',
    nameEn: 'Boundary Protocol',
    ascii: PILLAR_MAP,
    objectives: [{ type: 'collect', target: 10 }],
    hearts: 3,
    parTimeSec: 65,
    speed: { base: 5.5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: 'none',
  }),
  defineLevel({
    id: '1-4',
    chapter: 1,
    index: 4,
    name: '金色信号',
    nameEn: 'Golden Signal',
    ascii: EMPTY_MAP,
    objectives: [{ type: 'golden', target: 3 }],
    hearts: 3,
    parTimeSec: 75,
    speed: { base: 5.5 },
    food: { normalOnBoard: 1, goldenEvery: 4, goldenAtStart: true },
    availablePowerUps: 'none',
  }),
  defineLevel({
    id: '1-5',
    chapter: 1,
    index: 5,
    name: '加速带',
    nameEn: 'Overclock',
    ascii: PILLAR_MAP,
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 3,
    parTimeSec: 85,
    speed: { base: 6.0, rampPerFood: 0.12, cap: 7.5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['surge', 'slow'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '1-6',
    chapter: 1,
    index: 6,
    name: '数据洪流',
    nameEn: 'Data Flood',
    ascii: EMPTY_MAP,
    objectives: [{ type: 'survive', target: 60 }],
    hearts: 3,
    timeLimitSec: 60,
    // ★★/★★★ replace the par-time bonus with "collect at least 8 foods".
    food: { normalOnBoard: 2, secondaryTarget: 8 },
    speed: { base: 5.5, cap: 8.0 },
    availablePowerUps: ['shield', 'trim', 'slow'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
];
