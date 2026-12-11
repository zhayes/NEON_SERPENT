import { describe, expect, it } from 'vitest';
import { InputBuffer } from '@/game/core/input-buffer';
import type { Direction } from '@/game/core/types';

describe('InputBuffer', () => {
  it('ignores input opposite to the current direction', () => {
    const buffer = new InputBuffer(2);

    expect(buffer.push('left', 'right')).toBe(false);
    expect(buffer.length).toBe(0);
  });

  it('never holds more than two directions', () => {
    const buffer = new InputBuffer(2);

    expect(buffer.push('up', 'right')).toBe(true);
    expect(buffer.push('left', 'right')).toBe(true);
    expect(buffer.length).toBe(2);

    buffer.push('down', 'right');
    expect(buffer.length).toBe(2);
    expect(buffer.pending).toEqual(['left', 'down']);
  });

  it('consumes queued turns in order across ticks', () => {
    const buffer = new InputBuffer(2);
    buffer.push('up', 'right');
    buffer.push('left', 'right');

    expect(buffer.next('right')).toBe('up');
    expect(buffer.next('up')).toBe('left');
    expect(buffer.next('left')).toBeUndefined();
  });

  it('drops a queued reverse turn instead of applying it', () => {
    const buffer = new InputBuffer(2);
    const opposite: Direction = 'left';
    buffer.push(opposite);

    expect(buffer.next('right')).toBeUndefined();
    expect(buffer.length).toBe(0);
  });

  it('clears pending input', () => {
    const buffer = new InputBuffer(2);
    buffer.push('up', 'right');

    buffer.clear();

    expect(buffer.length).toBe(0);
  });
});
