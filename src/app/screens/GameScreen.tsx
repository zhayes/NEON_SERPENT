import { COMBO_WINDOW_SEC } from '@/game/core/config';
import { formatElapsed, formatScore, formatSpeed } from '../game/format';
import { useScreenNavigation } from '../shell/AppShell';
import { DebugOverlay } from '../shell/DebugOverlay';
import { useEndlessGame } from '../shell/useGame';

function comboRatio(remainingSec: number): number {
  return Math.min(Math.max(remainingSec / COMBO_WINDOW_SEC, 0), 1);
}

export function GameScreen() {
  const { finishRun, navigate } = useScreenNavigation();
  const { canvasRef, hud, paused, debugStats, togglePause, restart } = useEndlessGame({
    onFinish: finishRun,
  });

  return (
    <section
      className="screen screen--game game"
      data-testid="screen-game"
      aria-labelledby="game-title"
    >
      <header className="game__header">
        <div className="game__heading">
          <p className="eyebrow">ENDLESS // SECTOR 01</p>
          <h1 className="game__title" id="game-title">
            无尽 <span className="game__title-en">ENDLESS</span>
          </h1>
        </div>
        <button
          className="button button--secondary game__pause-button"
          type="button"
          onClick={togglePause}
          aria-pressed={paused}
          data-testid="game-pause-button"
        >
          {paused ? '继续 / RESUME' : '暂停 / PAUSE'}
        </button>
      </header>

      <div className="hud" data-testid="game-hud" aria-label="本局状态">
        <div className="hud__cell hud__cell--score">
          <span className="hud__label">分数 / SCORE</span>
          <strong className="hud__value hud__value--large" data-testid="hud-score">
            {formatScore(hud.score)}
          </strong>
        </div>
        <div className="hud__cell hud__cell--combo">
          <span className="hud__label">连击 / COMBO</span>
          <strong className="hud__value hud__value--combo" data-testid="hud-combo">
            ×{hud.multiplier}
          </strong>
          <span className="hud__bar" aria-hidden="true">
            <span
              className="hud__bar-fill"
              style={{ width: `${comboRatio(hud.comboRemainingSec) * 100}%` }}
            />
          </span>
        </div>
        <div className="hud__cell">
          <span className="hud__label">生命 / LIFE</span>
          <strong className="hud__value hud__value--hearts" data-testid="hud-hearts">
            {hud.hearts > 0 ? '♥'.repeat(hud.hearts) : '—'}
          </strong>
        </div>
        <div className="hud__cell">
          <span className="hud__label">存活 / TIME</span>
          <strong className="hud__value" data-testid="hud-time">
            {formatElapsed(hud.elapsedSec)}
          </strong>
        </div>
        <div className="hud__cell">
          <span className="hud__label">速度 / SPEED</span>
          <strong className="hud__value" data-testid="hud-speed">
            {formatSpeed(hud.speedTps)}
          </strong>
        </div>
      </div>

      <div className="game__board">
        <canvas
          ref={canvasRef}
          className="game__canvas"
          data-testid="game-canvas"
          role="application"
          aria-label="无尽模式棋盘。方向键或 WASD 转向，P 或 Esc 暂停。"
        />

        {paused ? (
          <div className="game__overlay" data-testid="game-pause-overlay" role="dialog" aria-modal>
            <div className="game__overlay-card">
              <p className="eyebrow">RUN SUSPENDED</p>
              <h2 className="game__overlay-title">
                暂停 <span className="game__overlay-title-en">PAUSED</span>
              </h2>
              <p className="game__overlay-copy">链路已冻结，恢复后从同一格继续。</p>
              <div className="game__overlay-actions">
                <button
                  className="button button--primary"
                  type="button"
                  onClick={togglePause}
                  data-testid="game-resume-button"
                >
                  继续 / RESUME
                </button>
                <button className="button button--secondary" type="button" onClick={restart}>
                  重开 / RESTART
                </button>
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => navigate('menu')}
                >
                  返回菜单 / MENU
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {debugStats ? <DebugOverlay stats={debugStats} /> : null}

      <footer className="game__footer">
        <span>方向键 / WASD 转向</span>
        <span>P / Esc 暂停</span>
        <span>R 重开</span>
      </footer>
    </section>
  );
}
