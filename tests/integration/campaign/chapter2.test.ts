import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { campaignLevels, chapter2Levels } from '@/game/levels/definitions';
import { validateLevels } from '@/game/levels/validate';
import type { LevelDef } from '@/game/levels/schema';
import { runLevel } from './route';

function startLevel(level: LevelDef): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: `chapter2-mechanics:${level.id}`,
    level,
  });

  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  engine.state.powerUps = [];
  return engine;
}

function findLevel(id: string): LevelDef {
  const level = chapter2Levels.find((entry) => entry.id === id);

  if (!level) {
    throw new Error(`Missing chapter 2 level ${id}`);
  }

  return level;
}

describe('chapter 2 definitions', () => {
  it('matches the docs/04 level table', () => {
    expect(chapter2Levels.map((level) => level.id)).toEqual([
      '2-1',
      '2-2',
      '2-3',
      '2-4',
      '2-5',
      '2-6',
    ]);
    expect(chapter2Levels.map((level) => level.nameEn)).toEqual([
      'Wall Corridor',
      'Fold Space',
      'Hazard Zone',
      'Portal Array',
      'Moving Bulwark',
      'Maze Warden',
    ]);
    expect(chapter2Levels.map((level) => level.objectives[0])).toEqual([
      { type: 'collect', target: 12 },
      { type: 'collect', target: 12 },
      { type: 'collect', target: 15 },
      { type: 'collect', target: 18 },
      { type: 'collect', target: 15 },
      { type: 'collect', target: 15 },
    ]);
    expect(chapter2Levels.map((level) => level.parTimeSec)).toEqual([80, 80, 90, 105, 95, 90]);
    expect(chapter2Levels.map((level) => level.hearts)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(chapter2Levels.map((level) => level.speed)).toEqual([
      { base: 6.0 },
      { base: 6.0 },
      { base: 6.5 },
      { base: 6.5 },
      { base: 7.0 },
      { base: 7.0 },
    ]);
    expect(chapter2Levels.map((level) => level.availablePowerUps)).toEqual([
      ['trim', 'shield'],
      ['magnet'],
      ['shield', 'phase'],
      ['magnet', 'phase'],
      ['slow', 'shield'],
      ['shield', 'blast'],
    ]);
  });

  it('uses 24x18 rectangular ASCII maps', () => {
    for (const level of chapter2Levels) {
      expect(level.ascii).toHaveLength(18);

      for (const row of level.ascii) {
        expect(row).toHaveLength(24);
      }
    }
  });

  it('is registered in the campaign and passes the shared validator', () => {
    expect(campaignLevels.map((level) => level.id)).toEqual([
      '1-1',
      '1-2',
      '1-3',
      '1-4',
      '1-5',
      '1-6',
      '2-1',
      '2-2',
      '2-3',
      '2-4',
      '2-5',
      '2-6',
      '3-1',
      '3-2',
      '3-3',
      '3-4',
      '3-5',
      '3-6',
    ]);
    expect(validateLevels(campaignLevels)).toEqual([]);
  });

  it('starts the engine at the map P spawn on the level-sized board', () => {
    const engine = startLevel(findLevel('2-1'));

    expect(engine.state.board).toEqual({ cols: 24, rows: 18 });
    expect(engine.state.snake.cells[0]).toEqual({ x: 12, y: 9 });
    expect(engine.state.snake.cells).toHaveLength(4);
  });

  it('exposes the chapter mechanics through level data', () => {
    const walls = startLevel(findLevel('2-1')).state.hazards.walls;
    const foldSpace = startLevel(findLevel('2-2')).state.hazards;
    const hazardZone = startLevel(findLevel('2-3')).state.hazards;
    const portalArray = startLevel(findLevel('2-4')).state.hazards;
    const bulwark = startLevel(findLevel('2-5')).state.hazards;
    const warden = startLevel(findLevel('2-6')).state.hazards;

    expect(walls.length).toBeGreaterThan(0);
    expect(foldSpace.portals.map((pair) => pair.pair)).toEqual(['A', 'B']);
    expect(hazardZone.mines).toHaveLength(8);
    expect(portalArray.portals.map((pair) => pair.pair)).toEqual(['A', 'B', 'C', 'D']);
    expect(bulwark.movingBlocks).toHaveLength(4);

    for (const block of bulwark.movingBlocks) {
      expect(block.length).toBe(3);
      expect(block.axis).toBe('horizontal');
      expect(block.periodSec).toBe(6);
    }

    expect(warden.movingBlocks).toHaveLength(2);
    expect(warden.mines).toHaveLength(4);
  });
});

describe('chapter 2 headless completion', () => {
  it.each(chapter2Levels.map((level) => [level.id, level] as const))(
    '%s completes its primary objective with three stars',
    (id, level) => {
      const primary = level.objectives[0];

      if (!primary || primary.type !== 'collect') {
        throw new Error(`Chapter 2 level ${id} is expected to have a collect objective`);
      }

      const run = runLevel(level, primary.target, primary.target + 30);

      expect(run.failure).toBeUndefined();
      expect(run.completion).toMatchObject({ type: 'level:complete', stars: 3 });
      expect(run.engine.state.phase).toBe('complete');
      expect(run.engine.state.objective.completed).toBe(true);
      expect(run.engine.state.objective.failed).toBe(false);
      expect(run.engine.state.stats.damageTaken).toBe(0);
      expect(run.engine.state.objective.progress[0]).toMatchObject({
        type: 'collect',
        target: primary.target,
        current: primary.target,
        completed: true,
      });
    },
  );

  it('fails on the last heart instead of completing', () => {
    const engine = startLevel(findLevel('2-1'));

    for (let heart = 0; heart < 3; heart += 1) {
      engine.debug.damage('obstacle');
    }

    const events = engine.drainEvents();

    expect(engine.state.hearts).toBe(0);
    expect(engine.state.phase).toBe('failed');
    expect(engine.state.objective.failed).toBe(true);
    expect(engine.state.objective.failureReason).toBe('hearts');
    expect(events).toContainEqual({ type: 'level:failed', reason: 'hearts' });
    expect(events.some((event) => event.type === 'level:complete')).toBe(false);
  });
});
