import { CHAPTERS, LEVELS_PER_CHAPTER } from '../campaign/campaign-catalog';
import { useScreenNavigation, type ScreenId } from '../shell/AppShell';

const MAX_CAMPAIGN_STARS = CHAPTERS.length * LEVELS_PER_CHAPTER * 3;

interface MenuEntry {
  readonly label: string;
  readonly english: string;
  readonly hint: string;
  readonly target: Extract<ScreenId, 'campaign' | 'game'>;
}

const MODE_ENTRIES: readonly MenuEntry[] = [
  { label: '战役', english: 'CAMPAIGN', hint: '5 章 × 6 关 · 第 1 章开放', target: 'campaign' },
  { label: '无尽', english: 'ENDLESS', hint: '在深空中尽可能久地存活', target: 'game' },
  { label: '每日', english: 'DAILY', hint: '每日挑战 · 即将开放', target: 'game' },
];

export function MenuScreen() {
  const { navigate, campaignProgress } = useScreenNavigation();
  const totalStars = Object.values(campaignProgress).reduce(
    (sum, snapshot) => sum + Math.max(0, Math.min(3, snapshot.stars)),
    0,
  );
  const progressSummary = [
    { label: '星数', value: `★ ${totalStars} / ${MAX_CAMPAIGN_STARS}` },
    { label: '最高连击', value: '×0' },
    { label: '今日最佳', value: '0' },
  ] as const;

  return (
    <section
      className="screen screen--menu menu"
      data-testid="screen-menu"
      aria-labelledby="menu-title"
    >
      <div className="menu__intro">
        <p className="eyebrow">LINK STABLE // SECTOR 01</p>
        <h1 className="menu__logo" id="menu-title">
          <span className="menu__logo-zh">霓虹蛇行</span>
          <span className="menu__logo-en" data-testid="app-title">
            NEON SERPENT
          </span>
        </h1>
        <p className="menu__tagline">—— 在深空里保持连接 ——</p>
      </div>

      <div className="menu__panel">
        <button
          className="menu-entry menu-entry--primary"
          type="button"
          onClick={() => navigate('game')}
        >
          <span className="menu-entry__arrow" aria-hidden="true">
            ▶
          </span>
          <span className="menu-entry__copy">
            <span className="menu-entry__label">开始游戏</span>
            <span className="menu-entry__english">START RUN</span>
          </span>
          <span className="menu-entry__hint">键盘方向键移动 · P 暂停</span>
        </button>

        <div className="menu__modes" aria-label="游戏模式">
          {MODE_ENTRIES.map((entry) => (
            <button
              className="menu-entry"
              key={entry.english}
              type="button"
              onClick={() => navigate(entry.target)}
            >
              <span className="menu-entry__copy">
                <span className="menu-entry__label">
                  {entry.label}
                  <span className="menu-entry__english"> / {entry.english}</span>
                </span>
                <span className="menu-entry__hint">{entry.hint}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="menu__utility">
          <button className="ghost-button" type="button" onClick={() => navigate('settings')}>
            设置 / SETTINGS
          </button>
          <button className="ghost-button" type="button" onClick={() => navigate('stats')}>
            统计 / STATS
          </button>
        </div>
      </div>

      <dl className="menu__progress" aria-label="进度摘要">
        {progressSummary.map((item) => (
          <div className="menu__progress-item" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
