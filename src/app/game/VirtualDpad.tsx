import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Direction } from '@/game/core/types';

const DPAD_BUTTONS: readonly {
  readonly direction: Direction;
  readonly label: string;
  readonly glyph: string;
}[] = [
  { direction: 'up', label: '向上', glyph: '▲' },
  { direction: 'left', label: '向左', glyph: '◀' },
  { direction: 'right', label: '向右', glyph: '▶' },
  { direction: 'down', label: '向下', glyph: '▼' },
];

interface VirtualDpadProps {
  readonly disabled?: boolean;
  onDirection(direction: Direction): void;
}

/**
 * Cross-shaped on-screen controller. It pushes through the same `onDirection`
 * callback as the keyboard and canvas swipe, so all three paths share the
 * engine's two-slot input buffer (invariant 11).
 */
export function VirtualDpad({ disabled = false, onDirection }: VirtualDpadProps) {
  const press =
    (direction: Direction) =>
    (event: ReactPointerEvent<HTMLButtonElement>): void => {
      if (disabled) {
        return;
      }

      // Keep the tap from selecting text or triggering a compatibility click.
      event.preventDefault();
      onDirection(direction);
    };

  return (
    <div
      className="game__touch-controls"
      data-testid="game-dpad"
      role="group"
      aria-label="虚拟方向键"
      data-disabled={disabled ? 'true' : 'false'}
    >
      {DPAD_BUTTONS.map((button) => (
        <button
          key={button.direction}
          className="game__dpad-button"
          type="button"
          data-direction={button.direction}
          data-testid={`dpad-${button.direction}`}
          aria-label={button.label}
          disabled={disabled}
          onPointerDown={press(button.direction)}
        >
          <span aria-hidden="true">{button.glyph}</span>
        </button>
      ))}
      <span className="game__dpad-center" aria-hidden="true" />
    </div>
  );
}
