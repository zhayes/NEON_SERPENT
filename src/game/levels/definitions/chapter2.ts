/**
 * Chapter 2 — Maze Echo (2-1..2-6).
 *
 * Values mirror docs/04-levels-and-campaign.md §5. Every map keeps a clear
 * central ring (x 8..16, y 6..12) so the headless completion suite can prove
 * each layout is winnable without depending on random drops, while the themed
 * walls, portals, mines and moving walls live in the outer bands.
 *
 * 2-6 originally called for a rival snake; rivals are M4 scope (docs/11), so
 * M3 ships a deterministic maze-plus-moving-walls exam and docs/04 records the
 * deferral instead of half-implementing the AI.
 */
import type { Vec } from '../../core/types';
import { levelDefSchema, type LevelDef, type LevelDefInput } from '../schema';
import { buildAsciiMap, rectCells, ringCells, type PortalSpec } from './map-builder';

const SPAWN = { x: 12, y: 9 } as const;

function defineLevel(input: LevelDefInput): LevelDef {
  return levelDefSchema.parse(input);
}

const CROSS_WALLS: readonly Vec[] = [
  ...rectCells(1, 3, 6, 4),
  ...rectCells(17, 3, 22, 4),
  ...rectCells(1, 8, 6, 9),
  ...rectCells(17, 8, 22, 9),
  ...rectCells(10, 1, 11, 4),
  ...rectCells(10, 13, 11, 16),
  ...rectCells(3, 6, 3, 7),
  ...rectCells(20, 6, 20, 7),
  ...rectCells(3, 10, 3, 11),
  ...rectCells(20, 10, 20, 11),
];

const CROSS_WALLS_NO_SOUTH_ARM: readonly Vec[] = CROSS_WALLS.filter(
  (cell) => !(cell.x >= 10 && cell.x <= 11 && cell.y >= 13),
);

const FOUR_PILLARS: readonly Vec[] = [
  ...rectCells(3, 3, 4, 4),
  ...rectCells(19, 3, 20, 4),
  ...rectCells(3, 13, 4, 14),
  ...rectCells(19, 13, 20, 14),
];

const ROOM_DIVIDERS: readonly Vec[] = (() => {
  const cells: Vec[] = [];

  for (let y = 0; y < 18; y += 1) {
    if (y !== 8 && y !== 10) {
      cells.push({ x: 7, y }, { x: 17, y });
    }
  }

  return cells;
})();

const RING_WALLS: readonly Vec[] = ringCells(2, 1, 21, 16).filter((cell) => {
  if (cell.y === 1 && (cell.x === 11 || cell.x === 12)) {
    return false;
  }

  if (cell.y === 16 && (cell.x === 11 || cell.x === 12)) {
    return false;
  }

  if (cell.x === 2 && (cell.y === 8 || cell.y === 9)) {
    return false;
  }

  if (cell.x === 21 && (cell.y === 8 || cell.y === 9)) {
    return false;
  }

  return true;
});

const MOVING_WALLS: LevelDefInput['hazards'] = [
  {
    type: 'moving-block',
    id: 'mb-2-5-a',
    length: 3,
    from: { x: 2, y: 2 },
    to: { x: 20, y: 2 },
    axis: 'horizontal',
    periodSec: 6,
  },
  {
    type: 'moving-block',
    id: 'mb-2-5-b',
    length: 3,
    from: { x: 20, y: 4 },
    to: { x: 2, y: 4 },
    axis: 'horizontal',
    periodSec: 6,
  },
  {
    type: 'moving-block',
    id: 'mb-2-5-c',
    length: 3,
    from: { x: 2, y: 14 },
    to: { x: 20, y: 14 },
    axis: 'horizontal',
    periodSec: 6,
  },
  {
    type: 'moving-block',
    id: 'mb-2-5-d',
    length: 3,
    from: { x: 20, y: 15 },
    to: { x: 2, y: 15 },
    axis: 'horizontal',
    periodSec: 6,
  },
];

const PORTALS_2_2: readonly PortalSpec[] = [
  { pair: 'A', cell: { x: 2, y: 3 } },
  { pair: 'A', cell: { x: 21, y: 3 } },
  { pair: 'B', cell: { x: 2, y: 14 } },
  { pair: 'B', cell: { x: 21, y: 14 } },
];

const PORTALS_2_4: readonly PortalSpec[] = [
  { pair: 'A', cell: { x: 1, y: 8 } },
  { pair: 'A', cell: { x: 4, y: 8 } },
  { pair: 'B', cell: { x: 22, y: 9 } },
  { pair: 'B', cell: { x: 19, y: 9 } },
  { pair: 'C', cell: { x: 11, y: 0 } },
  { pair: 'C', cell: { x: 11, y: 3 } },
  { pair: 'D', cell: { x: 12, y: 17 } },
  { pair: 'D', cell: { x: 12, y: 14 } },
];

const MINES_2_3: readonly Vec[] = [
  { x: 2, y: 6 },
  { x: 6, y: 2 },
  { x: 21, y: 6 },
  { x: 17, y: 2 },
  { x: 2, y: 11 },
  { x: 6, y: 15 },
  { x: 21, y: 11 },
  { x: 17, y: 15 },
];

const MINES_2_6: readonly Vec[] = [
  { x: 2, y: 6 },
  { x: 21, y: 6 },
  { x: 2, y: 11 },
  { x: 21, y: 11 },
];

function map2_1(): string[] {
  return buildAsciiMap({ spawn: SPAWN, walls: CROSS_WALLS });
}

function map2_2(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: ROOM_DIVIDERS,
    portals: PORTALS_2_2,
  });
}

function map2_3(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: FOUR_PILLARS,
    mines: MINES_2_3,
  });
}

function map2_4(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: RING_WALLS,
    portals: PORTALS_2_4,
  });
}

function map2_5(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: [...rectCells(3, 7, 4, 8), ...rectCells(19, 7, 20, 8)],
  });
}

function map2_6(): string[] {
  return buildAsciiMap({
    spawn: SPAWN,
    walls: CROSS_WALLS_NO_SOUTH_ARM,
    mines: MINES_2_6,
  });
}

export const chapter2Levels: readonly LevelDef[] = [
  defineLevel({
    id: '2-1',
    chapter: 2,
    index: 1,
    name: '墙之回廊',
    nameEn: 'Wall Corridor',
    ascii: map2_1(),
    objectives: [{ type: 'collect', target: 12 }],
    hearts: 3,
    parTimeSec: 80,
    speed: { base: 6.0 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['trim', 'shield'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '2-2',
    chapter: 2,
    index: 2,
    name: '折叠空间',
    nameEn: 'Fold Space',
    ascii: map2_2(),
    objectives: [{ type: 'collect', target: 12 }],
    hearts: 3,
    parTimeSec: 80,
    speed: { base: 6.0 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['magnet'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '2-3',
    chapter: 2,
    index: 3,
    name: '危险地带',
    nameEn: 'Hazard Zone',
    ascii: map2_3(),
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 3,
    parTimeSec: 90,
    speed: { base: 6.5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['shield', 'phase'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '2-4',
    chapter: 2,
    index: 4,
    name: '传送门阵',
    nameEn: 'Portal Array',
    ascii: map2_4(),
    objectives: [{ type: 'collect', target: 18 }],
    hearts: 3,
    parTimeSec: 105,
    speed: { base: 6.5 },
    food: { normalOnBoard: 1 },
    availablePowerUps: ['magnet', 'phase'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '2-5',
    chapter: 2,
    index: 5,
    name: '移动壁垒',
    nameEn: 'Moving Bulwark',
    ascii: map2_5(),
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 3,
    parTimeSec: 95,
    speed: { base: 7.0 },
    food: { normalOnBoard: 1 },
    hazards: MOVING_WALLS,
    availablePowerUps: ['slow', 'shield'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
  defineLevel({
    id: '2-6',
    chapter: 2,
    index: 6,
    name: '迷宫守卫',
    nameEn: 'Maze Warden',
    ascii: map2_6(),
    objectives: [{ type: 'collect', target: 15 }],
    hearts: 3,
    parTimeSec: 90,
    speed: { base: 7.0 },
    food: { normalOnBoard: 1 },
    hazards: [
      {
        type: 'moving-block',
        id: 'mb-2-6-a',
        length: 3,
        from: { x: 2, y: 5 },
        to: { x: 20, y: 5 },
        axis: 'horizontal',
        periodSec: 6,
      },
      {
        type: 'moving-block',
        id: 'mb-2-6-b',
        length: 3,
        from: { x: 2, y: 15 },
        to: { x: 20, y: 15 },
        axis: 'horizontal',
        periodSec: 6,
      },
    ],
    availablePowerUps: ['shield', 'blast'],
    powerUpSpawn: { minSec: 12, maxSec: 18 },
  }),
];
