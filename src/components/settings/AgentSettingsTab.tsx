import { useMemo } from 'react';
import {
  useAppPreferencesStore,
  type AgentWorkflowDensity,
} from '../../store/appPreferencesStore';
import { getEnabledModels, useSettingsStore } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { SegmentedControl, SettingsRow, SettingsSection, ToggleSwitch } from './SettingsControls';

const QUICK_INSTRUCTION_CHIPS = [
  '回复保持极简中文，生图提示词统一使用高质量英文电影光影风格。',
  '优先按「灵感输入 → AI 润色 → 多路并行生图 → 视频」搭建管线。',
  '所有文案和分镜均偏向极简高级商业广告风格，避免冗余装饰词。',
];

export default function AgentSettingsTab() {
  const { prefs, setPref } = useAppPreferencesStore();
  const { getActiveRelay, genSettings, setGenSetting } = useSettingsStore();
  const setSettingsTab = useUIStore((s) => s.setSettingsTab);

  const activeRelay = getActiveRelay();
  const chatModels = useMemo(() => {
    const enabled = getEnabledModels(activeRelay);
    const nonMedia = enabled.filter((m) => !m.supportsImageGen && !m.supportsVideoGen);
    return nonMedia.length > 0 ? nonMedia : enabled;
  }, [activeRelay]);

  return (
    <div className="space-y-6 animate-fade-in">
      <SettingsSection title="Agent 驱动模型与编排策略" description="控制原生 Canvas Agent 如何规划与操作无限画布">
        <SettingsRow
          title="默认驱动模型"
          description={
            activeRelay
              ? `当前激活中转站：${activeRelay.name}`
              : '尚未配置 API 中转站，点击右侧前往配置'
          }
          control={
            activeRelay && chatModels.length > 0 ? (
              <select
                value={genSettings.chatModel || chatModels[0]?.id || ''}
                onChange={(e) => setGenSetting('chatModel', e.target.value)}
                className="select w-52 px-2.5 py-1.5 text-xs"
              >
                {chatModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.id}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsTab('api')}
                className="btn btn-ghost py-1.5 px-3 text-xs text-[var(--accent)]"
              >
                配置 API 服务 →
              </button>
            )
          }
        />

        <SettingsRow
          title="工作流默认节点规模"
          description="引导 Agent 每次搭建工作流时的结构精细度"
          control={
            <SegmentedControl<AgentWorkflowDensity>
              value={prefs.agentWorkflowDensity}
              onChange={(v) => setPref('agentWorkflowDensity', v)}
              options={[
                { value: 'compact', label: '精简 (3~5)' },
                { value: 'balanced', label: '标准 (4~8)' },
                { value: 'detailed', label: '详尽 (6~10)' },
              ]}
            />
          }
        />

        <SettingsRow
          title="节点搭建入场节奏"
          description="控制 Agent 逐一放置卡片与连线的动效速度"
          control={
            <SegmentedControl<number>
              value={prefs.agentStaggerMs}
              onChange={(v) => setPref('agentStaggerMs', v)}
              options={[
                { value: 65, label: '丝滑演示' },
                { value: 25, label: '迅捷' },
                { value: 0, label: '瞬间完成' },
              ]}
            />
          }
        />

        <SettingsRow
          title="上下文记忆轮数"
          description="每次对话向模型携带的最近 Agent 历史轮数"
          control={
            <SegmentedControl<number>
              value={prefs.agentHistoryTurns}
              onChange={(v) => setPref('agentHistoryTurns', v)}
              options={[
                { value: 4, label: '4 轮' },
                { value: 8, label: '8 轮' },
                { value: 16, label: '16 轮' },
              ]}
            />
          }
        />

        <SettingsRow
          title="允许 Agent 自动触发节点运行"
          description="开启后，当你指令“搭建并立即生图/生成”时 Agent 会自动调用生图或视频 API"
          control={
            <ToggleSwitch
              checked={prefs.agentAllowAutoRun}
              onChange={(v) => setPref('agentAllowAutoRun', v)}
              ariaLabel="允许 Agent 自动运行节点"
            />
          }
        />

        <SettingsRow
          title="无 API 时启用本地智能编排"
          description="未配置中转站时仍可使用内置规则编排器快速生成常见工作流骨架"
          control={
            <ToggleSwitch
              checked={prefs.agentLocalFallback}
              onChange={(v) => setPref('agentLocalFallback', v)}
              ariaLabel="本地智能编排回退"
            />
          }
        />
      </SettingsSection>

      <SettingsSection
        title="自定义 Agent 全局偏好指令"
        description="会附加到 Agent 系统提示词中，长期生效（例如画面风格、输出语言或命名习惯）"
      >
        <div className="p-4 space-y-2.5">
          <textarea
            value={prefs.agentCustomInstructions}
            onChange={(e) => setPref('agentCustomInstructions', e.target.value)}
            rows={4}
            placeholder="例如：所有生图提示词默认追加 35mm 电影胶片感与自然体积光；卡片标题用数字编号…"
            className="input px-3 py-2 text-xs leading-relaxed resize-none"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_INSTRUCTION_CHIPS.map((tip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setPref(
                    'agentCustomInstructions',
                    prefs.agentCustomInstructions.trim()
                      ? `${prefs.agentCustomInstructions.trim()}\n${tip}`
                      : tip,
                  )
                }
                className="chip hover:surface-hover text-[10.5px]"
              >
                + {tip.slice(0, 18)}…
              </button>
            ))}
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
