import { useEffect, useMemo, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { useCanvasAI } from '../../hooks/useCanvasAI';
import { getPresetModels } from '../../api/adapters';
import { getUpstreamNodes } from '../../utils/canvasGeometry';
import { genId } from '../../utils/id';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';
import MarkdownContent from '../common/MarkdownContent';
import type { CanvasNode } from '../../types';

interface CanvasAINodeCardProps {
  canvasId: string;
  node: CanvasNode;
  onSelectNodes?: (ids: string[]) => void;
}

export default function CanvasAINodeCard({
  canvasId,
  node,
  onSelectNodes,
}: CanvasAINodeCardProps) {
  const { canvases, updateNode, addNode, addEdge, removeConnection } = useCanvasStore();
  const { relays, getActiveRelay, genSettings, fetchModels } = useSettingsStore();
  const pushToast = useUIStore((s) => s.pushToast);
  const { runAINode, cancelAINode } = useCanvasAI();

  const [showConfig, setShowConfig] = useState(false);

  const activeRelay = node.relayId
    ? relays.find((r) => r.id === node.relayId)
    : getActiveRelay();

  useEffect(() => {
    if (activeRelay && activeRelay.models.length === 0) {
      fetchModels(activeRelay.id);
    }
  }, [activeRelay, fetchModels]);

  const chatModels = useMemo(() => {
    const enabled = getEnabledModels(activeRelay);
    const list = enabled.length > 0 ? enabled : getPresetModels(activeRelay?.providerType ?? 'openai');
    return list;
  }, [activeRelay]);

  const currentModel = node.aiModel || genSettings.chatModel || chatModels[0]?.id || '';

  const upstreamNodes = useMemo(() => {
    const canvas = canvases.find((c) => c.id === canvasId);
    if (!canvas) return [];
    return getUpstreamNodes(node.id, canvas.nodes, canvas.edges);
  }, [canvases, canvasId, node.id]);

  const handleRun = () => {
    if (node.isStreaming) {
      cancelAINode(canvasId, node.id);
      return;
    }
    void runAINode(canvasId, node.id, node.aiPrompt, currentModel, activeRelay?.id);
  };

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleRun();
    }
  };

  const handleBranchFollowUp = () => {
    const now = Date.now();
    const childId = genId('node');
    addNode(canvasId, {
      id: childId,
      type: 'ai',
      title: '追问分支',
      aiPrompt: '',
      aiModel: currentModel,
      relayId: activeRelay?.id,
      color: 'violet',
      x: node.x + node.width + 64,
      y: node.y,
      width: 350,
      height: 230,
      content: '输入追问并点击运行，将自动承接上游 AI 回复内容。',
      createdAt: now,
      updatedAt: now,
    });
    addEdge(canvasId, node.id, childId, '延续对话');
    onSelectNodes?.([childId]);
    pushToast('已派生下级 AI 对话节点', 'success', 1800);
  };

  const handleSpawnImageCard = () => {
    const relay = activeRelay;
    const enabled = getEnabledModels(relay);
    const imgModels = getImageModels(
      enabled.length > 0 ? enabled : getPresetModels(relay?.providerType ?? 'openai'),
      relay?.providerType,
    );
    const model = imgModels.find((m) => m.id === genSettings.imageModel)?.id ?? imgModels[0]?.id ?? '';
    const norm = normalizeImageSelection(
      {
        resolution: genSettings.resolution,
        aspectRatio: genSettings.aspectRatio,
        imageCount: genSettings.imageCount,
        imageQuality: genSettings.imageQuality,
        imageStyle: genSettings.imageStyle,
      },
      model,
      relay?.providerType,
    );

    const now = Date.now();
    const childId = genId('node');
    addNode(canvasId, {
      id: childId,
      type: 'ai-image',
      title: 'AI 生图节点',
      color: 'sky',
      x: node.x + node.width + 64,
      y: node.y + 20,
      width: 315,
      height: 280,
      content: node.content.replace(/[#*`>]/g, '').trim().slice(0, 420),
      genStatus: 'idle',
      relayId: relay?.id,
      genParams: {
        model,
        size: norm.resolution,
        quality: norm.imageQuality,
        style: norm.imageStyle,
        n: norm.imageCount,
      },
      connections: [node.id],
      createdAt: now,
      updatedAt: now,
    });
    addEdge(canvasId, node.id, childId, '提示词');
    onSelectNodes?.([childId]);
    pushToast('已基于 AI 回复创建生图节点', 'success', 1800);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Model bar */}
      <div className="flex items-center gap-1.5">
        <span
          className="text-[11px] font-semibold tracking-wide uppercase truncate max-w-[180px] text-secondary"
          title={currentModel || '未选模型'}
        >
          {currentModel || '选择对话模型'}
        </span>
        {upstreamNodes.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
            已接入 {upstreamNodes.length} 项上下文
          </span>
        )}
        <button
          type="button"
          onClick={() => setShowConfig((v) => !v)}
          onMouseDown={(e) => e.stopPropagation()}
          className="ml-auto text-[10px] px-2 py-0.5 rounded-[var(--radius-sm)] transition-colors shrink-0"
          style={{
            background: showConfig ? 'var(--accent)' : 'var(--surface-muted)',
            color: showConfig ? '#fff' : 'var(--text-secondary)',
          }}
        >
          {showConfig ? '收起' : '模型'}
        </button>
      </div>

      {/* Config panel */}
      {showConfig && (
        <div
          className="rounded-[var(--radius-sm)] p-2.5 space-y-2 surface-strong animate-fade-in"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div>
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1 text-tertiary">
              中转站
            </label>
            <select
              value={activeRelay?.id ?? ''}
              onChange={(e) => {
                const nextRelayId = e.target.value;
                const nextRelay = relays.find((r) => r.id === nextRelayId);
                if (nextRelay && nextRelay.models.length === 0) fetchModels(nextRelay.id);
                const models = getEnabledModels(nextRelay);
                updateNode(
                  canvasId,
                  node.id,
                  { relayId: nextRelayId, aiModel: models[0]?.id || '' },
                  true,
                );
              }}
              className="select px-2 py-1 text-[11px]"
            >
              {relays.length > 0 ? (
                relays.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))
              ) : (
                <option value="">未配置中转站</option>
              )}
            </select>
          </div>
          <div>
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1 text-tertiary">
              对话模型
            </label>
            <select
              value={currentModel}
              onChange={(e) => updateNode(canvasId, node.id, { aiModel: e.target.value }, true)}
              className="select px-2 py-1 text-[11px]"
            >
              {chatModels.map((m) => (
                <option key={m.id} value={m.id}>{m.name || m.id}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Upstream chips */}
      {upstreamNodes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {upstreamNodes.map((src) => (
            <span
              key={src.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border border-default bg-[var(--bg-subtle)] text-secondary max-w-[140px]"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
              <span className="truncate">{src.title || src.content.slice(0, 14) || src.type}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeConnection(canvasId, node.id, src.id);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="hover:text-error ml-0.5"
                title="断开此上下文"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Prompt input */}
      <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
        <textarea
          value={node.aiPrompt ?? ''}
          onChange={(e) => updateNode(canvasId, node.id, { aiPrompt: e.target.value })}
          onKeyDown={handlePromptKeyDown}
          placeholder="输入指令或提问… (Ctrl+Enter 运行，可连入便签/图片作为上下文)"
          rows={2}
          className="w-full outline-none resize-none leading-relaxed"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 9,
            padding: '8px 10px',
            color: 'var(--text)',
            fontSize: 'calc(var(--canvas-font-size, 14px) - 0.5px)',
          }}
        />
      </div>

      {/* Response body */}
      {(node.content || node.isStreaming) && (
        <div
          className="select-text rounded-[10px] px-3 py-2.5 max-h-[340px] overflow-y-auto border border-default"
          style={{ background: 'var(--bg-subtle)' }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {node.isStreaming && !node.content ? (
            <div className="space-y-2 py-1">
              <div className="h-2.5 w-3/4 rounded animate-shimmer bg-[var(--surface-muted)]" />
              <div className="h-2.5 w-full rounded animate-shimmer bg-[var(--surface-muted)]" />
              <div className="h-2.5 w-2/3 rounded animate-shimmer bg-[var(--surface-muted)]" />
            </div>
          ) : (
            <MarkdownContent content={node.content || ' '} isStreaming={node.isStreaming} />
          )}
        </div>
      )}

      {/* Action footer */}
      <div className="flex items-center gap-1.5" onMouseDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={handleRun}
          className="flex-1 py-1.5 px-3 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-all active:scale-[0.98]"
          style={{
            background: node.isStreaming ? 'var(--error)' : 'var(--accent-gradient)',
            color: '#fff',
          }}
        >
          {node.isStreaming ? '停止生成' : node.content ? '重新运行' : '运行 AI'}
        </button>
        <button
          type="button"
          onClick={handleBranchFollowUp}
          className="px-2 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium surface-muted hover:surface-hover text-secondary hover:text-primary transition-colors shrink-0"
          title="派生一个连线的下级 AI 追问节点"
        >
          派生分支
        </button>
        {node.content && !node.isStreaming && (
          <button
            type="button"
            onClick={handleSpawnImageCard}
            className="px-2 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium surface-muted hover:surface-hover text-[var(--accent)] transition-colors shrink-0"
            title="将此 AI 回复转为相连的 AI 生图卡片"
          >
            生图
          </button>
        )}
      </div>
    </div>
  );
}
