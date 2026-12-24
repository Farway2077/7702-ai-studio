import { useEffect, useMemo, useRef, useState } from 'react';
import { useAgentStore } from '../../store/agentStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { useCanvasAgent } from '../../hooks/useCanvasAgent';
import { emitCanvasBridge } from '../../agent/canvasBridge';
import MarkdownContent from '../common/MarkdownContent';

interface CanvasAgentPanelProps {
  canvasId: string;
  selectedNodeIds: string[];
}

const QUICK_PROMPTS = [
  '帮我搭建一套赛博朋克短片分镜与图生视频工作流',
  '创建 3 种不同美术风格的视觉概念对比生图流',
  '围绕「AI 桌面应用发布」搭建方案推演与配图工作流',
  '整理并自动拓扑排版当前画布',
];

export default function CanvasAgentPanel({
  canvasId,
  selectedNodeIds,
}: CanvasAgentPanelProps) {
  const {
    messagesByCanvas,
    panelOpen,
    setPanelOpen,
    clearMessages,
    pendingDispatch,
    consumePendingDispatch,
  } = useAgentStore();
  const { undo, canUndo } = useCanvasStore();
  const { getActiveRelay, genSettings, setGenSetting } = useSettingsStore();
  const { openSettings, pushToast } = useUIStore();
  const { isRunning, sendAgentInstruction, stopAgent } = useCanvasAgent();

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const messages = useMemo(
    () => messagesByCanvas[canvasId] ?? [],
    [messagesByCanvas, canvasId],
  );

  const activeRelay = getActiveRelay();
  const chatModels = useMemo(() => {
    const enabled = getEnabledModels(activeRelay);
    const nonMedia = enabled.filter((m) => !m.supportsImageGen && !m.supportsVideoGen);
    return nonMedia.length > 0 ? nonMedia : enabled;
  }, [activeRelay]);

  const activeModel =
    genSettings.chatModel && chatModels.some((m) => m.id === genSettings.chatModel)
      ? genSettings.chatModel
      : chatModels[0]?.id || '';

  // Auto-consume prompt dispatched from Agent Navigation Hub
  useEffect(() => {
    if (!pendingDispatch || pendingDispatch.canvasId !== canvasId) return;
    const job = consumePendingDispatch();
    if (job) {
      void sendAgentInstruction(job.canvasId, job.prompt, {
        selectedNodeIds,
        modelOverride: activeModel || undefined,
      });
    }
  }, [activeModel, canvasId, consumePendingDispatch, pendingDispatch, selectedNodeIds, sendAgentInstruction]);

  // Smooth scroll to bottom on new streaming output / actions
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Auto-resize input textarea
  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 124)}px`;
  }, [input]);

  const handleSubmit = (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isRunning) return;
    if (!overrideText) setInput('');
    void sendAgentInstruction(canvasId, text, {
      selectedNodeIds,
      modelOverride: activeModel || undefined,
    });
  };

  if (!panelOpen) return null;

  return (
    <aside
      className="canvas-ui shrink-0 w-[340px] max-w-[90vw] h-full flex flex-col border-l border-default relative z-20 animate-fade-in"
      style={{
        background: 'var(--surface-strong)',
        backdropFilter: 'blur(22px) saturate(1.5)',
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-default flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-6 h-6 rounded-[8px] flex items-center justify-center text-white shrink-0"
            style={{
              background: 'var(--accent-gradient)',
              boxShadow: '0 2px 10px rgba(99, 102, 241, 0.35)',
            }}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-primary leading-tight">Canvas Agent</div>
            <div className="text-[10px] text-tertiary truncate">
              {activeRelay && activeModel ? activeModel : '本地编排模式 · 点此配置 API'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => clearMessages(canvasId)}
              disabled={isRunning}
              className="icon-btn w-7 h-7 disabled:opacity-35"
              title="清空 Agent 对话记录"
              aria-label="清空记录"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPanelOpen(false)}
            className="icon-btn w-7 h-7"
            title="收起 Agent 面板 (Ctrl+J)"
            aria-label="收起 Agent 面板"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Compact model / relay status bar */}
      <div className="shrink-0 px-3 py-1.5 border-b border-default flex items-center justify-between gap-2 bg-[var(--bg-subtle)]">
        {activeRelay && chatModels.length > 0 ? (
          <select
            value={activeModel}
            onChange={(e) => setGenSetting('chatModel', e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-[11px] font-medium text-secondary outline-none truncate"
            title="切换 Agent 驱动模型"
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
            onClick={() => openSettings('api')}
            className="text-[11px] text-[var(--accent)] hover:underline truncate text-left"
          >
            未配置大模型，当前支持本地编排 · 去配置 API →
          </button>
        )}

        {selectedNodeIds.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
            已选 {selectedNodeIds.length} 项
          </span>
        )}
      </div>

      {/* Timeline */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {messages.length === 0 ? (
          <div className="py-4 space-y-4 animate-fade-in">
            <div className="rounded-[14px] p-3.5 border border-default bg-[var(--bg-subtle)] space-y-1.5">
              <div className="text-xs font-semibold text-primary">直接用自然语言操控无限画布</div>
              <p className="text-[11px] text-tertiary leading-relaxed">
                告诉我你想做什么，我可以直接在画布中搭建多模态节点工作流、自动连线、分组与拓扑排版。
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary">
                试试直接对我说
              </div>
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSubmit(q)}
                  className="w-full text-left px-3 py-2 rounded-[11px] border border-default bg-[var(--surface)] hover:border-[var(--border-accent)] hover:bg-[var(--surface-hover)] text-[11.5px] text-secondary hover:text-primary transition-all"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`animate-message-in flex flex-col gap-1.5 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              {msg.role === 'user' ? (
                <div
                  className="max-w-[92%] px-3 py-2 rounded-[13px] rounded-tr-[4px] text-xs text-white leading-relaxed"
                  style={{ background: 'var(--accent-gradient)' }}
                >
                  {msg.content}
                </div>
              ) : (
                <div className="w-full space-y-2">
                  <div className="rounded-[13px] rounded-tl-[4px] px-3 py-2.5 border border-default bg-[var(--bg-subtle)] text-xs leading-relaxed">
                    {msg.usedLocalFallback && (
                      <div className="mb-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
                        本地智能编排
                      </div>
                    )}
                    {msg.content ? (
                      <MarkdownContent content={msg.content} isStreaming={msg.isStreaming} />
                    ) : (
                      <div className="flex items-center gap-1.5 text-tertiary py-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] pulse-dot" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] pulse-dot" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] pulse-dot" />
                        <span className="ml-1 text-[11px]">正在规划工作流…</span>
                      </div>
                    )}
                  </div>

                  {/* Executed canvas action cards */}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="space-y-1">
                      {msg.actions.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[10px] border border-default bg-[var(--surface)] text-[11px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold"
                              style={{
                                background:
                                  act.status === 'done' ? 'var(--success-soft)' : 'var(--error-soft)',
                                color: act.status === 'done' ? 'var(--success)' : 'var(--error)',
                              }}
                            >
                              {act.status === 'done' ? '✓' : '!'}
                            </span>
                            <span className="text-secondary truncate" title={act.summary}>
                              {act.summary}
                            </span>
                          </div>
                          {act.affectedNodeIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                emitCanvasBridge({
                                  type: 'focus-nodes',
                                  canvasId,
                                  nodeIds: act.affectedNodeIds,
                                })
                              }
                              className="text-[10px] font-medium text-[var(--accent)] hover:underline shrink-0"
                            >
                              定位
                            </button>
                          )}
                        </div>
                      ))}

                      {!msg.isStreaming && canUndo(canvasId) && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              if (undo(canvasId)) pushToast('已撤销上一步画布变更', 'info', 1500);
                            }}
                            className="text-[10px] text-tertiary hover:text-primary transition-colors"
                          >
                            撤销此步变更 (Ctrl+Z)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 p-3 border-t border-default">
        <div
          className="rounded-[14px] border border-default bg-[var(--bg-subtle)] focus-within:border-[var(--border-accent)] transition-colors p-2"
        >
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="输入指令，让 Agent 搭建或修改画布工作流…"
            rows={2}
            className="w-full bg-transparent outline-none resize-none text-xs text-primary placeholder:text-tertiary px-1 leading-relaxed"
          />
          <div className="flex items-center justify-between pt-1.5 px-1">
            <span className="text-[10px] text-tertiary">
              {isRunning ? 'Agent 编排中…' : 'Enter 发送 · Shift+Enter 换行'}
            </span>
            {isRunning ? (
              <button
                type="button"
                onClick={stopAgent}
                className="px-2.5 h-7 rounded-[9px] text-[11px] font-semibold text-white bg-error hover:brightness-110 transition-all"
              >
                停止
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmit()}
                disabled={!input.trim()}
                className="px-3 h-7 rounded-[9px] text-[11px] font-semibold text-white transition-all active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed"
                style={{
                  background: input.trim() ? 'var(--accent-gradient)' : 'var(--surface-muted)',
                  color: input.trim() ? '#fff' : 'var(--text-tertiary)',
                }}
              >
                编排画布
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
