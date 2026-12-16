import { useCallback } from 'react';
import { COMBO_WINDOW_SEC, POWERUPS } from '@/game/core/config';
import { requireLevel } from '@/game/levels/registry';
import { levelObjectiveTexts } from '../campaign/objective-text';
import { formatElapsed, formatScore, formatSpeed } from '../game/format';
import { useScreenNavigation } from '../shell/AppShell';
import { DebugOverlay } from '../shell/DebugOverlay';
import { PowerUpIcon } from '../game/PowerUpIcon';
import { VirtualDpad } from '../game/VirtualDpad';
import { useGame } from '../shell/useGame';

function comboRatio(remainingSec: number): number {
  return Math.min(Math.max(remainingSec / COMBO_WINDOW_SEC, 0), 1);
}

export function GameScreen() {
  const { finishRun, navigate, selectedLevelId, reducedMotion } = useScreenNavigation();
  const level = selectedLevelId ? requireLevel(selectedLevelId) : null;
  const cancelIntro = useCallback(() => navigate('campaign'), [navigate]);
  const {
    canvasRef,
    hud,
    paused,
    intro,
    debugStats,
    beginIntro,
    cancelIntro: cancel,
    togglePause,
    restart,
    pushDirection,
  } = useGame({
    onFinish: finishRun,
    level,
    onCancelIntro: cancelIntro,
    reducedMotion,
  });

  const introOpen = level !== null && intro.stage !== 'done';
  const objectiveTexts = level ? levelObjectiveTexts(level) : [];
  const shieldTimer = hud.powerUps.find((powerUp) => powerUp.id === 'shield') ?? null;
  const timedPowerUps = hud.powerUps
    .filter((powerUp) => powerUp.id !== 'shield')
    .sort((a, b) => b.remainingSec - a.remainingSec)
    .slice(0, 4);

  return (
    <section
      className="screen screen--game game"
      data-testid="screen-game"
      data-phase={hud.phase}
      data-tick={hud.tick}
      aria-labelledby="game-title"
    >
      <header className="game__header">
        <div className="game__heading">
          <p className="eyebrow">
            {level ? `LEVEL ${level.id} // CAMPAIGN` : 'ENDLESS // SECTOR 01'}
          </p>
          <h1 className="game__title" id="game-title" data-testid="game-title">
            {level ? level.name : '无尽'}{' '}
            <span className="game__title-en">
              {level ? (level.nameEn ?? 'CAMPAIGN') : 'ENDLESS'}
            </span>
          </h1>
        </div>
        <button
          className="button button--secondary game__pause-button"
          type="button"
          onClick={togglePause}
          disabled={introOpen}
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
          {shieldTimer ? (
            <span className="hud__shield" data-testid="hud-shield-timer" data-powerup="shield">
              <PowerUpIcon id="shield" size={16} />
              {Math.ceil(shieldTimer.remainingSec)}s
            </span>
          ) : null}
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
        {timedPowerUps.length > 0 ? (
          <div className="hud__powerups" data-testid="hud-powerups">
            {timedPowerUps.map((powerUp) => {
              const config = POWERUPS[powerUp.id];
              const ratio =
                powerUp.durationSec > 0
                  ? Math.min(Math.max(powerUp.remainingSec / powerUp.durationSec, 0), 1)
                  : 0;
              const ending = powerUp.remainingSec <= 1.5;

              return (
                <div
                  className="hud__powerup"
                  data-testid={`hud-powerup-${powerUp.id}`}
                  data-powerup={powerUp.id}
                  data-ending={ending ? 'true' : 'false'}
                  key={powerUp.id}
                  style={{ color: config.color, borderColor: config.color }}
                  aria-label={`${config.name}，剩余 ${Math.ceil(powerUp.remainingSec)} 秒`}
                >
                  <PowerUpIcon id={powerUp.id} size={18} />
                  <span className="hud__powerup-name">{config.name}</span>
                  <span className="hud__powerup-time">{Math.ceil(powerUp.remainingSec)}s</span>
                  <span className="hud__powerup-bar" aria-hidden="true">
                    <span
                      className="hud__powerup-fill"
                      style={{ width: `${ratio * 100}%`, background: config.color }}
                    />
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="game__board">
        <canvas
          ref={canvasRef}
          className="game__canvas"
          data-testid="game-canvas"
          role="application"
          aria-label={
            level
              ? `${level.name} 棋盘。方向键或 WASD 转向，也可滑动或使用虚拟方向键；P 或 Esc 暂停。`
              : '无尽模式棋盘。方向键或 WASD 转向，也可滑动或使用虚拟方向键；P 或 Esc 暂停。'
          }
        />

        {level && intro.stage !== 'done' ? (
          <div
            className="game__overlay game-intro"
            data-testid="level-intro"
            data-stage={intro.stage}
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            role="dialog"
            aria-modal="true"
            aria-label={`${level.id} ${level.name} 开场`}
          >
            <div className="game__overlay-card game-intro__card">
              {intro.stage === 'countdown' ? (
                <>
                  <p className="eyebrow">LINK SYNC // {level.id}</p>
                  <div
                    className="game-intro__count"
                    data-testid="level-intro-count"
                    aria-live="polite"
                  >
                    <span key={intro.value}>{intro.value}</span>
                  </div>
                  <p className="game__overlay-copy">倒计时结束自动开始。按 Esc 取消并返回章节。</p>
                  <div className="game__overlay-actions">
                    <button
                      className="button button--secondary"
                      type="button"
                      data-testid="level-intro-cancel"
                      onClick={cancel}
                    >
                      取消并返回章节 / CANCEL
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="eyebrow">
                    CHAPTER {String(level.chapter).padStart(2, '0')} // LEVEL {level.id}
                  </p>
                  <h2 className="game__overlay-title" id="level-intro-title">
                    {level.name}{' '}
                    <span className="game__overlay-title-en">{level.nameEn ?? 'CAMPAIGN'}</span>
                  </h2>
                  <p className="game-intro__objective" data-testid="level-intro-objective">
                    <span className="game-intro__objective-label">目标</span>{' '}
                    {objectiveTexts.join(' · ')}
                  </p>
                  <ul className="game-intro__tips" aria-label="操作提示">
                    <li>方向键 / WASD 转向</li>
                    <li>P / Esc 暂停 · R 重开</li>
                    <li>Esc 取消开场并返回章节</li>
                  </ul>
                  <div className="game__overlay-actions">
                    <button
                      className="button button--primary"
                      type="button"
                      autoFocus
                      data-testid="level-intro-start"
                      onClick={beginIntro}
                    >
                      开始 / START
                    </button>
                    <button
                      className="button button--secondary"
                      type="button"
                      data-testid="level-intro-back"
                      onClick={cancel}
                    >
                      返回章节 / BACK
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}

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
                {level ? (
                  <button
                    className="button button--secondary"
                    type="button"
                    data-testid="game-chapters-button"
                    onClick={() => navigate('campaign')}
                  >
                    返回章节 / CHAPTERS
                  </button>
                ) : null}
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

      <VirtualDpad disabled={introOpen || paused} onDirection={pushDirection} />

      <footer className="game__footer">
        <span>方向键 / WASD 转向</span>
        <span>滑动 / 虚拟方向键</span>
        <span>P / Esc 暂停</span>
        <span>R 重开</span>
      </footer>
    </section>
  );
}
