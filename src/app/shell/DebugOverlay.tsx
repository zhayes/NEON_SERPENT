import type { DebugStatsSnapshot } from '@/app/game/types';

interface DebugOverlayProps {
  readonly stats: DebugStatsSnapshot | null;
}

function formatFps(value: number): string {
  return value.toFixed(1);
}

function formatMs(value: number): string {
  return `${value.toFixed(2)} ms`;
}

/**
 * Pure presentation for the read-only debug snapshot. The owning hook keeps
 * the rolling windows and cleans up the game loop; this component has no
 * listeners, timers or mutable state of its own.
 */
export function DebugOverlay({ stats }: DebugOverlayProps) {
  if (!stats) {
    return null;
  }

  return (
    <aside className="debug-overlay" data-testid="debug-overlay" aria-label="调试统计">
      <p className="debug-overlay__title">DEBUG // LIVE</p>
      <dl className="debug-overlay__grid">
        <dt>FPS</dt>
        <dd className="debug-overlay__value" data-testid="debug-fps">
          {formatFps(stats.fps)}
        </dd>

        <dt>TICK 均值</dt>
        <dd className="debug-overlay__value" data-testid="debug-tick-mean">
          {formatMs(stats.tickMeanMs)}
        </dd>

        <dt>TICK 峰值</dt>
        <dd className="debug-overlay__value" data-testid="debug-tick-peak">
          {formatMs(stats.tickPeakMs)}
        </dd>

        <dt>实体数</dt>
        <dd className="debug-overlay__value" data-testid="debug-entities">
          蛇 {stats.snakeLength} / 食 {stats.foodCount}
        </dd>

        <dt>SEED</dt>
        <dd
          className="debug-overlay__value debug-overlay__value--seed"
          data-testid="debug-seed"
          title={stats.seed}
        >
          {stats.seed}
        </dd>

        <dt>PHASE</dt>
        <dd className="debug-overlay__value" data-testid="debug-phase">
          {stats.phase}
        </dd>
      </dl>
    </aside>
  );
}
