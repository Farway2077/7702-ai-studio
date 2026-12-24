import { useEffect, useMemo, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { useCanvasAI } from '../../hooks/useCanvasAI';
import { getUpstreamNodes } from '../../utils/canvasGeometry';
import { downloadMedia } from '../../utils/url';
import type { CanvasNode, CanvasVideoGenParams, VideoGenMode } from '../../types';

const VIDEO_MODES: { value: VideoGenMode; label: string }[] = [
  { value: 'text2video', label: '文生视频' },
  { value: 'image2video', label: '图生视频' },
  { value: 'multiimage', label: '多图视频' },
  { value: 'keyframes', label: '首尾关键帧' },
];

const SIZE_PRESETS = [
  { label: '1152×768', w: 1152, h: 768 },
  { label: '768×1152', w: 768, h: 1152 },
  { label: '1280×720', w: 1280, h: 720 },
  { label: '720×1280', w: 720, h: 1280 },
  { label: '1024×1024', w: 1024, h: 1024 },
];

interface CanvasAIVideoCardProps {
  canvasId: string;
  node: CanvasNode;
}

export default function CanvasAIVideoCard({ canvasId, node }: CanvasAIVideoCardProps) {
  const { canvases, updateNode, removeConnection } = useCanvasStore();
  const { relays, getActiveRelay, genSettings, fetchModels } = useSettingsStore();
  const pushToast = useUIStore((s) => s.pushToast);
  const { generateVideoOnCanvas, cancelVideoOnCanvas } = useCanvasAI();

  const [showParams, setShowParams] = useState(false);

  const activeRelay = node.relayId
    ? relays.find((r) => r.id === node.relayId)
    : getActiveRelay();

  useEffect(() => {
    if (activeRelay && activeRelay.models.length === 0) {
      fetchModels(activeRelay.id);
    }
  }, [activeRelay, fetchModels]);

  const videoModels = useMemo(() => {
    const enabled = getEnabledModels(activeRelay);
    const capable = enabled.filter((m) => m.supportsVideoGen);
    return capable.length > 0 ? capable : enabled;
  }, [activeRelay]);

  const vp: CanvasVideoGenParams = node.videoParams ?? {
    model: genSettings.videoModel || videoModels[0]?.id || '',
    mode: 'text2video',
    width: 1152,
    height: 768,
    num_frames: 121,
    frame_rate: 24,
  };

  const upstreamNodes = useMemo(() => {
    const canvas = canvases.find((c) => c.id === canvasId);
    if (!canvas) return [];
    return getUpstreamNodes(node.id, canvas.nodes, canvas.edges);
  }, [canvases, canvasId, node.id]);

  const upstreamImageNodes = useMemo(
    () =>
      upstreamNodes.filter(
        (n) => (n.type === 'image' && n.url) || (n.type === 'ai-image' && n.generatedImages?.length),
      ),
    [upstreamNodes],
  );

  const isRunning = node.videoStatus === 'queued' || node.videoStatus === 'in_progress';

  const patchParams = (patch: Partial<CanvasVideoGenParams>) => {
    updateNode(canvasId, node.id, { videoParams: { ...vp, ...patch } }, true);
  };

  const handleDownload = async () => {
    if (!node.generatedVideo?.url) return;
    try {
      await downloadMedia(node.generatedVideo.url, `canvas-video-${node.generatedVideo.id}.mp4`);
      pushToast('已开始保存视频', 'success', 1800);
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '下载视频失败', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Header */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-tertiary truncate max-w-[165px]">
          {vp.model || 'AI 视频生成'}
        </span>
        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
          {VIDEO_MODES.find((m) => m.value === vp.mode)?.label ?? '视频'}
        </span>
        <button
          type="button"
          onClick={() => setShowParams((v) => !v)}
          onMouseDown={(e) => e.stopPropagation()}
          className="ml-auto text-[10px] px-2 py-0.5 rounded-[var(--radius-sm)] transition-colors shrink-0"
          style={{
            background: showParams ? 'var(--accent)' : 'var(--surface-muted)',
            color: showParams ? '#fff' : 'var(--text-secondary)',
          }}
        >
          {showParams ? '收起' : '参数'}
        </button>
      </div>

      {/* Prompt */}
      <textarea
        value={node.content}
        onChange={(e) => updateNode(canvasId, node.id, { content: e.target.value })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !isRunning) {
            e.preventDefault();
            void generateVideoOnCanvas(canvasId, node.id, activeRelay?.id);
          }
        }}
        placeholder="描述画面动态、运镜与光影…（可连线图片作为首/尾帧）"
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

      {/* Parameters drawer */}
      {showParams && (
        <div
          className="rounded-[var(--radius-md)] p-2.5 space-y-2 surface-strong animate-fade-in"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">中转站</label>
              <select
                value={activeRelay?.id ?? ''}
                onChange={(e) => updateNode(canvasId, node.id, { relayId: e.target.value }, true)}
                className="select px-2 py-1 text-[11px]"
              >
                {relays.length > 0 ? (
                  relays.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)
                ) : (
                  <option value="">未配置</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">模式</label>
              <select
                value={vp.mode}
                onChange={(e) => patchParams({ mode: e.target.value as VideoGenMode })}
                className="select px-2 py-1 text-[11px]"
              >
                {VIDEO_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">视频模型</label>
            <select
              value={vp.model}
              onChange={(e) => patchParams({ model: e.target.value })}
              className="select px-2 py-1 text-[11px]"
            >
              {videoModels.length > 0 ? (
                videoModels.map((m) => <option key={m.id} value={m.id}>{m.name || m.id}</option>)
              ) : (
                <option value="">请先配置支持视频的模型</option>
              )}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">尺寸</label>
              <select
                value={`${vp.width}x${vp.height}`}
                onChange={(e) => {
                  const found = SIZE_PRESETS.find((s) => `${s.w}x${s.h}` === e.target.value);
                  if (found) patchParams({ width: found.w, height: found.h });
                }}
                className="select px-1.5 py-1 text-[10.5px]"
              >
                {SIZE_PRESETS.map((s) => (
                  <option key={s.label} value={`${s.w}x${s.h}`}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">帧数</label>
              <select
                value={vp.num_frames}
                onChange={(e) => patchParams({ num_frames: Number(e.target.value) })}
                className="select px-1.5 py-1 text-[10.5px]"
              >
                {[81, 121, 161, 241].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[9px] font-semibold uppercase text-tertiary mb-1">帧率</label>
              <select
                value={vp.frame_rate}
                onChange={(e) => patchParams({ frame_rate: Number(e.target.value) })}
                className="select px-1.5 py-1 text-[10.5px]"
              >
                {[12, 24, 30, 60].map((fps) => (
                  <option key={fps} value={fps}>{fps} fps</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Upstream connected image frames */}
      {upstreamImageNodes.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[9px] font-semibold uppercase tracking-wider text-tertiary">
            连线视觉输入 · {upstreamImageNodes.length === 1 ? '图生视频首帧' : `${upstreamImageNodes.length} 张关键帧/参考`}
          </span>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {upstreamImageNodes.map((n, idx) => {
              const imgUrl = n.type === 'image' ? n.url : n.generatedImages?.[0]?.url;
              return (
                <div key={n.id} className="relative group/ref shrink-0 w-14 h-14">
                  {imgUrl && (
                    <img
                      src={imgUrl}
                      alt={`参考帧 ${idx + 1}`}
                      className="w-full h-full object-cover rounded-[8px] border border-default"
                    />
                  )}
                  <span className="absolute bottom-0.5 left-0.5 px-1 rounded text-[8px] font-bold bg-black/65 text-white">
                    {idx === 0 ? '首帧' : idx === upstreamImageNodes.length - 1 ? '尾帧' : `#${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeConnection(canvasId, node.id, n.id)}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-error text-white text-[10px] flex items-center justify-center opacity-0 group-hover/ref:opacity-100 transition-opacity"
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

      {/* Progress bar */}
      {isRunning && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-medium text-[var(--accent)]">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
              {node.videoStatus === 'queued' ? '排队提交中…' : '视频渲染中…'}
            </span>
            <span>{Math.round(node.videoProgress ?? 0)}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--surface-muted)]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(8, Math.min(100, node.videoProgress ?? 10))}%`,
                background: 'var(--accent-gradient)',
              }}
            />
          </div>
        </div>
      )}

      {/* Video Player */}
      {node.generatedVideo?.url && (
        <div
          className="relative rounded-[10px] overflow-hidden border border-default bg-black"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <video
            src={node.generatedVideo.url}
            controls
            loop
            playsInline
            className="w-full max-h-56 object-contain"
          />
          <button
            type="button"
            onClick={handleDownload}
            className="absolute top-2 right-2 px-2 py-1 rounded-md surface-elevated text-[10px] font-medium text-primary hover:surface-hover"
          >
            下载 MP4
          </button>
        </div>
      )}

      {node.error && node.videoStatus === 'failed' && (
        <div
          className="text-[10px] font-medium break-words px-2 py-1.5 rounded-[var(--radius-sm)]"
          style={{ color: 'var(--error)', background: 'var(--error-soft)', border: '1px solid rgba(220,38,38,0.22)' }}
        >
          {node.error}
        </div>
      )}

      {/* Submit button */}
      <button
        type="button"
        onClick={() =>
          isRunning
            ? cancelVideoOnCanvas(canvasId, node.id)
            : void generateVideoOnCanvas(canvasId, node.id, activeRelay?.id)
        }
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full py-2 rounded-[var(--radius-sm)] text-[11px] font-semibold tracking-wide transition-all active:scale-[0.98]"
        style={{
          background: isRunning ? 'var(--error)' : 'var(--accent-gradient)',
          color: '#fff',
        }}
      >
        {isRunning ? '停止追踪' : node.generatedVideo ? '重新生成视频' : '生成视频'}
      </button>
    </div>
  );
}
