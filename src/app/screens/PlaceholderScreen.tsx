import { useScreenNavigation, type ScreenId } from '../shell/AppShell';

type PlaceholderId = Exclude<ScreenId, 'menu' | 'settings'>;

interface PlaceholderContent {
  readonly eyebrow: string;
  readonly title: string;
  readonly english: string;
  readonly body: string;
}

const CONTENT: Record<PlaceholderId, PlaceholderContent> = {
  campaign: {
    eyebrow: 'CAMPAIGN // 5 CHAPTERS',
    title: '战役',
    english: 'CAMPAIGN',
    body: '5 章 × 6 关的关卡地图会在 M2 接入。当前先保留屏幕状态与返回路径。',
  },
  game: {
    eyebrow: 'ENDLESS // RUN PREP',
    title: '无尽模式',
    english: 'ENDLESS',
    body: '确定性引擎与键盘操作会在 M1 接入。这里已经是 AppShell 的 game 屏幕。',
  },
  result: {
    eyebrow: 'SIGNAL LOST',
    title: '结算',
    english: 'RESULT',
    body: '分数拆分、最高分与重试流程会在 M1 接入。',
  },
  stats: {
    eyebrow: 'ARCHIVE // LOCAL ONLY',
    title: '统计',
    english: 'STATS',
    body: '游戏时长、食物总数与最高连击会在获得存档系统后汇总展示。',
  },
};

interface PlaceholderScreenProps {
  readonly screen: PlaceholderId;
}

export function PlaceholderScreen({ screen }: PlaceholderScreenProps) {
  const { navigate } = useScreenNavigation();
  const content = CONTENT[screen];

  return (
    <section
      className="screen screen--placeholder"
      data-testid={`screen-${screen}`}
      aria-labelledby={`${screen}-title`}
    >
      <header className="screen__header">
        <p className="eyebrow">{content.eyebrow}</p>
        <h1 className="screen__title" id={`${screen}-title`}>
          {content.title} <span className="screen__title-en">{content.english}</span>
        </h1>
        <p className="screen__lead">{content.body}</p>
      </header>

      <div className="panel placeholder-panel">
        <span className="placeholder-panel__glyph" aria-hidden="true">
          ◇
        </span>
        <p className="placeholder-panel__status">SCREEN / {screen.toUpperCase()}</p>
        {screen === 'game' ? (
          <button
            className="button button--secondary"
            type="button"
            onClick={() => navigate('result')}
          >
            查看结算占位 / RESULT
          </button>
        ) : null}
        {screen === 'result' ? (
          <button
            className="button button--secondary"
            type="button"
            onClick={() => navigate('game')}
          >
            再来一局 / RETRY
          </button>
        ) : null}
      </div>

      <footer className="screen__actions">
        <button className="button button--secondary" type="button" onClick={() => navigate('menu')}>
          返回主菜单 / BACK
        </button>
      </footer>
    </section>
  );
}
