import { formatElapsed, formatScore, formatSpeed } from '../game/format';
import { useScreenNavigation } from '../shell/AppShell';

export function ResultScreen() {
  const { lastResult, bestScore, navigate } = useScreenNavigation();
  const result = lastResult;
  const best = result?.best ?? bestScore;

  return (
    <section
      className="screen screen--result result"
      data-testid="screen-result"
      aria-labelledby="result-title"
    >
      <header className="result__header">
        <p className="eyebrow">RUN OVER // SIGNAL LOST</p>
        <h1 className="result__title" id="result-title">
          信号中断 <span className="result__title-en">SIGNAL LOST</span>
        </h1>
        <p className="result__lead">蛇身已断开。检查路线，再连一次。</p>
      </header>

      <div className="panel result__panel">
        <div className="result__score-block">
          <span className="result__label">本局分数 / SCORE</span>
          <strong className="result__score" data-testid="result-score">
            {formatScore(result?.score ?? 0)}
          </strong>
          {result?.isNewBest ? (
            <span className="result__new-best" data-testid="result-new-best">
              新纪录 / NEW BEST
            </span>
          ) : null}
        </div>

        <div className="result__best" data-testid="result-best">
          <span>内存最高分 / BEST</span>
          <strong>{formatScore(best)}</strong>
        </div>

        <dl className="result__stats">
          <div>
            <dt>食物 / FOOD</dt>
            <dd data-testid="result-foods">{result?.foodsEaten ?? 0}</dd>
          </div>
          <div>
            <dt>最高连击 / MAX COMBO</dt>
            <dd>×{result?.maxCombo ?? 0}</dd>
          </div>
          <div>
            <dt>存活 / TIME</dt>
            <dd>{formatElapsed(result?.elapsedSec ?? 0)}</dd>
          </div>
          <div>
            <dt>速度 / SPEED</dt>
            <dd>{formatSpeed(result?.speedTps ?? 0)}</dd>
          </div>
        </dl>
      </div>

      <footer className="screen__actions result__actions">
        <button
          className="button button--primary"
          type="button"
          onClick={() => navigate('game')}
          data-testid="result-retry-button"
        >
          再来一局 / RETRY
        </button>
        <button
          className="button button--secondary"
          type="button"
          onClick={() => navigate('menu')}
          data-testid="result-menu-button"
        >
          返回主菜单 / MENU
        </button>
      </footer>
    </section>
  );
}