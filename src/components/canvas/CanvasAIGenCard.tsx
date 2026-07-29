import { useState, useMemo } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import { useCanvasAI } from '../../hooks/useCanvasAI';
import { getPresetModels } from '../../api/adapters';
import type { CanvasAIGenParams, ImageSize } from '../../types';

interface CanvasAIGenCardProps {
  canvasId: string;
  nodeId: string;
  prompt: string;
  genParams: CanvasAIGenParams;
  genStatus?: 'idle' | 'generating' | 'done' | 'error';
  generatedImages?: { id: string; url: string; revisedPrompt?: string }[];
  error?: string;
  connections?: string[];
  relayId?: string;
}

const SIZE_PRESETS: { label: string; value: ImageSize }[] = [
  { label: '1024²', value: '1024x1024' },
  { label: '512²', value: '512x512' },
  { label: '2048²', value: '2048x2048' },
  { label: '720p', value: '1280x720' },
  { label: '1080p', value: '1920x1080' },
  { label: '竖屏 720p', value: '720x1280' },
  { label: '竖屏 1080p', value: '1080x1920' },
  { label: '1792×1024', value: '1792x1024' },
  { label: '1024×1792', value: '1024x1792' },
];

export default function CanvasAIGenCard({
  canvasId,
  nodeId,
  prompt,
  genParams,
  genStatus,
  generatedImages,
  error,
  connections,
  relayId,
}: CanvasAIGenCardProps) {
  const { updateNode, removeConnection, canvases } = useCanvasStore();
  const { relays } = useSettingsStore();
  const { generateImageOnCanvas } = useCanvasAI();

  const [showParams, setShowParams] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const activeRelay = relayId ? relays.find((r) => r.id === relayId) : relays[0];

  const connectedNodes = useMemo(() => {
    const canvas = canvases.find((c) => c.id === canvasId);
    if (!canvas) return [];
    return (connections ?? [])
      .map((id) => canvas.nodes.find((n) => n.id === id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
  }, [canvases, canvasId, connections]);

  const referenceImages = useMemo(
    () =>
      connectedNodes
        .filter((n) => n.type === 'image' && n.url)
        .map((n) => n.url as string),
    [connectedNodes],
  );

  const setParam = <K extends keyof CanvasAIGenParams>(key: K, value: CanvasAIGenParams[K]) => {
    updateNode(canvasId, nodeId, { genParams: { ...genParams, [key]: value } });
  };

  const handlePromptChange = (value: string) => {
    updateNode(canvasId, nodeId, { content: value });
  };

  const handleGenerate = () => {
    if (!prompt.trim() || genStatus === 'generating') return;
    generateImageOnCanvas(canvasId, nodeId, prompt.trim(), referenceImages, activeRelay?.id);
  };

  const handleRelayChange = (newRelayId: string) => {
    const newRelay = relays.find((r) => r.id === newRelayId);
    const enabledModels = getEnabledModels(newRelay);
    const newModel =
      enabledModels.find((m) => m.supportsImageGen)?.id ||
      enabledModels[0]?.id ||
      '';
    updateNode(canvasId, nodeId, {
      relayId: newRelayId,
      genParams: { ...genParams, model: newModel },
    });
  };

  const handleRemoveConnection = (targetId: string) => {
    removeConnection(canvasId, nodeId, targetId);
  };

  const modelOptions = getEnabledModels(activeRelay);

  return (
    <div className="flex flex-col gap-2">
      {/* Header — 仿照参考项目 .node-head 风格 */}
      <div className="flex items-center gap-1.5">
        <div
          className="w-4 h-4 rounded flex items-center justify-center shrink-0"
          style={{ background: 'var(--surface-muted)', color: 'var(--accent)' }}
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
          </svg>
        </div>
        <span className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>AI 生图</span>
        <button
          onClick={() => setShowParams((v) => !v)}
          className="ml-auto text-[10px] px-2 py-0.5 rounded-[var(--radius-sm)] transition-colors"
          style={{
            background: showParams ? 'var(--accent)' : 'var(--surface-muted)',
            color: showParams ? '#fff' : 'var(--text-secondary)',
          }}
          title="参数设置"
        >
          {showParams ? '收起' : '参数'}
        </button>
      </div>

      {/* Prompt input — 仿照参考项目 .prompt-node textarea */}
      <textarea
        value={prompt}
        onChange={(e) => handlePromptChange(e.target.value)}
        placeholder="输入生图提示词…"
        rows={3}
        className="w-full outline-none resize-none text-[13px] leading-relaxed"
        style={{
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: '10px',
          color: 'var(--text)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      />

      {/* Parameter panel — 仿照参考项目 .gen-settings */}
      {showParams && (
        <div
          className="rounded-[var(--radius-md)] p-2.5 space-y-2.5 animate-fade-in surface-strong"
        >
          <div>
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>中转站</label>
            <select
              value={activeRelay?.id ?? ''}
              onChange={(e) => handleRelayChange(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[11px] font-medium outline-none select"
              onMouseDown={(e) => e.stopPropagation()}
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
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>模型</label>
            <select
              value={genParams.model}
              onChange={(e) => setParam('model', e.target.value)}
              className="w-full px-2.5 py-1.5 text-[11px] font-medium outline-none select"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {modelOptions.length > 0 ? (
                modelOptions.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))
              ) : (
                getPresetModels(activeRelay?.providerType ?? 'openai').map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>尺寸</label>
            <select
              value={genParams.size}
              onChange={(e) => setParam('size', e.target.value as ImageSize)}
              className="w-full px-2.5 py-1.5 text-[11px] font-medium outline-none select"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {SIZE_PRESETS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>质量</label>
              <select
                value={genParams.quality}
                onChange={(e) => setParam('quality', e.target.value as 'standard' | 'hd')}
                className="w-full px-2 py-1.5 text-[11px] font-medium outline-none select"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <option value="standard">标准</option>
                <option value="hd">HD</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>风格</label>
              <select
                value={genParams.style}
                onChange={(e) => setParam('style', e.target.value as 'vivid' | 'natural')}
                className="w-full px-2 py-1.5 text-[11px] font-medium outline-none select"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <option value="vivid">鲜明</option>
                <option value="natural">自然</option>
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1" style={{ color: 'var(--text-tertiary)' }}>数量</label>
              <select
                value={genParams.n}
                onChange={(e) => setParam('n', Number(e.target.value))}
                className="w-full px-2 py-1.5 text-[11px] font-medium outline-none select"
                onMouseDown={(e) => e.stopPropagation()}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Reference images — 仿照参考项目 .input-list */}
      {connectedNodes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>
            参考图（{referenceImages.length}）
          </span>
          <div className="flex gap-2 min-h-[68px] overflow-auto pb-0.5">
            {connectedNodes.map((n) => (
              <div
                key={n.id}
                className="relative group/ref shrink-0"
                style={{ width: 64, height: 64 }}
                title={n.type === 'image' ? '参考图片' : n.type === 'ai-image' && n.generatedImages?.length ? 'AI 生成图' : '无可用图片'}
              >
                {n.type === 'image' && n.url ? (
                  <img
                    src={n.url}
                    alt="参考"
                    className="w-full h-full object-cover rounded-[var(--radius-sm)]"
                    style={{ border: '1px solid var(--border)' }}
                  />
                ) : n.type === 'ai-image' && n.generatedImages?.[0]?.url ? (
                  <img
                    src={n.generatedImages[0].url}
                    alt="参考"
                    className="w-full h-full object-cover rounded-[var(--radius-sm)]"
                    style={{ border: '1px solid var(--border)' }}
                  />
                ) : (
                  <div className="w-full h-full rounded-[var(--radius-sm)] flex items-center justify-center" style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                    <svg className="w-4 h-4" style={{ color: 'var(--text-tertiary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </div>
                )}
                <button
                  onClick={() => handleRemoveConnection(n.id)}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center opacity-0 group-hover/ref:opacity-100 transition-opacity"
                  style={{ background: 'var(--error)', color: '#fff' }}
                  title="断开连接"
                >
                  <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generated images — 仿照参考项目 .output-grid */}
      {generatedImages && generatedImages.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {generatedImages.map((img, i) => (
            <button
              key={img.id}
              onClick={() => setPreviewIdx(i)}
              className="relative overflow-hidden transition-transform hover:scale-[1.01]"
              style={{
                borderRadius: 10,
                border: '1px solid var(--border)',
                aspectRatio: '1',
              }}
            >
              <img src={img.url} alt={`生成图 ${i + 1}`} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {/* Status / error */}
      {genStatus === 'generating' && (
        <div className="flex items-center gap-2 text-[10px] font-medium" style={{ color: 'var(--accent)' }}>
          <svg className="w-3 h-3 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          正在生成…
        </div>
      )}
      {genStatus === 'done' && generatedImages && generatedImages.length > 0 && (
        <div className="flex items-center gap-1.5 text-[10px] font-medium" style={{ color: 'var(--success)' }}>
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
          已生成 {generatedImages.length} 张图片
        </div>
      )}
      {error && genStatus === 'error' && (
        <div className="text-[10px] font-medium break-words px-2 py-1.5 rounded-[var(--radius-sm)]" style={{ color: 'var(--error)', background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.18)' }}>
          {error}
        </div>
      )}

      {/* Generate button — 仿照参考项目 .gen-btn */}
      <button
        onClick={handleGenerate}
        disabled={!prompt.trim() || genStatus === 'generating'}
        className="w-full py-2 rounded-[var(--radius-sm)] text-[11px] font-semibold tracking-wide uppercase transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          background:
            prompt.trim() && genStatus !== 'generating'
              ? 'var(--accent)'
              : 'var(--surface-muted)',
          color: prompt.trim() && genStatus !== 'generating' ? '#fff' : 'var(--text-tertiary)',
        }}
      >
        {genStatus === 'generating' ? '生成中…' : '生成图片'}
      </button>

      {/* Preview modal */}
      {previewIdx !== null && generatedImages?.[previewIdx] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.85)' }}
          onClick={() => setPreviewIdx(null)}
        >
          <img
            src={generatedImages[previewIdx].url}
            alt="预览"
            className="max-w-full max-h-[90vh] rounded-[var(--radius-md)] object-contain animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            onClick={() => setPreviewIdx(null)}
            className="absolute top-5 right-5 w-10 h-10 flex items-center justify-center rounded-[var(--radius-sm)] transition-colors"
            style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          {generatedImages[previewIdx].revisedPrompt && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 max-w-lg px-4 py-2.5 rounded-[var(--radius-sm)] text-xs" style={{ background: 'var(--surface-elevated)', color: 'var(--text)' }}>
              {generatedImages[previewIdx].revisedPrompt}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
