import {
  ACCENT_PRESETS,
  useAppPreferencesStore,
  type MotionLevel,
  type StartPage,
} from '../../store/appPreferencesStore';
import { useThemeStore } from '../../store/themeStore';
import { isDesktopApp } from '../../utils/desktop';
import { SegmentedControl, SettingsRow, SettingsSection, ToggleSwitch } from './SettingsControls';

export default function GeneralSettingsTab() {
  const { prefs, setPref } = useAppPreferencesStore();
  const { theme, setTheme } = useThemeStore();

  return (
    <div className="space-y-6 animate-fade-in">
      <SettingsSection title="启动与工作区" description="配置打开应用时的默认入口和桌面提醒">
        <SettingsRow
          title="启动默认页面"
          description="决定打开 7702 Studio 时首先进入的界面"
          control={
            <SegmentedControl<StartPage>
              value={prefs.startPage}
              onChange={(v) => setPref('startPage', v)}
              options={[
                { value: 'canvas', label: '无限画布' },
                { value: 'agent', label: 'Agent 导航' },
              ]}
            />
          }
        />

        <SettingsRow
          title="桌面系统通知"
          description={
            isDesktopApp()
              ? 'AI 生图、生视频等耗时任务完成后发送系统弹窗通知'
              : '仅在桌面端应用中生效'
          }
          control={
            <ToggleSwitch
              checked={prefs.desktopNotifications}
              onChange={(v) => setPref('desktopNotifications', v)}
              ariaLabel="桌面系统通知"
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="外观与主题" description="自定义主题模式、强调色与全局视觉清晰度">
        <SettingsRow
          title="主题外观"
          description="支持浅色、深色或自动跟随操作系统外观"
          control={
            <SegmentedControl<'light' | 'dark' | 'system'>
              value={theme}
              onChange={(v) => setTheme(v)}
              options={[
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' },
                { value: 'system', label: '跟随系统' },
              ]}
            />
          }
        />

        <SettingsRow
          title="主题强调色"
          description="实时作用于主按钮、选中光晕、连线与 Agent 标识"
          control={
            <div className="flex items-center gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const active = prefs.accentPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPref('accentPreset', preset.id)}
                    className={`w-6 h-6 rounded-full transition-transform hover:scale-110 ${
                      active ? 'ring-2 ring-offset-2 ring-[var(--accent)] scale-110' : ''
                    }`}
                    style={{ background: preset.swatch }}
                    title={preset.label}
                    aria-label={`强调色：${preset.label}`}
                  />
                );
              })}
            </div>
          }
        />

        <SettingsRow
          title="全局界面缩放"
          description="调整标题栏、侧边栏与按钮的整体视觉比例"
          control={
            <SegmentedControl<number>
              value={prefs.uiScale}
              onChange={(v) => setPref('uiScale', v)}
              options={[
                { value: 0.95, label: '紧凑' },
                { value: 1, label: '标准' },
                { value: 1.06, label: '舒适' },
              ]}
            />
          }
        />

        <SettingsRow
          title="高对比度文字增强"
          description="提升正文、次级标签与卡片描边对比度，在 Windows 屏幕上更锐利清晰"
          control={
            <ToggleSwitch
              checked={prefs.highContrastText}
              onChange={(v) => setPref('highContrastText', v)}
              ariaLabel="高对比度文字增强"
            />
          }
        />

        <SettingsRow
          title="动效强度"
          description="调节界面过渡与弹簧物理动画，低配机器可切换为轻柔或无动效"
          control={
            <SegmentedControl<MotionLevel>
              value={prefs.motionLevel}
              onChange={(v) => setPref('motionLevel', v)}
              options={[
                { value: 'full', label: '丝滑弹簧' },
                { value: 'subtle', label: '轻柔简约' },
                { value: 'none', label: '极速无动效' },
              ]}
            />
          }
        />

        <SettingsRow
          title="极光氛围背景"
          description="在 Agent 导航页与容器底层显示柔和动态极光，关闭后更纯净省电"
          control={
            <ToggleSwitch
              checked={prefs.ambientAurora}
              onChange={(v) => setPref('ambientAurora', v)}
              ariaLabel="极光氛围背景"
            />
          }
        />
      </SettingsSection>
    </div>
  );
}
