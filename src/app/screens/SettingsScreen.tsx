import { getMetaStore } from '@/state/meta-store';
import type { Settings } from '@/state/save-schema';
import { useScreenNavigation } from '../shell/AppShell';
import { useMetaStore } from '../state/use-meta-store';

const SETTINGS_GROUPS = [
  { label: '画面', detail: '扫描线 / 色盲模式' },
  { label: '操作', detail: '键盘提示 / 触控方案 / 滑动灵敏度' },
  { label: '数据', detail: '导入 / 导出 / 清除进度' },
] as const;

const VOLUME_CONTROLS = [
  { key: 'masterVolume', label: '主音量', detail: 'MASTER', ariaLabel: '主音量' },
  { key: 'musicVolume', label: '音乐', detail: 'MUSIC', ariaLabel: '音乐音量' },
  { key: 'sfxVolume', label: '音效', detail: 'SFX', ariaLabel: '音效音量' },
] as const;

function percent(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

export function SettingsScreen() {
  const {
    navigate,
    reducedMotion,
    systemReducedMotion,
    reducedMotionOverride,
    setReducedMotionOverride,
  } = useScreenNavigation();
  const { save } = useMetaStore();
  const settings = save.settings;
  const updateSettings = (patch: Partial<Settings>): void => {
    getMetaStore().updateSettings(patch);
  };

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
        <p className="screen__lead">
          音频在首次点击或按键后启用；音量与静音会写入本地存档并在刷新后保留。
        </p>
      </header>

      <div className="panel settings-preview" data-testid="settings-audio">
        {VOLUME_CONTROLS.map((control) => {
          const value = settings[control.key];

          return (
            <div className="settings-volume" key={control.key}>
              <label className="settings-volume__label" htmlFor={`settings-${control.key}`}>
                <span>{control.label}</span>
                <span className="settings-volume__en">{control.detail}</span>
              </label>
              <input
                id={`settings-${control.key}`}
                className="settings-volume__range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={percent(value)}
                data-testid={`settings-${control.key}`}
                aria-label={control.ariaLabel}
                aria-valuetext={`${percent(value)}%`}
                onChange={(event) =>
                  updateSettings({ [control.key]: Number(event.currentTarget.value) / 100 })
                }
              />
              <output
                className="settings-volume__value"
                htmlFor={`settings-${control.key}`}
                data-testid={`settings-${control.key}-value`}
              >
                {percent(value)}%
              </output>
            </div>
          );
        })}

        <div className="settings-preview__row">
          <span className="settings-preview__label">静音</span>
          <span className="settings-preview__detail">
            保留当前音量设置，只是不再输出声音；刷新后仍生效。
          </span>
          <button
            className="ghost-button"
            type="button"
            data-testid="settings-mute-toggle"
            aria-pressed={settings.muted}
            onClick={() => updateSettings({ muted: !settings.muted })}
          >
            {settings.muted ? '已静音 / MUTED' : '静音 / MUTE'}
          </button>
        </div>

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
