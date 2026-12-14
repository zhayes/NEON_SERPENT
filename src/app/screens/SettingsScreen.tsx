import { useScreenNavigation } from '../shell/AppShell';

const SETTINGS_GROUPS = [
  { label: '音频', detail: '主音量 / 音乐 / 音效' },
  { label: '画面', detail: '扫描线 / 色盲模式' },
  { label: '操作', detail: '键盘提示 / 触控方案 / 滑动灵敏度' },
  { label: '数据', detail: '导入 / 导出 / 清除进度' },
] as const;

export function SettingsScreen() {
  const {
    navigate,
    reducedMotion,
    systemReducedMotion,
    reducedMotionOverride,
    setReducedMotionOverride,
  } = useScreenNavigation();

  return (
    <section
      className="screen screen--settings"
      data-testid="screen-settings"
      aria-labelledby="settings-title"
    >
      <header className="screen__header">
        <p className="eyebrow">SYSTEM // CONFIG</p>
        <h1 className="screen__title" id="settings-title">
          设置 <span className="screen__title-en">SETTINGS</span>
        </h1>
        <p className="screen__lead">选项将在后续里程碑逐步开放；当前为 M0 占位界面。</p>
      </header>

      <div className="panel settings-preview">
        {SETTINGS_GROUPS.map((group) => (
          <div className="settings-preview__row" key={group.label}>
            <span className="settings-preview__label">{group.label}</span>
            <span className="settings-preview__detail">{group.detail}</span>
            <span className="settings-preview__state">即将开放</span>
          </div>
        ))}

        <div className="settings-preview__row">
          <span className="settings-preview__label">减少动态</span>
          <span className="settings-preview__detail">
            关闭缩放、闪烁与震动；系统偏好开启时始终生效。
            {systemReducedMotion ? ' 当前：系统已开启。' : ''}
          </span>
          <button
            className="ghost-button"
            type="button"
            data-testid="settings-reduced-motion"
            aria-pressed={reducedMotion}
            disabled={systemReducedMotion}
            onClick={() => setReducedMotionOverride(!reducedMotionOverride)}
          >
            {reducedMotion ? '已开启' : '已关闭'}
          </button>
        </div>
      </div>

      <footer className="screen__actions">
        <button className="button button--secondary" type="button" onClick={() => navigate('menu')}>
          返回主菜单 / BACK
        </button>
      </footer>
    </section>
  );
}
