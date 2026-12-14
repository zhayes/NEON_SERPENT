import { describe, expect, it } from 'vitest';
import { GameEngine } from '@/game/core/engine';
import { chapter1Levels } from '@/game/levels/definitions';

const LEVEL = chapter1Levels[0];

if (!LEVEL) {
  throw new Error('Chapter 1 fixture is missing');
}

function startedEngine(): GameEngine {
  const engine = new GameEngine({
    mode: 'campaign',
    seed: 'score-breakdown',
    level: LEVEL,
  });

  engine.start();
  engine.state.foods = [];
  return engine;
}

function eatNext(engine: GameEngine, kind: 'apple' | 'golden'): void {
  const head = engine.state.snake.cells[0];

  if (!head) {
    throw new Error('Snake has no head');
  }

  engine.placeFood(kind, { x: head.x + 1, y: head.y });
  engine.tick();
}

describe('engine score breakdown', () => {
  it('keeps base + combo - damage penalty equal to the running score', () => {
    const engine = startedEngine();

    eatNext(engine, 'apple');
    eatNext(engine, 'golden');

    const beforeDamage = engine.state.stats;
    expect(beforeDamage.baseScore).toBe(60);
    expect(beforeDamage.comboScore).toBe(50);
    expect(beforeDamage.baseScore + beforeDamage.comboScore).toBe(engine.state.score);

    engine.debug.damage('wall');

    const afterDamage = engine.state.stats;
    expect(afterDamage.damagePenalty).toBe(25);
    expect(afterDamage.baseScore + afterDamage.comboScore - afterDamage.damagePenalty).toBe(
      engine.state.score,
    );
  });

  it('clamps the recorded damage penalty to the points actually removed', () => {
    const engine = startedEngine();

    engine.debug.damage('wall');

    expect(engine.state.score).toBe(0);
    expect(engine.state.stats.damagePenalty).toBe(0);
    expect(
      engine.state.stats.baseScore +
        engine.state.stats.comboScore -
        engine.state.stats.damagePenalty,
    ).toBe(engine.state.score);
  });
});
