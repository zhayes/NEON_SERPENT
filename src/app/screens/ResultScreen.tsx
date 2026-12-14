import { useEffect } from 'react';
import { requireLevel } from '@/game/levels/registry';
import { isLevelUnlocked, levelProgress, nextCampaignLevel } from '../campaign/campaign-catalog';
import { failureCopy, type CampaignRunResult } from '../campaign/result-summary';
import { formatElapsed, formatScore, formatSignedScore, formatSpeed } from '../game/format';
import { useScreenNavigation } from '../shell/AppShell';

function Stars({ stars }: { readonly stars: number }) {
  return (
    <div
      className="result__stars"
      data-testid="result-stars"
      data-stars={stars}
      role="img"
      aria-label={`${stars} / 3 星`}
    >
      {[0, 1, 2].map((slot) => (
        <span
          className={slot < stars ? 'result__star result__star--filled' : 'result__star'}
          aria-hidden="true"
          key={slot}
        >
          {slot < stars ? '★' : '☆'}
        </span>
      ))}
    </div>
  );
}

function nextActionHint(
  result: CampaignRunResult,
  nextLevelId: string | null,
  nextUnlocked: boolean,
): string {
  if (result.outcome !== 'complete') {
    return '完成本关并获得至少 1 星后才会解锁下一关。';
  }

  if (!nextLevelId) {
    return '当前内容已到章节末尾，下一关尚未开放。';
  }

  if (!nextUnlocked) {
    return `下一关 ${nextLevelId} 尚未解锁：先完成前置关卡。`;
  }

  return `下一关 ${nextLevelId} 已解锁。`;
}

function CampaignResultScreen({ result }: { readonly result: CampaignRunResult }) {
  const { campaignProgress, navigate, startLevel } = useScreenNavigation();
  const level = requireLevel(result.levelId);
  const best = levelProgress(campaignProgress, level.id).bestScore;
  const nextLevel = nextCampaignLevel(level);
  const nextUnlocked = nextLevel ? isLevelUnlocked(nextLevel, campaignProgress) : false;
  const canNext = result.outcome === 'complete' && nextLevel !== null && nextUnlocked;
  const failure = failureCopy(result.outcome === 'failed' ? result.failReason : null);
  const hint = nextActionHint(result, nextLevel?.id ?? null, nextUnlocked);
  const completed = result.outcome === 'complete';

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        navigate('campaign');
        return;
      }

      if (event.key !== 'Enter') {
        return;
      }

      // Let the focused button's native Enter activation win (Tab → Enter).
      if (event.target instanceof HTMLElement && event.target.closest('button')) {
        return;
      }

      event.preventDefault();

      if (event.repeat) {
        return;
      }

      if (canNext && nextLevel) {
        startLevel(nextLevel.id);
      } else {
        startLevel(level.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canNext, level.id, navigate, nextLevel, startLevel]);

  return (
    <section
      className="screen screen--result result"
      data-testid="screen-result"
      data-outcome={result.outcome}
      data-level-id={level.id}
      aria-labelledby="result-title"
    >
      <header className="result__header">
        <p className="eyebrow">
          LEVEL {level.id} // {completed ? 'LINK STABLE' : 'SIGNAL LOST'}
        </p>
        <h1 className="result__title" id="result-title">
          {completed ? '关卡完成' : '信号中断'}{' '}
          <span className="result__title-en">{completed ? 'LINK STABLE' : 'SIGNAL LOST'}</span>
        </h1>
        <p className="result__lead">
          {completed
            ? `${level.name} 已连接，链路保持稳定。`
            : failure
              ? failure.title
              : '链路中断，请重试。'}
        </p>
      </header>

      <div className="panel result__panel">
        <Stars stars={result.stars} />

        <div className="result__score-block">
          <span className="result__label">本关总分 / TOTAL</span>
          <strong className="result__score" data-testid="result-score">
            {formatScore(result.breakdown.total)}
          </strong>
          {result.isNewBest ? (
            <span className="result__new-best" data-testid="result-new-best">
              新纪录 / NEW BEST
            </span>
          ) : null}
        </div>

        <dl className="result__breakdown" data-testid="result-breakdown" aria-label="分数拆分">
          <div>
            <dt>基础分 / BASE</dt>
            <dd data-testid="result-breakdown-base">{formatSignedScore(result.breakdown.base)}</dd>
          </div>
          <div>
            <dt>连击 / COMBO</dt>
            <dd data-testid="result-breakdown-combo">
              {formatSignedScore(result.breakdown.combo)}
            </dd>
          </div>
          <div>
            <dt>时间 / TIME</dt>
            <dd data-testid="result-breakdown-time">{formatSignedScore(result.breakdown.time)}</dd>
          </div>
          <div>
            <dt>额外 / EXTRA</dt>
            <dd data-testid="result-breakdown-extra">
              {formatSignedScore(result.breakdown.extra)}
            </dd>
          </div>
        </dl>

        <div className="result__best" data-testid="result-best">
          <span>最佳 / BEST</span>
          <strong data-testid="result-best-score">{formatScore(best)}</strong>
        </div>

        {failure ? (
          <div
            className="result__fail"
            data-testid="result-fail-reason"
            data-fail-reason={result.failReason}
            role="alert"
          >
            <strong>{failure.title}</strong>
            <span>{failure.detail}</span>
          </div>
        ) : null}

        <p
          className={canNext ? 'result__hint result__hint--ready' : 'result__hint'}
          id="result-next-hint"
          data-testid="result-next-hint"
        >
          {hint}
        </p>
      </div>

      <footer className="screen__actions result__actions">
        <button
          className="button button--primary"
          type="button"
          data-testid="result-next-button"
          disabled={!canNext}
          aria-disabled={!canNext}
          aria-describedby={canNext ? undefined : 'result-next-hint'}
          autoFocus={canNext}
          onClick={() => {
            if (nextLevel) {
              startLevel(nextLevel.id);
            }
          }}
        >
          下一关 / NEXT
        </button>
        <button
          className="button button--secondary"
          type="button"
          data-testid="result-retry-button"
          autoFocus={!canNext}
          onClick={() => startLevel(level.id)}
        >
          重试 / RETRY
        </button>
        <button
          className="button button--secondary"
          type="button"
          data-testid="result-chapters-button"
          data-result-action="chapters"
          onClick={() => navigate('campaign')}
        >
          返回战役 / CHAPTERS
        </button>
      </footer>
    </section>
  );
}

function EndlessResultScreen() {
  const { lastResult, bestScore, navigate } = useScreenNavigation();
  const result = lastResult;
  const best = result?.best ?? bestScore;

  return (
    <section
      className="screen screen--result result"
      data-testid="screen-result"
      data-outcome="failed"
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
          <strong data-testid="result-best-score">{formatScore(best)}</strong>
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

export function ResultScreen() {
  const { lastCampaignResult } = useScreenNavigation();

  return lastCampaignResult ? (
    <CampaignResultScreen result={lastCampaignResult} />
  ) : (
    <EndlessResultScreen />
  );
}
