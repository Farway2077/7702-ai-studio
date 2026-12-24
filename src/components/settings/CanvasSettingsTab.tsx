import {
  useAppPreferencesStore,
  type WheelBehavior,
} from '../../store/appPreferencesStore';
import { useCanvasStore } from '../../store/canvasStore';
import type { CanvasGridMode, CanvasToolMode, CanvasWireStyle } from '../../types';
import { SegmentedControl, SettingsRow, SettingsSection, ToggleSwitch } from './SettingsControls';

export default function CanvasSettingsTab() {
  const { prefs, setPref } = useAppPreferencesStore();
  const canvasPrefs = useCanvasStore((s) => s.preferences);
  const setCanvasPref = useCanvasStore((s) => s.setPreference);

  return (
    <div className="space-y-6 animate-fade-in">
      <SettingsSection
        title="画布文字清晰度与渲染"
        description="优化 Windows 高分屏与非 100% 缩放下的文字锐利度"
      >
        <SettingsRow
          title="超清文字重栅格化"
          description="停止平移/缩放后自动释放 GPU 模糊缓存并对齐物理像素，确保卡片文字锐利不发虚"
          control={
            <ToggleSwitch
              checked={prefs.crispTextRendering}
              onChange={(v) => setPref('crispTextRendering', v)}
              ariaLabel="超清文字重栅格化"
            />
          }
        />

        <SettingsRow
          title="画布卡片默认字号"
          description="放大或微调画布笔记、便签、AI 回答与提示词的阅读字号"
          control={
            <SegmentedControl<number>
              value={prefs.canvasFontSize}
              onChange={(v) => setPref('canvasFontSize', v)}
              options={[
                { value: 13, label: '13px' },
                { value: 14, label: '14px' },
                { value: 15.5, label: '15.5px' },
                { value: 17, label: '17px' },
              ]}
            />
          }
        />

        {/* Live crisp typography preview */}
        <div className="px-4 py-3 bg-[var(--surface-elevated)]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">
            画布卡片实时清晰度预览
          </div>
          <div
            className="rounded-[10px] border border-default px-3.5 py-2.5 bg-[var(--bg-subtle)] text-primary leading-relaxed"
            style={{ fontSize: `${prefs.canvasFontSize}px` }}
          >
            <div className="font-semibold mb-0.5">示例卡片 · 赛博朋克短片分镜</div>
            <div className="text-secondary">
              清晰锐利的中英文排版预览：Cinematic neon rain reflections, 35mm anamorphic lens.
            </div>
          </div>
        </div>

        <SettingsRow
          title="新建画布默认缩放"
          description="100% 原生像素比例可获得最锐利的字体边缘"
          control={
            <SegmentedControl<number>
              value={prefs.defaultCanvasScale}
              onChange={(v) => setPref('defaultCanvasScale', v)}
              options={[
                { value: 1, label: '100%' },
                { value: 0.9, label: '90%' },
                { value: 0.85, label: '85%' },
              ]}
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="操作手感与镜头物理" description="自定义滚轮、平移惯性与弹簧镜头行为">
        <SettingsRow
          title="左键空白处默认行为"
          description="默认左键直接拖动画布，右键打开菜单；按住 Shift + 左键或按 V 随时拉框多选"
          control={
            <SegmentedControl<CanvasToolMode>
              value={prefs.defaultToolMode}
              onChange={(v) => setPref('defaultToolMode', v)}
              options={[
                { value: 'pan', label: '拖动画布 (H)' },
                { value: 'select', label: '拉框多选 (V)' },
              ]}
            />
          }
        />

        <SettingsRow
          title="鼠标滚轮行为"
          description="鼠标党推荐直接缩放；笔记本触控板用户可改为滚轮平移 + Ctrl 缩放"
          control={
            <SegmentedControl<WheelBehavior>
              value={prefs.wheelBehavior}
              onChange={(v) => setPref('wheelBehavior', v)}
              options={[
                { value: 'zoom', label: '滚轮缩放' },
                { value: 'pan', label: '滚轮平移' },
              ]}
            />
          }
        />

        <SettingsRow
          title={`滚轮缩放灵敏度 (${prefs.wheelZoomSpeed.toFixed(1)}×)`}
          description="调节每次滚轮刻度缩放的幅度"
          control={
            <div className="flex items-center gap-2.5 w-44">
              <span className="text-[10px] text-tertiary">慢</span>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.1}
                value={prefs.wheelZoomSpeed}
                onChange={(e) => setPref('wheelZoomSpeed', Number(e.target.value))}
                className="flex-1 accent-[var(--accent)]"
                aria-label="滚轮缩放灵敏度"
              />
              <span className="text-[10px] text-tertiary">快</span>
            </div>
          }
        />

        <SettingsRow
          title="惯性滑行平移"
          description="抓手拖动后松手呈现平滑阻尼滑行效果"
          control={
            <ToggleSwitch
              checked={prefs.inertialPan}
              onChange={(v) => setPref('inertialPan', v)}
              ariaLabel="惯性滑行平移"
            />
          }
        />

        <SettingsRow
          title="弹簧镜头飞跃"
          description="聚焦节点、适应视图与 Agent 自动编排时平滑过渡镜头"
          control={
            <ToggleSwitch
              checked={prefs.smoothCameraFlight}
              onChange={(v) => setPref('smoothCameraFlight', v)}
              ariaLabel="弹簧镜头飞跃"
            />
          }
        />
      </SettingsSection>

      <SettingsSection title="网格、连线与界面辅助">
        <SettingsRow
          title="背景网格样式"
          control={
            <SegmentedControl<CanvasGridMode>
              value={canvasPrefs.gridMode}
              onChange={(v) => setCanvasPref('gridMode', v)}
              options={[
                { value: 'dots', label: '点阵' },
                { value: 'lines', label: '网格线' },
                { value: 'none', label: '纯净' },
              ]}
            />
          }
        />

        <SettingsRow
          title="节点连线样式"
          control={
            <SegmentedControl<CanvasWireStyle>
              value={canvasPrefs.wireStyle}
              onChange={(v) => setCanvasPref('wireStyle', v)}
              options={[
                { value: 'bezier', label: '贝塞尔' },
                { value: 'step', label: '折线' },
                { value: 'straight', label: '直线' },
              ]}
            />
          }
        />

        <SettingsRow
          title="智能对齐与网格吸附"
          description="拖动卡片时显示粉色对齐参考线（按住 Alt 可临时忽略吸附）"
          control={
            <ToggleSwitch
              checked={canvasPrefs.snapEnabled}
              onChange={(v) => setCanvasPref('snapEnabled', v)}
              ariaLabel="智能对齐吸附"
            />
          }
        />

        <SettingsRow
          title="网格吸附步长"
          control={
            <SegmentedControl<number>
              value={prefs.gridSnapStep}
              onChange={(v) => setPref('gridSnapStep', v)}
              options={[
                { value: 10, label: '10px' },
                { value: 20, label: '20px' },
                { value: 40, label: '40px' },
              ]}
            />
          }
        />

        <SettingsRow
          title="显示右下角交互小地图"
          control={
            <ToggleSwitch
              checked={canvasPrefs.showMinimap}
              onChange={(v) => setCanvasPref('showMinimap', v)}
              ariaLabel="显示小地图"
            />
          }
        />

        <SettingsRow
          title="启动画布时默认展开右侧 Agent 面板"
          description="关闭后默认全屏纯净画布，随时按 Ctrl+J 呼出 Agent"
          control={
            <ToggleSwitch
              checked={prefs.openAgentByDefault}
              onChange={(v) => setPref('openAgentByDefault', v)}
              ariaLabel="默认展开 Agent 面板"
            />
          }
        />
      </SettingsSection>
    </div>
  );
}
