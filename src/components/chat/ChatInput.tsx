import { useState, useRef, useEffect, useMemo } from 'react';
import { useChat } from '../../hooks/useChat';
import { useChatStore } from '../../store/chatStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import type { ImageSize } from '../../types';

const RESOLUTION_GROUPS: Record<string, { label: string; value: ImageSize }[]> = {
  '1:1': [
    { label: '512×512', value: '512x512' },
    { label: '1024×1024', value: '1024x1024' },
    { label: '2048×2048', value: '2048x2048' },
  ],
  '16:9': [
    { label: '1280×720', value: '1280x720' },
    { label: '1920×1080', value: '1920x1080' },
    { label: '2560×1440', value: '2560x1440' },
  ],
  '9:16': [
    { label: '720×1280', value: '720x1280' },
    { label: '1080×1920', value: '1080x1920' },
    { label: '1440×2560', value: '1440x2560' },
  ],
  '4:3': [{ label: '1280×960', value: '1280x960' }],
  '3:4': [{ label: '960×1280', value: '960x1280' }],
};

const ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'];

export default function ChatInput() {
  const [text, setText] = useState('');
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const quickSettingsRef = useRef<HTMLDivElement>(null);

  const { sendMessage, generateImage, cancelGeneration, isGenerating } = useChat();
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const { genSettings, setGenSetting, setActiveRelay, getActiveRelay, relays, fetchModels, fetchingModelRelayIds } = useSettingsStore();

  const activeRelay = getActiveRelay();
  const availableModels = useMemo(() => getEnabledModels(activeRelay), [activeRelay]);

  const refreshingModels = activeRelay ? fetchingModelRelayIds.has(activeRelay.id) : false;

  useEffect(() => {
    if (!activeRelay) return;
    fetchModels(activeRelay.id);
  }, [activeRelay, fetchModels]);

  useEffect(() => {
    if (availableModels.length === 0) return;
    const stillEnabled = availableModels.some((m) => m.id === genSettings.model);
    if (!stillEnabled) {
      const first = availableModels.find((m) => !m.supportsImageGen) || availableModels[0];
      setGenSetting('model', first.id);
    }
  }, [availableModels, genSettings.model, setGenSetting]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (quickSettingsRef.current && !quickSettingsRef.current.contains(e.target as Node)) {
        setShowQuickSettings(false);
      }
    };
    if (showQuickSettings) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showQuickSettings]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [text]);

  const handleSend = () => {
    if (!text.trim() || isGenerating) return;
    sendMessage(text.trim(), referenceImage || undefined);
    setText('');
    setReferenceImage(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { alert('请选择图片文件'); return; }
    const reader = new FileReader();
    reader.onload = () => setReferenceImage(reader.result as string);
    reader.readAsDataURL(file);
    textareaRef.current?.focus();
  };

  const handleRemoveReference = () => {
    setReferenceImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImageGenerate = () => {
    if (!text.trim() || isGenerating) return;
    generateImage(text.trim(), referenceImage || undefined);
    setText('');
    setReferenceImage(null);
  };

  const handleRefreshModels = () => {
    if (!activeRelay) return;
    fetchModels(activeRelay.id, true);
  };

  const currentModelName = availableModels.find((m) => m.id === genSettings.model)?.name || genSettings.model || '未选择';

  return (
    <div className="px-4 pb-4 pt-2 relative z-10">
      <div className="max-w-3xl mx-auto">
        {relays.length === 0 && (
          <div className="mb-3 flex items-center justify-center gap-2 py-2.5 px-4 rounded-[var(--radius-md)] animate-fade-in surface-strong"
            style={{ borderColor: 'rgba(217, 119, 6, 0.2)' }}
          >
            <svg className="w-4 h-4 shrink-0" style={{ color: 'var(--warning)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <p className="text-xs font-medium" style={{ color: 'var(--warning)' }}>请先配置 API 中转站</p>
          </div>
        )}

        {referenceImage && (
          <div className="mb-2 relative inline-block animate-scale-in">
            <img src={referenceImage} alt="参考图片" className="h-16 rounded-[var(--radius-sm)] object-cover border border-[var(--border-accent)]" />
            <button
              onClick={handleRemoveReference}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-error text-white rounded-full flex items-center justify-center text-xs hover:scale-110 transition-transform"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}

        <div
          className={`relative flex items-end gap-2 rounded-[var(--radius-md)] p-1.5 transition-all duration-200 surface-strong ${
            isFocused ? 'border-[var(--accent)]' : ''
          }`}
          style={isFocused ? { boxShadow: '0 0 0 3px rgba(99,102,241,0.14), var(--shadow-md)' } : undefined}
        >
          <div className="relative" ref={quickSettingsRef}>
            <button
              onClick={() => setShowQuickSettings(!showQuickSettings)}
              className={`chip h-8 ${showQuickSettings ? 'chip-active' : ''}`}
              title="模型与参数"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span className="max-w-[120px] truncate">{currentModelName}</span>
              <svg className={`w-3 h-3 transition-transform ${showQuickSettings ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {showQuickSettings && (
              <div className="absolute bottom-full left-0 mb-2 w-72 surface-elevated rounded-[var(--radius-md)] p-4 space-y-3 animate-scale-in z-20">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">中转站</label>
                  <select
                    value={genSettings.relayId}
                    onChange={(e) => setActiveRelay(e.target.value)}
                    className="select px-2.5 py-2 text-xs"
                  >
                    {relays.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">模型</label>
                  <div className="flex gap-1.5">
                    <select
                      value={genSettings.model}
                      onChange={(e) => setGenSetting('model', e.target.value)}
                      className="select flex-1 min-w-0 px-2.5 py-2 text-xs"
                    >
                      {availableModels.length > 0
                        ? availableModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)
                        : <option value="">{refreshingModels ? '加载中…' : '暂无模型'}</option>}
                    </select>
                    <button
                      onClick={handleRefreshModels}
                      disabled={refreshingModels || !activeRelay}
                      className="icon-btn w-8 h-8 shrink-0 surface-muted rounded-[var(--radius-sm)]"
                      title="刷新模型"
                    >
                      <svg className={`w-4 h-4 ${refreshingModels ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">比例 / 分辨率</label>
                  <div className="flex gap-1 mb-2">
                    {ASPECT_RATIOS.map((a) => (
                      <button
                        key={a}
                        onClick={() => setGenSetting('aspectRatio', a)}
                        className={`px-2 py-1 text-[10px] font-semibold rounded-[var(--radius-sm)] transition-colors ${
                          genSettings.aspectRatio === a
                            ? 'chip-active'
                            : 'surface text-tertiary hover:text-secondary'
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  <select
                    value={genSettings.resolution}
                    onChange={(e) => setGenSetting('resolution', e.target.value as ImageSize)}
                    className="select px-2.5 py-2 text-xs"
                  >
                    {(RESOLUTION_GROUPS[genSettings.aspectRatio] || Object.values(RESOLUTION_GROUPS).flat()).map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isGenerating}
            className="icon-btn w-8 h-8 shrink-0 rounded-[var(--radius-sm)]"
            style={{
              color: referenceImage ? 'var(--accent)' : 'var(--text-tertiary)',
              background: referenceImage ? 'rgba(79,70,229,0.08)' : undefined,
            }}
            title="上传参考图片"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            placeholder={activeConversationId ? '输入消息，Enter 发送…' : '点击左侧「新对话」开始…'}
            rows={1}
            disabled={isGenerating}
            className="flex-1 bg-transparent border-none outline-none resize-none text-[15px] py-2 px-1 disabled:opacity-50 min-h-[20px] text-primary placeholder:text-tertiary"
          />

          <button
            onClick={handleImageGenerate}
            disabled={!text.trim() || isGenerating}
            className="icon-btn w-8 h-8 shrink-0 rounded-[var(--radius-sm)]"
            style={{ color: 'var(--accent)' }}
            title="生成图片"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>

          {isGenerating ? (
            <button
              onClick={cancelGeneration}
              className="w-9 h-9 rounded-[var(--radius-sm)] flex items-center justify-center text-white transition-colors shrink-0"
              style={{ background: 'var(--error)' }}
              title="停止生成"
            >
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <rect x="7" y="7" width="10" height="10" rx="1.5" />
              </svg>
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!text.trim()}
              className="w-9 h-9 rounded-[var(--radius-sm)] flex items-center justify-center text-white transition-all duration-200 shrink-0 disabled:opacity-40"
              style={{
                background: text.trim() ? 'var(--accent-gradient)' : 'var(--surface-muted)',
                color: text.trim() ? '#fff' : 'var(--text-tertiary)',
                boxShadow: text.trim() ? 'var(--shadow-glow)' : undefined,
              }}
              title="发送消息"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
