import { describe, expect, it } from 'vitest';
import {
  DuplicateLevelIdError,
  LevelRegistry,
  UnknownLevelIdError,
  getLevel,
  listChapter,
  registerLevel,
  registerLevels,
} from '@/game/levels/registry';
import { levelDefSchema, type LevelDef } from '@/game/levels/schema';

const ASCII_ROWS = ['#########', '#.......#', '#...P...#', '#.......#', '#########'];

function makeLevel(id: string, chapter: number, index: number): LevelDef {
  return levelDefSchema.parse({
    id,
    chapter,
    index,
    name: `Level ${id}`,
    ascii: ASCII_ROWS,
    objectives: [{ type: 'collect', target: 5 }],
    speed: { base: 5 },
  });
}

describe('LevelRegistry', () => {
  it('registers and looks up levels by id', () => {
    const level = makeLevel('1-1', 1, 1);
    const registry = new LevelRegistry([level]);

    expect(registry.size).toBe(1);
    expect(registry.has('1-1')).toBe(true);
    expect(registry.getLevel('1-1')).toBe(level);
    expect(registry.requireLevel('1-1')).toBe(level);
    expect(registry.getLevel('9-9')).toBeUndefined();
    expect(() => registry.requireLevel('9-9')).toThrowError(UnknownLevelIdError);
  });

  it('fails fast on a duplicate id', () => {
    const first = makeLevel('1-1', 1, 1);
    const second = makeLevel('1-1', 1, 2);
    const registry = new LevelRegistry([first]);

    expect(() => registry.register(second)).toThrowError(DuplicateLevelIdError);
    expect(() => registry.register(second)).toThrowError(/Duplicate level id "1-1"/);
    expect(registry.size).toBe(1);
    expect(registry.getLevel('1-1')).toBe(first);
  });

  it('fails fast when a batch contains a duplicate id', () => {
    const first = makeLevel('1-1', 1, 1);
    const duplicate = makeLevel('1-1', 1, 2);

    expect(() => new LevelRegistry([first, duplicate])).toThrowError(DuplicateLevelIdError);
  });

  it('does not partially register a failing batch', () => {
    const existing = makeLevel('1-1', 1, 1);
    const fresh = makeLevel('1-2', 1, 2);
    const duplicate = makeLevel('1-1', 1, 3);
    const registry = new LevelRegistry([existing]);

    expect(() => registry.registerAll([fresh, duplicate])).toThrowError(DuplicateLevelIdError);
    expect(registry.size).toBe(1);
    expect(registry.getLevel('1-2')).toBeUndefined();
  });

  it('lists a chapter sorted by index and excludes other chapters', () => {
    const registry = new LevelRegistry([
      makeLevel('1-2', 1, 2),
      makeLevel('2-1', 2, 1),
      makeLevel('1-1', 1, 1),
      makeLevel('1-3', 1, 3),
    ]);

    expect(registry.listChapter(1).map((level) => level.id)).toEqual(['1-1', '1-2', '1-3']);
    expect(registry.listChapter(2).map((level) => level.id)).toEqual(['2-1']);
    expect(registry.listChapter(3)).toEqual([]);
    expect(registry.listLevels().map((level) => level.id)).toEqual(['1-1', '1-2', '1-3', '2-1']);
  });
});

describe('default registry helpers', () => {
  it('registers and exposes levels through module functions', () => {
    const level = makeLevel('1-1', 1, 1);

    expect(registerLevel(level)).toBe(level);
    expect(getLevel('1-1')).toBe(level);
    expect(listChapter(1)).toEqual([level]);
    expect(() => registerLevels([level])).toThrowError(DuplicateLevelIdError);
  });
});
