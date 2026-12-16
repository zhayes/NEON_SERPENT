/**
 * Chapter 3 — Quantum Corridor (3-1..3-6).
 *
 * Values mirror docs/04-levels-and-campaign.md §6. Phase walls, lasers,
 * conveyors and darkness are all data-driven; the shared central ring stays
 * clear of every hazard so each layout has a deterministic headless route.
 *
 * 3-6's original echo-shadow is M5 scope (docs/11), so M3 ships a 90s
 * survival exam built from the M3 hazard vocabulary and docs/04 records the
 * deferral.
 */
import type { Vec } from '../../core/types';
import { levelDefSchema, type LevelDef, type LevelDefInput } from '../schema';
import { buildAsciiMap, rectCells, type ConveyorSpec, type PortalSpec } from './map-builder';

const SPAWN = { x: 12, y: 9 } as const;

function defineLevel(input: LevelDefInput): LevelDef {
  return levelDefSchema.parse(input);
}

const ROOM_DIVIDERS: readonly Vec[] = (() => {
  const cells: Vec[] = [];

  for (let y = 0; y < 18; y += 1) {
    if (y !== 8 && y !== 10) {
      cells.push({ x: 7, y }, { x: 17, y });
    }
  }

  return cells;
})();

const PHASE_WALLS_3_1: readonly Vec[] = [
  ...rectCells(5, 1, 5, 5),
  ...rectCells(5, 8, 5, 10),
  ...rectCells(5, 13, 5, 16),
  ...rectCells(18, 1, 18, 5),
  ...rectCells(18, 8, 18, 10),
  ...rectCells(18, 13, 18, 16),
  ...rectCells(6, 4, 10, 4),
  ...rectCells(13, 4, 17, 4),
  ...rectCells(6, 14, 10, 14),
  ...rectCells(13, 14, 17, 14),
];

const PORTALS_3_2: readonly PortalSpec[] = [
  { pair: 'A', cell: { x: 2, y: 3 } },
  { pair: 'A', cell: { x: 21, y: 3 } },
  { pair: 'B', cell: { x: 2, y: 14 } },
  { pair: 'B', cell: { x: 21, y: 14 } },
  { pair: 'C', cell: { x: 5, y: 8 } },
  { pair: 'C', cell: { x: 18, y: 9 } },
];

const MINES_3_2: readonly Vec[] = [
  { x: 3, y: 5 },
  { x: 3, y: 12 },
  { x: 20, y: 5 },
  { x: 20, y: 12 },
  { x: 6, y: 2 },
  { x: 16, y: 15 },
];

const LASERS_3_3: LevelDefInput['hazards'] = [
  {
    type: 'laser',
    id: 'laser-3-3-top',
    cells: rectCells(2, 2, 21, 2),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 0,
  },
  {
    type: 'laser',
    id: 'laser-3-3-bottom',
    cells: rectCells(2, 15, 21, 15),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 0.9,
  },
  {
    type: 'laser',
    id: 'laser-3-3-left',
    cells: rectCells(3, 4, 3, 13),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 1.8,
  },
  {
    type: 'laser',
    id: 'laser-3-3-right',
    cells: rectCells(20, 4, 20, 13),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 2.7,
  },
];

const CONVEYORS_3_4: readonly ConveyorSpec[] = [
  ...rectCells(2, 2, 4, 2).map((cell): ConveyorSpec => ({ cell, direction: 'right' })),
  ...rectCells(19, 2, 21, 2).map((cell): ConveyorSpec => ({ cell, direction: 'left' })),
  ...rectCells(2, 15, 4, 15).map((cell): ConveyorSpec => ({ cell, direction: 'right' })),
  ...rectCells(19, 15, 21, 15).map((cell): ConveyorSpec => ({ cell, direction: 'left' })),
  ...rectCells(2, 6, 2, 8).map((cell): ConveyorSpec => ({ cell, direction: 'down' })),
  ...rectCells(21, 9, 21, 11).map((cell): ConveyorSpec => ({ cell, direction: 'up' })),
];

const CHECKER_WALLS: readonly Vec[] = [
  ...rectCells(2, 2, 6, 2),
  ...rectCells(11, 2, 15, 2),
  ...rectCells(19, 2, 22, 2),
  ...rectCells(3, 5, 7, 5),
  ...rectCells(16, 5, 20, 5),
  ...rectCells(3, 13, 7, 13),
  ...rectCells(16, 13, 20, 13),
  ...rectCells(2, 16, 6, 16),
  ...rectCells(11, 16, 15, 16),
  ...rectCells(19, 16, 22, 16),
  ...rectCells(3, 3, 3, 4),
  ...rectCells(21, 3, 21, 4),
  ...rectCells(3, 14, 3, 15),
  ...rectCells(21, 14, 21, 15),
];

const MINES_3_5: readonly Vec[] = [
  { x: 1, y: 3 },
  { x: 6, y: 1 },
  { x: 22, y: 4 },
  { x: 1, y: 14 },
  { x: 6, y: 17 },
  { x: 22, y: 13 },
];

const PHASE_WALLS_3_6: readonly Vec[] = [
  ...rectCells(4, 6, 4, 8),
  ...rectCells(4, 11, 4, 13),
  ...rectCells(19, 6, 19, 8),
  ...rectCells(19, 11, 19, 13),
];

const LASERS_3_6: LevelDefInput['hazards'] = [
  {
    type: 'laser',
    id: 'laser-3-6-top',
    cells: rectCells(2, 2, 21, 2),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 0,
  },
  {
    type: 'laser',
    id: 'laser-3-6-bottom',
    cells: rectCells(2, 15, 21, 15),
    warnSec: 0.75,
    activeSec: 1.5,
    cooldownSec: 2.0,
    offsetSec: 1.1,
  },
];

const MINES_3_6: readonly Vec[] = [
  { x: 6, y: 4 },
  { x: 17, y: 4 },
  { x: 6, y: 13 },
  { x: 17, y: 13 },
  { x: 1, y: 9 },
  { x: 22, y: 9 },
];

function map3_1(): string[] {
  return buildAsciiMap({ spawn: SPAWN, phaseWalls: PHASE_WALLS_3_1 });
}

function map3_2(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: ROOM_DIVIDERS,
    portals: PORTALS_3_2,
    mines: MINES_3_2,
  });
}

function map3_3(): string[] {
  return buildAsciiMap({ spawn: SPAWN });
}

function map3_4(): string[] {
  return buildAsciiMap({ spawn: SPAWN, conveyors: CONVEYORS_3_4 });
}

function map3_5(): string[] {
  return buildAsciiMap({ spawn: SPAWN, walls: CHECKER_WALLS, mines: MINES_3_5 });
}

function map3_6(): string[] {
  return buildAsciiMap({ spawn: SPAWN, phaseWalls: PHASE_WALLS_3_6, mines: MINES_3_6 });
}

export const chapter3Levels: readonly LevelDef[] = [
  defineLevel({
    id: '3-1',
    chapter: 3,
    index: 1,
    name: '相位墙',
    nameEn: 'Phase Wall',
    ascii: map3_1(),
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 3,
    parTimeSec: 90,
    speed: { base: 7.0 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['phase', 'slow'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '3-2',
    chapter: 3,
    index: 2,
    name: '传送陷阱',
    nameEn: 'Portal Trap',
    ascii: map3_2(),
    objectives: [{ type: 'collect', target: 18 }],
    hearts: 3,
    parTimeSec: 105,
    speed: { base: 7.2 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['phase', 'shield'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '3-3',
    chapter: 3,
    index: 3,
    name: '激光栅格',
    nameEn: 'Laser Grid',
    ascii: map3_3(),
    objectives: [{ type: 'collect', target: 18 }],
    hearts: 2,
    parTimeSec: 100,
    speed: { base: 7.5 },
    food: { normalOnBoard: 1 },
    hazards: LASERS_3_3,
    availablePowerUps: ['slow', 'shield'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '3-4',
    chapter: 3,
    index: 4,
    name: '逆向传送带',
    nameEn: 'Reverse Belt',
    ascii: map3_4(),
    objectives: [{ type: 'collect', target: 18 }],
    hearts: 2,
    parTimeSec: 105,
    speed: { base: 7.5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['slow', 'magnet'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '3-5',
    chapter: 3,
    index: 5,
    name: '暗区',
    nameEn: 'Dark Zone',
    ascii: map3_5(),
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 2,
    parTimeSec: 90,
    speed: { base: 7.8 },
    food: { normalOnBoard: 1 },
    modifiers: ['darkness'],
    availablePowerUps: ['magnet', 'shield'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '3-6',
    chapter: 3,
    index: 6,
    name: '量子回响',
    nameEn: 'Quantum Echo',
    ascii: map3_6(),
    objectives: [{ type: 'survive', target: 90 }],
    hearts: 2,
    timeLimitSec: 90,
    speed: { base: 7.5 },
    food: { normalOnBoard: 2, secondaryTarget: 15 },
    hazards: LASERS_3_6,
    availablePowerUps: ['phase', 'shield', 'blast'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
];
