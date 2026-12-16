import { POWERUPS } from '@/game/core/config';
import type { PowerUpId } from '@/game/levels/schema';

/**
 * Shape + colour + letter triple encoding so the HUD never relies on hue alone
 * (docs/05 §7 colour-blind fallback). Pure presentation; gameplay values are
 * read from the central POWERUPS catalogue.
 */
export function PowerUpIcon({ id, size = 22 }: { id: PowerUpId; size?: number }) {
  const config = POWERUPS[id];
  const label = config.shortLabel;
  const fontSize = label.length > 1 ? 7.2 : 9;

  return (
    <svg
      className="powerup-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      data-powerup-icon={id}
      data-shape={config.shape}
      aria-hidden="true"
      focusable="false"
    >
      <g
        fill="none"
        stroke={config.color}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {config.shape === 'chevrons' ? (
          <>
            <path d="M4 6l4 6-4 6" />
            <path d="M11 6l4 6-4 6" />
          </>
        ) : null}
        {config.shape === 'hourglass' ? (
          <>
            <path d="M6 4h12L7 20h10L6 4z" />
            <path d="M12 10v4" />
          </>
        ) : null}
        {config.shape === 'magnet' ? (
          <>
            <path d="M6 5v8a6 6 0 0012 0V5" />
            <path d="M6 9h4M14 9h4" strokeWidth="3" />
          </>
        ) : null}
        {config.shape === 'ghost' ? (
          <path d="M5 20V10a7 7 0 0114 0v10l-3-2-2 2-2-2-2 2-2-2-3 2z" />
        ) : null}
        {config.shape === 'scissors' ? (
          <>
            <circle cx="7" cy="18" r="2.2" />
            <circle cx="17" cy="18" r="2.2" />
            <path d="M8.6 16.2L19 4M15.4 16.2L5 4" />
          </>
        ) : null}
        {config.shape === 'hexagon' ? <path d="M12 3l7 4v10l-7 4-7-4V7l7-4z" /> : null}
        {config.shape === 'star' ? (
          <path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3z" />
        ) : null}
        {config.shape === 'burst' ? (
          <path d="M12 2l2 5 4-3-1 5 5 3-5 3 1 5-4-3-2 5-2-5-4 3 1-5-5-3 5-3-1-5 4 3 2-5z" />
        ) : null}
        {config.shape === 'clover' ? (
          <>
            <circle cx="8.5" cy="8.5" r="3.2" fill={config.color} stroke="none" />
            <circle cx="15.5" cy="8.5" r="3.2" fill={config.color} stroke="none" />
            <circle cx="8.5" cy="15.5" r="3.2" fill={config.color} stroke="none" />
            <circle cx="15.5" cy="15.5" r="3.2" fill={config.color} stroke="none" />
            <path d="M12 13v8" />
          </>
        ) : null}
      </g>
      <text
        x="12"
        y="15.6"
        textAnchor="middle"
        fontSize={fontSize}
        fontWeight="700"
        fill="#05070f"
        stroke="#05070f"
        strokeWidth="2.4"
        paintOrder="stroke"
        fontFamily="var(--font-mono), monospace"
      >
        {label}
      </text>
    </svg>
  );
}
