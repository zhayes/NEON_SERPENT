import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { campaignLevels, chapter3Levels } from '@/game/levels/definitions';
import type { LevelDef } from '@/game/levels/schema';
import { validateLevels } from '@/game/levels/validate';
import { runLevel } from './route';

function startLevel(level: LevelDef): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: `chapter3-mechanics:${level.id}`,
    level,
  });

  expect(engine.start()).toBe(true);
  engine.state.foods = [];
  engine.state.powerUps = [];
  return engine;
}

function findLevel(id: string): LevelDef {
  const level = chapter3Levels.find((entry) => entry.id === id);

  if (!level) {
    throw new Error(`Missing chapter 3 level ${id}`);
  }

  return level;
}

describe('chapter 3 definitions', () => {
  it('matches the docs/04 level table', () => {
    expect(chapter3Levels.map((level) => level.id)).toEqual([
      '3-1',
      '3-2',
      '3-3',
      '3-4',
      '3-5',
      '3-6',
    ]);
    expect(chapter3Levels.map((level) => level.nameEn)).toEqual([
      'Phase Wall',
      'Portal Trap',
      'Laser Grid',
      'Reverse Belt',
      'Dark Zone',
      'Quantum Echo',
    ]);
    expect(chapter3Levels.map((level) => level.objectives[0])).toEqual([
      { type: 'collect', target: 15 },
      { type: 'collect', target: 18 },
      { type: 'collect', target: 18 },
      { type: 'collect', target: 18 },
      { type: 'collect', target: 15 },
      { type: 'survive', target: 90 },
    ]);
    expect(chapter3Levels.map((level) => level.parTimeSec)).toEqual([
      90,
      105,
      100,
      105,
      90,
      undefined,
    ]);
    expect(chapter3Levels.map((level) => level.hearts)).toEqual([3, 3, 2, 2, 2, 2]);
    expect(chapter3Levels.map((level) => level.speed)).toEqual([
      { base: 7.0 },
      { base: 7.2 },
      { base: 7.5 },
      { base: 7.5 },
      { base: 7.8 },
      { base: 7.5 },
    ]);
    expect(chapter3Levels.map((level) => level.availablePowerUps)).toEqual([
      ['phase', 'slow'],
      ['phase', 'shield'],
      ['slow', 'shield'],
      ['slow', 'magnet'],
      ['magnet', 'shield'],
      ['phase', 'shield', 'blast'],
    ]);
    expect(chapter3Levels[5]?.timeLimitSec).toBe(90);
    expect(chapter3Levels[5]?.food.secondaryTarget).toBe(15);
  });

  it('uses 24x18 rectangular ASCII maps', () => {
    for (const level of chapter3Levels) {
      expect(level.ascii).toHaveLength(18);

      for (const row of level.ascii) {
        expect(row).toHaveLength(24);
      }
    }
  });

  it('is registered in the campaign and passes the shared validator', () => {
    expect(campaignLevels.map((level) => level.id)).toHaveLength(18);
    expect(validateLevels(campaignLevels)).toEqual([]);
  });

  it('exposes the chapter mechanics through level data', () => {
    const phaseWall = startLevel(findLevel('3-1')).state.hazards;
    const portalTrap = startLevel(findLevel('3-2')).state.hazards;
    const laserGrid = startLevel(findLevel('3-3')).state.hazards;
    const reverseBelt = startLevel(findLevel('3-4')).state.hazards;
    const darkZone = startLevel(findLevel('3-5')).state.hazards;
    const darkEngine = startLevel(findLevel('3-5'));
    const quantumEcho = startLevel(findLevel('3-6')).state.hazards;

    expect(phaseWall.phaseWalls.length).toBeGreaterThan(0);
    expect(portalTrap.portals.map((pair) => pair.pair)).toEqual(['A', 'B', 'C']);
    expect(portalTrap.mines).toHaveLength(6);
    expect(laserGrid.lasers).toHaveLength(4);
    expect(reverseBelt.conveyors).toHaveLength(18);
    expect(new Set(reverseBelt.conveyors.map((conveyor) => conveyor.direction))).toEqual(
      new Set(['up', 'down', 'left', 'right']),
    );
    expect(darkZone.mines).toHaveLength(6);
    expect(darkEngine.activeModifiers).toEqual(['darkness']);
    expect(quantumEcho.lasers).toHaveLength(2);

    for (const laser of laserGrid.lasers) {
      expect(laser.warnSec).toBe(0.75);
      expect(laser.activeSec).toBe(1.5);
      expect(laser.cooldownSec).toBe(2.0);
    }
  });
});

describe('chapter 3 headless completion', () => {
  it.each(chapter3Levels.slice(0, 5).map((level) => [level.id, level] as const))(
    '%s completes its primary objective with three stars',
    (id, level) => {
      const primary = level.objectives[0];

      if (!primary || primary.type !== 'collect') {
        throw new Error(`Chapter 3 level ${id} is expected to have a collect objective`);
      }

      const run = runLevel(level, primary.target, primary.target + 30);

      expect(run.failure).toBeUndefined();
      expect(run.completion).toMatchObject({ type: 'level:complete', stars: 3 });
      expect(run.engine.state.phase).toBe('complete');
      expect(run.engine.state.objective.completed).toBe(true);
      expect(run.engine.state.stats.damageTaken).toBe(0);
    },
  );

  it('fails the two-heart laser level on the last hit instead of completing', () => {
    const engine = startLevel(findLevel('3-3'));

    engine.debug.damage('obstacle');
    engine.debug.damage('obstacle');

    const events = engine.drainEvents();

    expect(engine.state.hearts).toBe(0);
    expect(engine.state.phase).toBe('failed');
    expect(engine.state.objective.failed).toBe(true);
    expect(engine.state.objective.failureReason).toBe('hearts');
    expect(events).toContainEqual({ type: 'level:failed', reason: 'hearts' });
    expect(events.some((event) => event.type === 'level:complete')).toBe(false);
  });

  it('3-6 survives 90s with 15 foods and earns three stars', () => {
    const level = findLevel('3-6');
    const run = runLevel(level, 15, 900);

    expect(run.failure).toBeUndefined();
    expect(run.completion).toMatchObject({ type: 'level:complete', stars: 3 });
    expect(run.engine.state.phase).toBe('complete');
    expect(run.engine.state.timeSec).toBeGreaterThanOrEqual(90);
    expect(run.engine.state.stats.foodsEaten).toBe(15);
    expect(run.engine.state.stats.damageTaken).toBe(0);
    expect(run.engine.state.objective.progress[0]).toMatchObject({
      type: 'survive',
      target: 90,
      completed: true,
    });
  });
});
