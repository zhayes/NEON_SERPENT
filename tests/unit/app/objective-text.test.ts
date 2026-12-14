import { describe, expect, it } from 'vitest';
import { levelObjectiveTexts, objectiveText } from '@/app/campaign/objective-text';
import { levelDefSchema, type Objective } from '@/game/levels/schema';

describe('objective presentation text', () => {
  it('derives one sentence per objective type from data', () => {
    expect(objectiveText({ type: 'collect', target: 5 })).toBe('收集 5 个食物');
    expect(objectiveText({ type: 'golden', target: 3 })).toBe('吃到 3 个金色果实');
    expect(objectiveText({ type: 'survive', target: 30 })).toBe('存活 30 秒');
    expect(objectiveText({ type: 'length', target: 12 })).toBe('蛇身长度达到 12 节');
    expect(objectiveText({ type: 'score', target: 1200 })).toBe('得到 1,200 分');
  });

  it('reads every objective from a LevelDef without level-specific strings', () => {
    const objectives: Objective[] = [
      { type: 'collect', target: 10 },
      { type: 'golden', target: 2 },
    ];
    const level = levelDefSchema.parse({
      id: '1-1',
      chapter: 1,
      index: 1,
      name: '测试关',
      ascii: ['#####', '#P..#', '#####'],
      objectives,
      speed: { base: 5 },
    });

    expect(levelObjectiveTexts(level)).toEqual(['收集 10 个食物', '吃到 2 个金色果实']);
  });
});
