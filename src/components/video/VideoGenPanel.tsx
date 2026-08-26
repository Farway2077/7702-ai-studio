import { useState, useRef, useEffect, useMemo, type ReactNode } from 'react';
import { useVideoStore } from '../../store/videoStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import { useVideoGen } from '../../hooks/useVideoGen';
import type { VideoGenMode, ModelInfo } from '../../types';
import { validateVideoGeneration } from '../../config/videoGeneration';

const MODES: { label: string; value: VideoGenMode; icon: ReactNode; desc: string }[] = [
  { label: '文生视频', value: 'text2video', desc: '文字生成视频', icon: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
  )},
  { label: '图生视频', value: 'image2video', desc: '图片生成视频', icon: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  )},
  { label: '多图视频', value: 'multiimage', desc: '多图生成视频', icon: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
    </svg>
  )},
  { label: '关键帧', value: 'keyframes', desc: '关键帧生成视频', icon: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </svg>
  )},
];

const FRAME_OPTIONS = [81, 121, 161, 241, 441];
const FPS_OPTIONS = [12, 24, 30, 60];
const SIZE_PRESETS = [
  { label: '1152x768', w: 1152, h: 768 },
  { label: '768x1152', w: 768, h: 1152 },
  { label: '1280x720', w: 1280, h: 720 },
  { label: '720x1280', w: 720, h: 1280 },
  { label: '1024x1024', w: 1024, h: 1024 },
];
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export default function VideoGenPanel() {
  const [mode, setMode] = useState<VideoGenMode>('text2video');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [extraImages, setExtraImages] = useState<string[]>([]);
  const [numFrames, setNumFrames] = useState(121);
  const [frameRate, setFrameRate] = useState(24);
  const [width, setWidth] = useState(1152);
  const [height, setHeight] = useState(768);
  const [seed, setSeed] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);
  const modelDropdownRef = useRef<HTMLDivElement>(null);

  const { tasks, isGenerating } = useVideoStore();
  const { generateVideo, cancelPolling } = useVideoGen();
  const { getActiveRelay, genSettings, setGenSetting } = useSettingsStore();

  const activeRelay = getActiveRelay();

  const videoModels: ModelInfo[] = useMemo(() => {
    if (!activeRelay) return [];
    const enabled = getEnabledModels(activeRelay);
    const capable = enabled.filter((m) => m.supportsVideoGen);
    return capable.length > 0 ? capable : enabled;
  }, [activeRelay]);

  const videoModel = videoModels.some((model) => model.id === genSettings.videoModel)
    ? genSettings.videoModel
    : videoModels[0]?.id || '';

  useEffect(() => {
    if (videoModel && videoModel !== genSettings.videoModel) {
      setGenSetting('videoModel', videoModel);
    }
  }, [genSettings.videoModel, setGenSetting, videoModel]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setShowModelDropdown(false);
      }
    };
    if (showModelDropdown) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showModelDropdown]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, isExtra = false) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) {
        setError('只能上传图片文件');
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setError(`图片 ${file.name} 超过 12 MB`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (isExtra) setExtraImages((prev) => [...prev, reader.result as string].slice(0, 8));
        else setImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const validationError = validateVideoGeneration({
    mode,
    prompt,
    model: videoModel,
    image: image || undefined,
    extraImages,
  });

  const handleGenerate = async () => {
    if (isGenerating) return;
    if (!activeRelay) { setError('请先配置 API 中转站'); return; }
    if (validationError) { setError(validationError); return; }
    setError('');
    setNotice('');
    try {
      await generateVideo({
        prompt: prompt.trim(),
        model: videoModel || videoModels[0]?.id || '',
        mode,
        height,
        width,
        num_frames: numFrames,
        frame_rate: frameRate,
        seed: seed ? Number(seed) : undefined,
        negative_prompt: negativePrompt || undefined,
        image: mode === 'image2video' ? image || undefined : undefined,
        extra_images: mode === 'multiimage' || mode === 'keyframes' ? extraImages : undefined,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '未知错误';
      setError(msg);
    }
  };

  const handleRemoveImage = () => setImage(null);
  const handleRemoveExtraImage = (idx: number) => setExtraImages((prev) => prev.filter((_, i) => i !== idx));
  const handleCancel = () => {
    cancelPolling();
    setNotice('已停止本地提交或任务追踪；已创建的远端任务可能仍会继续。');
  };

  return (
    <div className="flex flex-col h-full relative overflow-hidden animate-fade-in">
      <div className="shrink-0 px-5 py-3 border-b border-default flex items-center justify-between gap-3">
        <div className="flex items-center gap-0.5 surface-muted p-0.5 rounded-[var(--radius-sm)]">
          {MODES.map((m) => (
            <button
              key={m.value}
              onClick={() => { setMode(m.value); setError(''); setNotice(''); }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-sm)] transition-colors duration-150 ${
                mode === m.value
                  ? 'surface-strong text-primary'
                  : 'text-secondary hover:text-primary'
              }`}
              title={m.desc}
            >
              <span style={{ color: mode === m.value ? 'var(--accent)' : 'var(--text-tertiary)' }}>{m.icon}</span>
              {m.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[140px] max-w-[220px]" ref={modelDropdownRef}>
          <button
            onClick={() => setShowModelDropdown(!showModelDropdown)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs surface-strong rounded-[var(--radius-sm)] hover:surface-hover transition-colors"
          >
            <span className="truncate text-primary">{videoModels.find((m) => m.id === videoModel)?.name || '选择模型'}</span>
            <svg className={`w-3.5 h-3.5 text-tertiary shrink-0 transition-transform ${showModelDropdown ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {showModelDropdown && (
            <div className="absolute z-20 mt-1.5 w-full surface-elevated rounded-[var(--radius-sm)] py-1 max-h-48 overflow-y-auto animate-scale-in">
              {videoModels.length > 0 ? videoModels.map((m) => (
                <button
                  key={m.id}
                  onClick={() => { setGenSetting('videoModel', m.id); setShowModelDropdown(false); setError(''); }}
                  className={`w-full text-left px-3 py-2 text-xs rounded-[var(--radius-sm)] mx-1 transition-colors ${
                    videoModel === m.id ? 'chip-active' : 'text-secondary hover:surface-hover'
                  }`}
                >
                  {m.name}
                  {m.supportsVideoGen && <span className="ml-1.5 text-[var(--accent)]"><svg className="w-3 h-3 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg></span>}
                </button>
              )) : (
                <div className="px-3 py-2 text-xs text-tertiary">暂无可用模型</div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-5 py-6 space-y-5">
          <div className="surface-strong rounded-[var(--radius-md)] p-1">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述你想要生成的视频内容…"
              rows={4}
              className="w-full bg-transparent border-none outline-none resize-none text-[15px] p-3 text-primary placeholder:text-tertiary leading-relaxed"
            />
          </div>

          <button
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary transition-colors"
          >
            <svg className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
            </svg>
            {showAdvanced ? '收起高级设置' : '展开高级设置'}
          </button>

          {showAdvanced && (
            <div className="space-y-4 animate-fade-in surface-strong rounded-[var(--radius-md)] p-4">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">负面提示词</label>
                <input
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="不希望出现的内容…"
                  className="input px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">尺寸预设</label>
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_PRESETS.map((sp) => (
                    <button
                      key={sp.label}
                      onClick={() => { setWidth(sp.w); setHeight(sp.h); }}
                      className={`px-3 py-1.5 text-[10px] font-semibold rounded-[var(--radius-sm)] border transition-colors ${
                        width === sp.w && height === sp.h
                          ? 'chip-active'
                          : 'surface text-secondary border-default hover:border-strong'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">宽度</label>
                  <input type="number" value={width} onChange={(e) => setWidth(Number(e.target.value))} className="input px-2.5 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">高度</label>
                  <input type="number" value={height} onChange={(e) => setHeight(Number(e.target.value))} className="input px-2.5 py-2 text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">帧数</label>
                  <select value={numFrames} onChange={(e) => setNumFrames(Number(e.target.value))} className="select px-2.5 py-2 text-xs">
                    {FRAME_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">帧率</label>
                  <select value={frameRate} onChange={(e) => setFrameRate(Number(e.target.value))} className="select px-2.5 py-2 text-xs">
                    {FPS_OPTIONS.map((n) => <option key={n} value={n}>{n}fps</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">随机种子</label>
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  placeholder="留空则随机"
                  className="input px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {mode === 'image2video' && (
            <div className="animate-fade-in">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">参考图片</label>
              {image ? (
                <div className="relative inline-block">
                  <img src={image} alt="参考" className="h-24 rounded-[var(--radius-sm)] object-cover border border-[var(--border)]" />
                  <button onClick={handleRemoveImage} className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-error text-white rounded-full flex items-center justify-center hover:scale-110 transition-transform">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-3 border border-dashed border-default rounded-[var(--radius-sm)] text-xs text-secondary hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors flex items-center gap-1.5 surface-strong"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  上传图片
                </button>
              )}
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e)} />
            </div>
          )}

          {(mode === 'multiimage' || mode === 'keyframes') && (
            <div className="animate-fade-in">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">{mode === 'keyframes' ? '关键帧图片' : '参考图片'}</label>
              <div className="flex flex-wrap gap-2">
                {extraImages.map((img, idx) => (
                  <div key={idx} className="relative inline-block">
                    <img src={img} alt={`参考${idx + 1}`} className="h-20 rounded-[var(--radius-sm)] object-cover border border-[var(--border)]" />
                    <button onClick={() => handleRemoveExtraImage(idx)} className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-error text-white rounded-full flex items-center justify-center hover:scale-110 transition-transform">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => extraFileInputRef.current?.click()}
                  className="px-3 py-2 border border-dashed border-default rounded-[var(--radius-sm)] text-xs text-secondary hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors surface-strong"
                >
                  + 添加
                </button>
              </div>
              <input ref={extraFileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => handleImageUpload(e, true)} />
              <p className="mt-2 text-[10px] text-tertiary">
                {mode === 'keyframes' ? '请按首帧、尾帧顺序上传，最多 8 张。' : '至少 2 张，按画面顺序上传，最多 8 张。'}
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-[var(--radius-sm)] flex items-start gap-2 animate-fade-in"
              style={{ background: 'rgba(220,38,38,0.05)', border: '1px solid rgba(220,38,38,0.16)' }}
            >
              <svg className="w-4 h-4 shrink-0 mt-0.5 text-error" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span className="text-xs text-error">{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-[var(--radius-sm)] text-xs text-secondary surface-strong" role="status">
              {notice}
            </div>
          )}

          <div className="flex gap-3">
            {isGenerating ? (
              <button
                onClick={handleCancel}
                className="btn flex-1"
                style={{ background: 'var(--error)', color: '#fff' }}
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <rect x="7" y="7" width="10" height="10" rx="1.5" />
                </svg>
                停止提交 / 追踪
              </button>
            ) : (
              <button
                onClick={handleGenerate}
                disabled={!activeRelay || Boolean(validationError)}
                className="btn btn-primary flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
                title={validationError || undefined}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                生成视频
              </button>
            )}
          </div>

          {tasks.length > 0 && (
            <div className="space-y-3 pt-5 border-t border-default">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-tertiary">生成任务</h3>
                <button
                  onClick={() => useVideoStore.getState().clearCompletedTasks()}
                  className="text-[10px] font-medium text-tertiary hover:text-error transition-colors"
                >
                  清除已结束
                </button>
              </div>
              {tasks.map((task) => (
                <div key={task.taskId} className="group surface-strong rounded-[var(--radius-md)] p-4 transition-colors hover:surface-hover">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-primary truncate max-w-[55%]">{task.prompt}</span>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        task.status === 'completed' ? 'bg-[var(--success)]/10 text-[var(--success)]' :
                        task.status === 'failed' ? 'bg-error/10 text-error' :
                        task.status === 'canceled' ? 'surface-muted text-tertiary' :
                        task.status === 'in_progress' ? 'chip-active animate-pulse' :
                        'chip'
                      }`}>
                        {task.status === 'queued' && '排队中'}
                        {task.status === 'in_progress' && '生成中'}
                        {task.status === 'completed' && '已完成'}
                        {task.status === 'failed' && '失败'}
                        {task.status === 'canceled' && '已停止追踪'}
                      </span>
                      <button
                        onClick={() => useVideoStore.getState().removeTask(task.taskId)}
                        className="opacity-0 group-hover:opacity-100 icon-btn w-6 h-6 hover:text-error"
                        title="删除任务"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {!['completed', 'failed', 'canceled'].includes(String(task.status)) && (
                    <div className="w-full h-1 surface-muted rounded-full overflow-hidden mb-2">
                      <div
                        className="h-full rounded-full transition-all duration-700"
                        style={{
                          width: `${task.progress}%`,
                          background: 'var(--accent)',
                        }}
                      />
                    </div>
                  )}

                  {task.video?.url && (
                    <div className="mt-2">
                      <video
                        src={task.video.url}
                        controls
                        className="w-full rounded-[var(--radius-sm)] border border-default"
                        style={{ maxHeight: '280px' }}
                      />
                      <div className="flex items-center gap-3 mt-1.5 text-[10px] text-tertiary">
                        {task.video.size && <span>{task.video.size}</span>}
                        {task.video.seconds && <span>{task.video.seconds}s</span>}
                      </div>
                    </div>
                  )}

                  {task.error && <p className="text-xs text-error mt-1.5">{task.error}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
