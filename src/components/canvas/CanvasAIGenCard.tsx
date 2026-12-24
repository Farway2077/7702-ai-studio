import { useState, useMemo, useEffect } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { useCanvasAI } from '../../hooks/useCanvasAI';
import { getPresetModels } from '../../api/adapters';
import type { CanvasAIGenParams, GeneratedImage } from '../../types';
import ImageGenerationSettings from '../image/ImageGenerationSettings';
import ImageResultActions from '../image/ImageResultActions';
import Lightbox from '../common/Lightbox';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';
import { getUpstreamNodes } from '../../utils/canvasGeometry';

interface CanvasAIGenCardProps {
  canvasId: string;
  nodeId: string;
  prompt: string;
  genParams: CanvasAIGenParams;
  genStatus?: 'idle' | 'generating' | 'done' | 'error';
  generatedImages?: GeneratedImage[];
  error?: string;
  connections?: string[];
  relayId?: string;
}

export default function CanvasAIGenCard({
  canvasId,
  nodeId,
  prompt,
  genParams,
  genStatus,
  generatedImages,
  error,
  relayId,
}: CanvasAIGenCardProps) {
  const { updateNode, addImageNode, removeConnection, canvases } = useCanvasStore();
  const { relays, getActiveRelay, fetchModels } = useSettingsStore();
  const pushToast = useUIStore((s) => s.pushToast);
  const { generateImageOnCanvas, cancelImageGeneration } = useCanvasAI();

  const [showParams, setShowParams] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const activeRelay = relayId ? relays.find((r) => r.id === relayId) : getActiveRelay();

  useEffect(() => {
    if (activeRelay && activeRelay.models.length === 0) {
      fetchModels(activeRelay.id);
    }
  }, [activeRelay, fetchModels]);

  const connectedNodes = useMemo(() => {
    const canvas = canvases.find((c) => c.id === canvasId);
    if (!canvas) return [];
    return getUpstreamNodes(nodeId, canvas.nodes, canvas.edges);
  }, [canvases, canvasId, nodeId]);

  const imageRefNodes = useMemo(
    () =>
      connectedNodes.filter(
        (n) => (n.type === 'image' && n.url) || (n.type === 'ai-image' && n.generatedImages?.length),
      ),
    [connectedNodes],
  );

  const textRefNodes = useMemo(
    () =>
      connectedNodes.filter(
        (n) => (n.type === 'text' || n.type === 'sticky' || n.type === 'ai') && n.content.trim(),
      ),
    [connectedNodes],
  );

  const referenceImages = useMemo(
    () =>
      imageRefNodes
        .map((node) => {
          if (node.type === 'image') return node.url;
          if (node.type === 'ai-image') return node.generatedImages?.[0]?.url;
          return undefined;
        })
        .filter((url): url is string => Boolean(url)),
    [imageRefNodes],
  );

  const handlePromptChange = (value: string) => {
    updateNode(canvasId, nodeId, { content: value });
  };

  const canGenerate = Boolean(prompt.trim() || textRefNodes.length > 0 || referenceImages.length > 0);

  const handleGenerate = () => {
    if (!canGenerate || genStatus === 'generating') return;
    void generateImageOnCanvas(canvasId, nodeId, prompt.trim(), referenceImages, activeRelay?.id);
  };

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleGenerate();
    }
  };

  const handleRelayChange = (newRelayId: string) => {
    const newRelay = relays.find((r) => r.id === newRelayId);
    if (newRelay && newRelay.models.length === 0) {
      fetchModels(newRelay.id);
    }
    const enabledModels = getImageModels(
      getEnabledModels(newRelay),
      newRelay?.providerType,
    );
    const newModel =
      enabledModels[0]?.id ||
      getPresetModels(newRelay?.providerType ?? 'openai').find((m) => m.supportsImageGen)?.id ||
      '';
    const normalized = normalizeImageSelection(
      {
        resolution: genParams.size,
        aspectRatio: '1:1',
        imageCount: genParams.n,
        imageQuality: genParams.quality,
        imageStyle: genParams.style,
      },
      newModel,
      newRelay?.providerType,
    );
    updateNode(
      canvasId,
      nodeId,
      {
        relayId: newRelayId,
        genParams: {
          model: newModel,
          size: normalized.resolution,
          quality: normalized.imageQuality,
          style: normalized.imageStyle,
          n: normalized.imageCount,
        },
      },
      true,
    );
  };

  const handleExtractToCanvas = (img: GeneratedImage, offsetIndex = 0) => {
    const canvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    const selfNode = canvas?.nodes.find((n) => n.id === nodeId);
    addImageNode(canvasId, {
      url: img.url,
      content: prompt.trim().slice(0, 32) || 'AI 生成图片',
      x: selfNode ? selfNode.x + selfNode.width + 52 + offsetIndex * 284 : 160,
      y: selfNode ? selfNode.y : 120,
      width: 260,
      height: 190,
    });
    pushToast('已拆分为独立图片卡片，可继续连线迭代', 'success', 1800);
  };

  const handleExtractAll = () => {
    if (!generatedImages?.length) return;
    generatedImages.forEach((img, idx) => handleExtractToCanvas(img, idx));
  };

  const enabledModelOptions = getEnabledModels(activeRelay);
  const presetModelOptions = getPresetModels(activeRelay?.providerType ?? 'openai');
  const modelOptions = getImageModels(
    enabledModelOptions.length > 0 ? enabledModelOptions : presetModelOptions,
    activeRelay?.providerType,
  );

  return (
    <div className="flex flex-col gap-2">
      {/* Header */}
      <div className="flex items-center gap-1.5">
        <span
          className="text-[11px] font-semibold tracking-wide uppercase truncate text-secondary"
        >
          {genParams.model || 'AI 生图'}
        </span>
        {genParams.n > 1 && (
          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--surface-muted)] text-secondary shrink-0">
            ×{genParams.n}
          </span>
        )}
        <button
          type="button"
          onClick={() => setShowParams((v) => !v)}
          onMouseDown={(e) => e.stopPropagation()}
          className="ml-auto text-[10px] px-2 py-0.5 rounded-[var(--radius-sm)] transition-colors shrink-0"
          style={{
            background: showParams ? 'var(--accent)' : 'var(--surface-muted)',
            color: showParams ? '#fff' : 'var(--text-secondary)',
          }}
          title="参数设置"
        >
          {showParams ? '收起' : '参数'}
        </button>
      </div>

      {/* Upstream prompt chips */}
      {textRefNodes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {textRefNodes.map((n) => (
            <span
              key={n.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-[var(--accent-soft)] text-[var(--accent)] max-w-[160px]"
            >
              <span className="truncate">提示词: {n.title || n.content.slice(0, 14)}</span>
              <button
                type="button"
                onClick={() => removeConnection(canvasId, nodeId, n.id)}
                onMouseDown={(e) => e.stopPropagation()}
                className="hover:text-error"
                title="断开提示词连接"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Prompt input */}
      <textarea
        value={prompt}
        onChange={(e) => handlePromptChange(e.target.value)}
        onKeyDown={handlePromptKeyDown}
        placeholder="输入生图提示词… (Ctrl+Enter 生成，支持连入文本与参考图)"
        rows={3}
        className="w-full outline-none resize-none leading-relaxed"
        style={{
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: '9px 10px',
          color: 'var(--text)',
          fontSize: 'calc(var(--canvas-font-size, 14px) - 0.5px)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      />

      {/* Parameter panel */}
      {showParams && (
        <div
          className="rounded-[var(--radius-md)] p-2.5 space-y-2.5 animate-fade-in surface-strong"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div>
            <label className="block text-[9px] font-semibold uppercase tracking-wider mb-1 text-tertiary">
              中转站
            </label>
            <select
              value={activeRelay?.id ?? ''}
              onChange={(e) => handleRelayChange(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[11px] font-medium outline-none select"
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

          <ImageGenerationSettings
            models={modelOptions}
            protocol={activeRelay?.providerType ?? 'openai'}
            value={{
              model: genParams.model,
              size: genParams.size,
              quality: genParams.quality,
              style: genParams.style,
              n: genParams.n,
            }}
            onChange={(next) => updateNode(canvasId, nodeId, { genParams: next }, true)}
            compact
            stopPointerPropagation
          />
        </div>
      )}

      {/* Reference images */}
      {imageRefNodes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[9px] font-semibold uppercase tracking-wider text-tertiary">
            参考图输入 · 已连接 {imageRefNodes.length} 张
          </span>
          <div className="flex gap-2 min-h-[60px] overflow-auto pb-0.5">
            {imageRefNodes.map((n) => {
              const thumb = n.type === 'image' ? n.url : n.generatedImages?.[0]?.url;
              return (
                <div
                  key={n.id}
                  className="relative group/ref shrink-0 w-14 h-14"
                  title={n.title || '参考图片'}
                >
                  {thumb && (
                    <img
                      src={thumb}
                      alt="参考"
                      className="w-full h-full object-cover rounded-[8px] border border-default"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => removeConnection(canvasId, nodeId, n.id)}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center opacity-0 group-hover/ref:opacity-100 transition-opacity bg-error text-white text-[10px]"
                    title="断开连接"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Shimmer skeleton during generation */}
      {genStatus === 'generating' && (
        <div className="rounded-[10px] h-36 border border-[var(--border-accent)] bg-[var(--bg-subtle)] relative overflow-hidden flex flex-col items-center justify-center gap-2">
          <div className="absolute inset-0 animate-shimmer" />
          <svg className="w-5 h-5 text-[var(--accent)] animate-spin relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          <span className="text-[11px] font-medium text-[var(--accent)] relative z-10">正在绘制创意画面…</span>
        </div>
      )}

      {/* Generated images */}
      {generatedImages && generatedImages.length > 0 && (
        <div className="space-y-1.5">
          <div className={`grid gap-2 ${generatedImages.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {generatedImages.map((img, i) => (
              <div
                key={img.id}
                className="group/image relative overflow-hidden transition-transform hover:scale-[1.01]"
                style={{
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  aspectRatio: generatedImages.length === 1 ? 'auto' : '1',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPreviewIdx(i)}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="block w-full h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                  aria-label={`预览生成图 ${i + 1}`}
                >
                  <img
                    src={img.url}
                    alt={`生成图 ${i + 1}`}
                    className={`w-full object-cover ${generatedImages.length === 1 ? 'max-h-56 h-auto' : 'h-full'}`}
                  />
                </button>
                <div className="absolute right-1.5 bottom-1.5 opacity-0 group-hover/image:opacity-100 group-focus-within/image:opacity-100 transition-opacity">
                  <ImageResultActions
                    url={img.url}
                    fileName={`canvas-image-${img.id}.png`}
                    compact
                    onSendToCanvas={() => handleExtractToCanvas(img)}
                  />
                </div>
              </div>
            ))}
          </div>
          {generatedImages.length > 1 && (
            <button
              type="button"
              onClick={handleExtractAll}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-full py-1 rounded-[8px] text-[10px] font-medium surface-muted hover:surface-hover text-secondary hover:text-primary transition-colors"
            >
              全部拆分为独立图片卡 ({generatedImages.length})
            </button>
          )}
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
        <div
          className="text-[10px] font-medium break-words px-2 py-1.5 rounded-[var(--radius-sm)]"
          style={{ color: 'var(--error)', background: 'var(--error-soft)', border: '1px solid rgba(220,38,38,0.22)' }}
        >
          {error}
        </div>
      )}

      {/* Generate button */}
      <button
        type="button"
        onClick={
          genStatus === 'generating'
            ? () => cancelImageGeneration(canvasId, nodeId)
            : handleGenerate
        }
        onMouseDown={(e) => e.stopPropagation()}
        disabled={!canGenerate && genStatus !== 'generating'}
        className="w-full py-2 rounded-[var(--radius-sm)] text-[11px] font-semibold tracking-wide transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          background:
            genStatus === 'generating'
              ? 'var(--error)'
              : canGenerate
                ? 'var(--accent-gradient)'
                : 'var(--surface-muted)',
          color: canGenerate || genStatus === 'generating' ? '#fff' : 'var(--text-tertiary)',
        }}
      >
        {genStatus === 'generating' ? '停止生成' : genStatus === 'error' ? '重试生成' : '生成图片'}
      </button>

      {previewIdx !== null && generatedImages && generatedImages.length > 0 && (
        <Lightbox
          images={generatedImages}
          index={previewIdx}
          onIndexChange={setPreviewIdx}
          onClose={() => setPreviewIdx(null)}
          filePrefix="canvas-image"
          extraActions={(img) => (
            <button
              type="button"
              onClick={() => handleExtractToCanvas(img)}
              className="h-9 px-3 rounded-[var(--radius-sm)] surface flex items-center gap-1.5 text-xs font-medium text-primary hover:surface-hover transition-colors"
            >
              拆分为独立图片卡
            </button>
          )}
        />
      )}
    </div>
  );
}
