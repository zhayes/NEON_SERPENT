import { useEffect, useMemo, useState } from 'react';
import {
  CHAPTERS,
  LEVELS_PER_CHAPTER,
  chapterMeta,
  isChapterUnlocked,
  listCampaignNodes,
  type CampaignLevelNode,
  type CampaignProgress,
} from '../campaign/campaign-catalog';
import { formatScore } from '../game/format';
import { useScreenNavigation } from '../shell/AppShell';

interface CampaignScreenProps {
  /** Optional override for isolated rendering; the app uses the shared context. */
  readonly progress?: CampaignProgress;
}

const MAX_CAMPAIGN_STARS = CHAPTERS.length * LEVELS_PER_CHAPTER * 3;

function LockIcon() {
  return (
    <svg
      className="lock-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path
        d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Stars({ stars }: { readonly stars: number }) {
  return (
    <span className="campaign-stars" aria-hidden="true">
      {[0, 1, 2].map((slot) => (
        <span
          className={
            slot < stars
              ? 'campaign-stars__star campaign-stars__star--filled'
              : 'campaign-stars__star'
          }
          key={slot}
        >
          {slot < stars ? '★' : '☆'}
        </span>
      ))}
    </span>
  );
}

function nodeAriaLabel(node: CampaignLevelNode): string {
  const status = node.unlocked
    ? '可进入'
    : node.hasDefinition
      ? '已锁定'
      : '未解锁，关卡数据待接入';

  return `${node.id} ${node.name}，${status}，${node.stars} / 3 星，最佳分 ${formatScore(
    node.bestScore,
  )}`;
}

export function CampaignScreen({ progress }: CampaignScreenProps = {}) {
  const { navigate, startLevel, campaignProgress } = useScreenNavigation();
  const [selectedChapter, setSelectedChapter] = useState(1);
  const activeProgress = progress ?? campaignProgress;

  const activeMeta = chapterMeta(selectedChapter);
  const activeUnlocked = isChapterUnlocked(selectedChapter, activeProgress);
  const nodes = useMemo(
    () => listCampaignNodes(selectedChapter, activeProgress),
    [selectedChapter, activeProgress],
  );
  const totalStars = useMemo(
    () =>
      Math.min(
        MAX_CAMPAIGN_STARS,
        Object.values(activeProgress).reduce(
          (sum, snapshot) => sum + Math.max(0, Math.min(3, snapshot.stars)),
          0,
        ),
      ),
    [activeProgress],
  );
  const unlockedChapters = useMemo(
    () => CHAPTERS.filter((chapter) => isChapterUnlocked(chapter.number, activeProgress)).length,
    [activeProgress],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }

      event.preventDefault();
      navigate('menu');
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  return (
    <section
      className="screen screen--campaign campaign"
      data-testid="screen-campaign"
      aria-labelledby="campaign-title"
    >
      <header className="campaign__header">
        <div className="campaign__heading">
          <p className="eyebrow">CAMPAIGN // CHAPTER SELECT</p>
          <h1 className="campaign__title" id="campaign-title">
            战役 <span className="campaign__title-en">CAMPAIGN</span>
          </h1>
          <p className="campaign__lead">选择章节与关卡。完成前一关获得 ★ 即可解锁下一关。</p>
        </div>
        <dl className="campaign__summary" aria-label="战役进度">
          <div className="campaign__summary-item">
            <dt>总星数</dt>
            <dd>
              ★ {totalStars} / {MAX_CAMPAIGN_STARS}
            </dd>
          </div>
          <div className="campaign__summary-item">
            <dt>已解锁章</dt>
            <dd>
              {unlockedChapters} / {CHAPTERS.length}
            </dd>
          </div>
        </dl>
      </header>

      <div className="campaign__chapters" role="group" aria-label="章节选择">
        {CHAPTERS.map((chapter) => {
          const unlocked = isChapterUnlocked(chapter.number, activeProgress);
          const selected = chapter.number === selectedChapter;
          const label = `第 ${chapter.number} 章 ${chapter.name} ${chapter.nameEn}，${
            unlocked ? '已解锁' : '未解锁'
          }`;

          return (
            <button
              className="campaign-tab"
              key={chapter.number}
              type="button"
              data-testid={`chapter-tab-${chapter.number}`}
              data-locked={!unlocked}
              aria-pressed={selected}
              aria-label={label}
              onClick={() => setSelectedChapter(chapter.number)}
            >
              <span className="campaign-tab__index" aria-hidden="true">
                {String(chapter.number).padStart(2, '0')}
              </span>
              <span className="campaign-tab__body" aria-hidden="true">
                <span className="campaign-tab__name">{chapter.name}</span>
                <span className="campaign-tab__en">{chapter.nameEn}</span>
              </span>
              {unlocked ? null : (
                <span className="campaign-tab__lock" aria-hidden="true">
                  <LockIcon />
                  <span className="campaign-tab__lock-text">锁定</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        className="panel campaign__panel"
        id={`campaign-chapter-${selectedChapter}`}
        role="region"
        aria-labelledby={`campaign-chapter-title-${selectedChapter}`}
      >
        <header className="campaign__panel-header">
          <div className="campaign__panel-heading">
            <p className="eyebrow">
              CHAPTER {String(selectedChapter).padStart(2, '0')} //{' '}
              {activeUnlocked ? 'UNLOCKED' : 'LOCKED'}
            </p>
            <h2
              className="campaign__chapter-title"
              id={`campaign-chapter-title-${selectedChapter}`}
            >
              {activeMeta.name}{' '}
              <span className="campaign__chapter-title-en">{activeMeta.nameEn}</span>
            </h2>
          </div>
          <p className="campaign__chapter-hint" data-testid="campaign-chapter-hint">
            {activeUnlocked
              ? '完成前一关获得 ★ 即可继续。'
              : '完成上一章全部 6 关（每关 ★≥1）后解锁。'}
          </p>
        </header>

        <ul className="campaign__grid" aria-label={`第 ${selectedChapter} 章关卡`}>
          {nodes.map((node) => (
            <li className="campaign__grid-item" key={node.id}>
              <button
                className="campaign-node"
                type="button"
                data-testid={`level-node-${node.id}`}
                data-locked={!node.unlocked}
                data-defined={node.hasDefinition}
                disabled={!node.unlocked}
                aria-disabled={!node.unlocked}
                aria-label={nodeAriaLabel(node)}
                onClick={() => startLevel(node.id)}
              >
                <span className="campaign-node__top">
                  <span className="campaign-node__id">{node.id}</span>
                  {node.unlocked ? (
                    <span className="campaign-node__state">可进入</span>
                  ) : (
                    <span className="campaign-node__lock">
                      <LockIcon />
                      <span className="campaign-node__lock-text">锁定</span>
                    </span>
                  )}
                </span>

                <span className="campaign-node__name">
                  {node.name}
                  {node.nameEn ? (
                    <span className="campaign-node__name-en">{node.nameEn}</span>
                  ) : null}
                </span>

                <span className="campaign-node__meta">
                  <span className="campaign-node__stars">
                    <Stars stars={node.stars} />
                    <span className="campaign-node__stars-text">{node.stars} / 3 星</span>
                  </span>
                  <span className="campaign-node__best">最佳 {formatScore(node.bestScore)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <footer className="campaign__footer">
        <p className="campaign__footer-hint">Tab 聚焦 · Enter 进入 · Esc 返回</p>
        <button
          className="button button--secondary"
          type="button"
          data-testid="campaign-back-button"
          onClick={() => navigate('menu')}
        >
          返回主菜单 / MENU
        </button>
      </footer>
    </section>
  );
}
