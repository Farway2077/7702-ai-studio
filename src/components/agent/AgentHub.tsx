import { useRef, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useAgentStore } from '../../store/agentStore';
import { useUIStore } from '../../store/uiStore';
import { useSettingsStore } from '../../store/settingsStore';
import { importCanvasFromJson } from '../../utils/canvasExport';

interface AgentPreset {
  id: string;
  title: string;
  tag: string;
  desc: string;
  prompt: string;
  accent: string;
}

const AGENT_WORKFLOW_PRESETS: AgentPreset[] = [
  {
    id: 'video-pipeline',
    title: '短片分镜与图生视频工作流',
    tag: '视频创作',
    desc: '创意设定 → AI 分镜脚本 → 首尾关键帧生图 → 动态视频生成',
    prompt: '帮我搭建一套雨夜赛博朋克古镇短片的分镜脚本、首尾关键帧生图与图生视频完整工作流',
    accent: '#f43f5e',
  },
  {
    id: 'style-matrix',
    title: '多风格视觉概念探索矩阵',
    tag: '概念设计',
    desc: '同一主题并行派生摄影写实、艺术插画与未来光影三路生图节点',
    prompt: '围绕「悬浮云海上的玻璃温室图书馆」搭建多风格视觉对比生图工作流',
    accent: '#0ea5e9',
  },
  {
    id: 'product-launch',
    title: '产品策划与视觉发布流',
    tag: '方案推演',
    desc: '拆解核心卖点与执行路径，汇总至 AI 推演并自动配概念主视觉',
    prompt: '围绕「桌面端 AI 无限画布应用发布」搭建产品策划、亮点拆解、AI 方案推演与主视觉海报工作流',
    accent: '#8b5cf6',
  },
  {
    id: 'character-sheet',
    title: '角色设定与世界观画板',
    tag: '灵感构思',
    desc: '多维度便签设定角色与场景，连线 AI 深化故事并产出角色概念图',
    prompt: '帮我搭建一个奇幻动画主角设定、世界观便签与角色立绘生图工作流',
    accent: '#10b981',
  },
];

export default function AgentHub() {
  const {
    canvases,
    activeCanvasId,
    newCanvas,
    setActiveCanvas,
    importCanvas,
    deleteCanvas,
  } = useCanvasStore();
  const { queueDispatch } = useAgentStore();
  const {
    enterCanvas,
    openSettings,
    pushToast,
  } = useUIStore();
  const activeRelay = useSettingsStore((s) => s.relays.find((r) => r.id === s.activeRelayId));

  const [prompt, setPrompt] = useState('');
  const [targetMode, setTargetMode] = useState<'new' | 'current'>('new');
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const launchAgentWorkflow = (instruction: string, forceNew = false) => {
    const trimmed = instruction.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    let targetCanvasId: string;
    if (forceNew || targetMode === 'new' || !activeCanvasId) {
      const shortTitle = trimmed
        .replace(/^(请|帮我|给我|我要|搭建|创建|新建|生成|一套|一个)+/g, '')
        .slice(0, 18)
        .trim();
      targetCanvasId = newCanvas(shortTitle || 'Agent 工作流');
    } else {
      targetCanvasId = activeCanvasId;
    }

    setActiveCanvas(targetCanvasId);
    queueDispatch(targetCanvasId, trimmed);
    enterCanvas();
    setPrompt('');
  };

  const handleImport = async () => {
    try {
      const parsed = await importCanvasFromJson();
      if (!parsed) return;
      importCanvas(parsed);
      enterCanvas();
      pushToast(`已导入画布「${parsed.title || '导入画布'}」`, 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导入画布失败', 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative animate-fade-in">
      {/* Minimalist Agent Command & Canvas Hub */}
      <div className="flex-1 overflow-y-auto px-6 py-8">
        <div className="max-w-4xl mx-auto space-y-9">
            {/* Hero Agent Prompt Box */}
            <section className="pt-4 text-center space-y-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full surface-strong text-[11px] font-medium text-secondary">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: activeRelay ? 'var(--success)' : 'var(--accent)' }}
                  />
                  <span>
                    {activeRelay
                      ? `原生 Agent 已连接 · ${activeRelay.name}`
                      : '原生 Agent 已就绪 · 支持零配置本地编排或接入 API'}
                  </span>
                  {!activeRelay && (
                    <button
                      type="button"
                      onClick={() => openSettings('api')}
                      className="text-[var(--accent)] font-semibold hover:underline ml-1"
                    >
                      配置模型
                    </button>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-primary">
                  一句指令，让 Agent 为你搭建
                  <span className="gradient-text-shimmer ml-2">无限画布工作流</span>
                </h1>
                <p className="text-sm text-secondary max-w-xl mx-auto">
                  原生 Agent 可直接创建节点、连接上下文、包裹分组、自动拓扑排版并驱动 AI 生图与视频生成。
                </p>
              </div>

              {/* Elevated Command Composer */}
              <div
                className="max-w-2xl mx-auto rounded-[20px] surface-elevated p-3 text-left transition-all focus-within:border-[var(--border-accent)]"
                style={{ boxShadow: 'var(--shadow-lg)' }}
              >
                <textarea
                  ref={inputRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      launchAgentWorkflow(prompt);
                    }
                  }}
                  placeholder="例如：帮我搭建一套科幻短片分镜脚本、3 路概念生图和首尾帧图生视频工作流…"
                  rows={3}
                  className="w-full bg-transparent outline-none resize-none text-sm text-primary placeholder:text-tertiary px-2 py-1 leading-relaxed"
                />
                <div className="flex items-center justify-between gap-2 pt-2 px-1 border-t border-default mt-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTargetMode('new')}
                      className={`px-2.5 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                        targetMode === 'new'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-tertiary hover:text-primary'
                      }`}
                    >
                      新建画布执行
                    </button>
                    {activeCanvasId && (
                      <button
                        type="button"
                        onClick={() => setTargetMode('current')}
                        className={`px-2.5 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                          targetMode === 'current'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-tertiary hover:text-primary'
                        }`}
                      >
                        在当前画布追加
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => launchAgentWorkflow(prompt)}
                    disabled={!prompt.trim()}
                    className="btn btn-primary py-1.5 px-4 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    进入画布并搭建
                  </button>
                </div>
              </div>
            </section>

            {/* Quick Agent Workflow Presets */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-tertiary">
                  一键让 Agent 搭建工作流
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const id = newCanvas('空白画布');
                    setActiveCanvas(id);
                    enterCanvas();
                  }}
                  className="text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  + 新建空白画布
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AGENT_WORKFLOW_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => launchAgentWorkflow(preset.prompt, true)}
                    className="group text-left surface-strong hover:surface-hover rounded-[16px] p-4 transition-all duration-200 hover:-translate-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: preset.accent }}
                        />
                        <span className="text-sm font-semibold text-primary group-hover:text-[var(--accent)] transition-colors truncate">
                          {preset.title}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--surface-muted)] text-secondary shrink-0">
                        {preset.tag}
                      </span>
                    </div>
                    <p className="text-xs text-tertiary leading-relaxed">{preset.desc}</p>
                  </button>
                ))}
              </div>
            </section>

            {/* Recent Canvases */}
            <section className="space-y-3 pb-8">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-tertiary">
                  最近无限画布 ({canvases.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void handleImport()}
                  className="text-xs font-medium text-secondary hover:text-primary transition-colors"
                >
                  导入 .canvas.json
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {canvases.slice(0, 6).map((cv) => (
                  <div
                    key={cv.id}
                    onClick={() => {
                      setActiveCanvas(cv.id);
                      enterCanvas();
                    }}
                    className="group cursor-pointer surface-strong hover:surface-hover rounded-[14px] p-3.5 transition-all hover:-translate-y-0.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-primary truncate group-hover:text-[var(--accent)] transition-colors">
                          {cv.title}
                        </div>
                        <div className="text-[11px] text-tertiary mt-0.5">
                          {cv.nodes.length} 个节点 · {(cv.edges ?? []).length} 条连线
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteCanvas(cv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:text-error text-tertiary transition-opacity"
                        title="删除画布"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-tertiary">
                      <span>{new Date(cv.updatedAt).toLocaleDateString()}</span>
                      <span className="text-[var(--accent)] font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                        打开画布 →
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
        </div>
      </div>
    </div>
  );
}
