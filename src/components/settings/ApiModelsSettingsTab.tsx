import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { getPresetModels, testRelayConnection, toRelayContext } from '../../api/adapters';
import { getImageModels } from '../../config/imageGeneration';
import {
  FIXED_PROTOCOL_PROVIDER_IDS,
  type RelayConfig,
  type ApiProviderType,
  type ImageQuality,
  type ImageStyle,
} from '../../types';
import { validateBaseUrl } from '../../utils/url';
import { genId } from '../../utils/id';
import { SettingsRow, SettingsSection } from './SettingsControls';

const PROVIDER_META: Record<ApiProviderType, { label: string; gradient: string; initial: string }> = {
  openai: { label: 'OpenAI', gradient: 'linear-gradient(135deg, #10a37f, #0d8a6c)', initial: 'O' },
  gemini: { label: 'Gemini', gradient: 'linear-gradient(135deg, #4285f4, #9b72cb, #d96570)', initial: 'G' },
  apimart: { label: 'APIMart', gradient: 'linear-gradient(135deg, #6366f1, #4338ca)', initial: 'A' },
  volcengine: { label: '火山方舟', gradient: 'linear-gradient(135deg, #f59e0b, #d97706)', initial: '火' },
};

const QUICK_PRESETS: { label: string; name: string; baseUrl: string; providerType: ApiProviderType }[] = [
  { label: 'OpenAI', name: 'OpenAI 官方', baseUrl: 'https://api.openai.com', providerType: 'openai' },
  { label: 'DeepSeek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', providerType: 'openai' },
  { label: 'Gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', providerType: 'gemini' },
  { label: '火山方舟', name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', providerType: 'volcengine' },
  { label: 'Ollama 本地', name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', providerType: 'openai' },
];

interface ApiModelsSettingsTabProps {
  onSubModalChange?: (hasSubModal: boolean) => void;
}

export default function ApiModelsSettingsTab({ onSubModalChange }: ApiModelsSettingsTabProps) {
  const {
    relays,
    activeRelayId,
    genSettings,
    addRelay,
    updateRelay,
    removeRelay,
    setActiveRelay,
    getActiveRelay,
    fetchModels,
    fetchingModelRelayIds,
    relayFetchStatus,
    toggleModelEnabled,
    setDisabledModelIds,
    setModelProtocol,
    setGenSetting,
  } = useSettingsStore();
  const pushToast = useUIStore((s) => s.pushToast);

  const [editingRelay, setEditingRelay] = useState<Partial<RelayConfig> | null>(null);
  const [showAdvancedEndpoints, setShowAdvancedEndpoints] = useState(false);
  const [formError, setFormError] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [managingModelsRelayId, setManagingModelsRelayId] = useState<string | null>(null);
  const [modelSearch, setModelSearch] = useState('');

  const activeRelay = getActiveRelay();

  const hasSubModal = Boolean(editingRelay || confirmDeleteId || managingModelsRelayId);
  useEffect(() => {
    onSubModalChange?.(hasSubModal);
  }, [hasSubModal, onSubModalChange]);

  const fetchActiveModels = useCallback(
    (manual = false) => {
      if (!activeRelay) return;
      fetchModels(activeRelay.id, manual);
    },
    [activeRelay, fetchModels],
  );

  useEffect(() => {
    fetchActiveModels(false);
  }, [activeRelayId, fetchActiveModels]);

  useEffect(() => {
    if (managingModelsRelayId) fetchModels(managingModelsRelayId, false);
  }, [managingModelsRelayId, fetchModels]);

  useEffect(() => {
    if (!hasSubModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (confirmDeleteId) setConfirmDeleteId(null);
      else if (managingModelsRelayId) setManagingModelsRelayId(null);
      else if (editingRelay) setEditingRelay(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [confirmDeleteId, editingRelay, hasSubModal, managingModelsRelayId]);

  const enabledModels = useMemo(() => getEnabledModels(activeRelay), [activeRelay]);
  const chatModels = useMemo(() => {
    const nonMedia = enabledModels.filter((m) => !m.supportsImageGen && !m.supportsVideoGen);
    return nonMedia.length > 0 ? nonMedia : enabledModels;
  }, [enabledModels]);
  const imageModels = useMemo(
    () =>
      getImageModels(
        enabledModels.length > 0 ? enabledModels : getPresetModels(activeRelay?.providerType ?? 'openai'),
        activeRelay?.providerType,
      ),
    [activeRelay?.providerType, enabledModels],
  );
  const videoModels = useMemo(() => {
    const capable = enabledModels.filter((m) => m.supportsVideoGen);
    return capable.length > 0 ? capable : enabledModels;
  }, [enabledModels]);

  const openEditor = (relay: Partial<RelayConfig>) => {
    setFormError('');
    setTestResult(null);
    setShowApiKey(false);
    setShowAdvancedEndpoints(
      Boolean(relay.imageGenerationEndpoint || relay.imageEditEndpoint || relay.imageTaskEndpoint),
    );
    setEditingRelay(relay);
  };

  const validateEditorForm = (): string | null => {
    if (!editingRelay?.name?.trim()) return '请填写中转站名称';
    const urlError = validateBaseUrl(editingRelay.baseUrl || '');
    if (urlError) return urlError;
    if (!editingRelay.apiKey?.trim()) return '请填写 API Key';
    return null;
  };

  const handleTestConnection = async () => {
    const err = validateEditorForm();
    if (err || !editingRelay) {
      setFormError(err || '请完善连接信息');
      return;
    }
    setFormError('');
    setTestResult(null);
    setTestingConn(true);
    try {
      const result = await testRelayConnection(
        toRelayContext({
          id: editingRelay.id,
          baseUrl: editingRelay.baseUrl!.trim(),
          apiKey: editingRelay.apiKey!.trim(),
          providerType: editingRelay.providerType || 'openai',
          imageGenerationEndpoint: editingRelay.imageGenerationEndpoint?.trim(),
          imageEditEndpoint: editingRelay.imageEditEndpoint?.trim(),
          imageTaskEndpoint: editingRelay.imageTaskEndpoint?.trim(),
          modelProtocols: editingRelay.modelProtocols,
        }),
      );
      if (result.ok) {
        setTestResult({
          ok: true,
          text: `连接成功 (${result.latencyMs}ms)，拉取到 ${result.models.length} 个模型`,
        });
      } else {
        setTestResult({
          ok: false,
          text: `${result.error} (${result.latencyMs}ms)`,
        });
      }
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveRelay = () => {
    const err = validateEditorForm();
    if (err || !editingRelay) {
      setFormError(err || '请完善表单');
      return;
    }
    const providerType = editingRelay.providerType || 'openai';
    const cleanPayload: Partial<RelayConfig> = {
      name: editingRelay.name!.trim(),
      baseUrl: editingRelay.baseUrl!.trim().replace(/\/+$/, ''),
      apiKey: editingRelay.apiKey!.trim(),
      providerType,
      imageGenerationEndpoint: editingRelay.imageGenerationEndpoint?.trim() || '',
      imageEditEndpoint: editingRelay.imageEditEndpoint?.trim() || '',
      imageTaskEndpoint: editingRelay.imageTaskEndpoint?.trim() || '',
    };

    if (editingRelay.id) {
      updateRelay(editingRelay.id, cleanPayload);
      pushToast('中转站配置已更新', 'success', 2000);
    } else {
      const newRelay: RelayConfig = {
        id: genId('relay'),
        name: cleanPayload.name!,
        baseUrl: cleanPayload.baseUrl!,
        apiKey: cleanPayload.apiKey!,
        providerType,
        imageGenerationEndpoint: cleanPayload.imageGenerationEndpoint,
        imageEditEndpoint: cleanPayload.imageEditEndpoint,
        imageTaskEndpoint: cleanPayload.imageTaskEndpoint,
        enabled: editingRelay.enabled !== false,
        primary: editingRelay.primary || false,
        modelProtocols: editingRelay.modelProtocols || {},
        disabledModelIds: editingRelay.disabledModelIds ?? [],
        models: [],
        createdAt: Date.now(),
      };
      addRelay(newRelay);
      fetchModels(newRelay.id, true);
      pushToast(`已添加中转站「${newRelay.name}」`, 'success', 2200);
    }
    setEditingRelay(null);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Default Creation Models */}
      {activeRelay && (
        <SettingsSection
          title="默认创作模型与生图参数"
          description={`作用于新建的 AI 对话、生图、生视频节点与原生 Canvas Agent（当前服务：${activeRelay.name}）`}
        >
          <SettingsRow
            title="默认对话 / Agent 模型"
            control={
              <select
                value={genSettings.chatModel || chatModels[0]?.id || ''}
                onChange={(e) => setGenSetting('chatModel', e.target.value)}
                className="select w-56 px-2.5 py-1.5 text-xs"
              >
                {chatModels.length > 0 ? (
                  chatModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.name || m.id}</option>
                  ))
                ) : (
                  <option value="">暂无可用模型</option>
                )}
              </select>
            }
          />
          <SettingsRow
            title="默认 AI 生图模型"
            control={
              <select
                value={genSettings.imageModel || imageModels[0]?.id || ''}
                onChange={(e) => setGenSetting('imageModel', e.target.value)}
                className="select w-56 px-2.5 py-1.5 text-xs"
              >
                {imageModels.length > 0 ? (
                  imageModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.name || m.id}</option>
                  ))
                ) : (
                  <option value="">暂无生图模型</option>
                )}
              </select>
            }
          />
          <SettingsRow
            title="默认 AI 视频模型"
            control={
              <select
                value={genSettings.videoModel || videoModels[0]?.id || ''}
                onChange={(e) => setGenSetting('videoModel', e.target.value)}
                className="select w-56 px-2.5 py-1.5 text-xs"
              >
                {videoModels.length > 0 ? (
                  videoModels.map((m) => (
                    <option key={m.id} value={m.id}>{m.name || m.id}</option>
                  ))
                ) : (
                  <option value="">暂无视频模型</option>
                )}
              </select>
            }
          />
          <SettingsRow
            title="默认生图画质 / 风格 / 数量"
            control={
              <div className="flex items-center gap-1.5">
                <select
                  value={genSettings.imageQuality}
                  onChange={(e) => setGenSetting('imageQuality', e.target.value as ImageQuality)}
                  className="select w-auto px-2 py-1 text-xs"
                  aria-label="默认生图画质"
                >
                  <option value="auto">自动画质</option>
                  <option value="standard">标准</option>
                  <option value="high">高画质</option>
                  <option value="hd">HD</option>
                </select>
                <select
                  value={genSettings.imageStyle}
                  onChange={(e) => setGenSetting('imageStyle', e.target.value as ImageStyle)}
                  className="select w-auto px-2 py-1 text-xs"
                  aria-label="默认生图风格"
                >
                  <option value="vivid">鲜明 Vivid</option>
                  <option value="natural">自然 Natural</option>
                </select>
                <select
                  value={genSettings.imageCount}
                  onChange={(e) => setGenSetting('imageCount', Number(e.target.value))}
                  className="select w-auto px-2 py-1 text-xs"
                  aria-label="默认生图数量"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n} 张</option>
                  ))}
                </select>
              </div>
            }
          />
        </SettingsSection>
      )}

      {/* Relays Section */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-secondary">
              API 中转站与模型协议 ({relays.length})
            </h3>
            <p className="text-[11px] text-tertiary mt-0.5">
              点击卡片切换激活服务 · API Key 仅保存在本机
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              openEditor({
                name: '',
                baseUrl: '',
                apiKey: '',
                providerType: 'openai',
                imageGenerationEndpoint: '',
                imageEditEndpoint: '',
                imageTaskEndpoint: '',
                modelProtocols: {},
              })
            }
            className="btn btn-primary py-1.5 px-3 text-xs"
          >
            + 添加服务
          </button>
        </div>

        {relays.length === 0 ? (
          <div className="text-center py-10 rounded-[14px] border border-dashed border-strong bg-[var(--bg-subtle)]">
            <p className="text-sm font-medium text-secondary">暂无 API 中转站配置</p>
            <p className="text-xs text-tertiary mt-1 mb-4">
              支持 OpenAI、DeepSeek、Gemini、APIMart、火山方舟或本地 Ollama
            </p>
            <button
              type="button"
              onClick={() =>
                openEditor({
                  name: '',
                  baseUrl: '',
                  apiKey: '',
                  providerType: 'openai',
                  imageGenerationEndpoint: '',
                  imageEditEndpoint: '',
                  imageTaskEndpoint: '',
                  modelProtocols: {},
                })
              }
              className="btn btn-primary mx-auto text-xs"
            >
              添加首个 API 服务
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {relays.map((relay) => {
              const isActive = activeRelayId === relay.id;
              const refreshing = fetchingModelRelayIds.has(relay.id);
              const fetchState = relayFetchStatus[relay.id];
              const meta = PROVIDER_META[relay.providerType] || PROVIDER_META.openai;
              const enabled = getEnabledModels(relay);
              const disabledCount = relay.models.length - enabled.length;

              return (
                <div
                  key={relay.id}
                  onClick={() => {
                    if (!isActive) setActiveRelay(relay.id);
                  }}
                  className={`flex flex-col gap-2 p-3 rounded-[13px] cursor-pointer transition-colors border ${
                    isActive
                      ? 'border-[var(--accent)]'
                      : 'border-default bg-[var(--bg-subtle)] hover:border-strong'
                  }`}
                  style={isActive ? { background: 'var(--accent-soft)' } : undefined}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-[10px] flex items-center justify-center text-white font-semibold text-sm shrink-0"
                      style={{ background: meta.gradient }}
                    >
                      {meta.initial}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-primary truncate">{relay.name}</span>
                        {isActive && (
                          <span className="shrink-0 flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md chip chip-active">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
                            使用中
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-tertiary mt-0.5">
                        <span className="truncate">{relay.baseUrl.replace(/^https?:\/\//, '')}</span>
                        <span>·</span>
                        <span className="shrink-0">{meta.label}</span>
                        <span>·</span>
                        <span className="shrink-0">
                          {relay.models.length} 模型
                          {disabledCount > 0 ? `（${enabled.length} 启用）` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          fetchModels(relay.id, true);
                        }}
                        disabled={refreshing}
                        className="icon-btn w-7 h-7 surface-muted rounded-[8px]"
                        title="刷新模型列表"
                      >
                        <svg className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setManagingModelsRelayId(relay.id);
                          setModelSearch('');
                        }}
                        className="icon-btn w-7 h-7 surface-muted rounded-[8px]"
                        title="管理模型开关与协议覆盖"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditor(relay);
                        }}
                        className="icon-btn w-7 h-7 surface-muted rounded-[8px]"
                        title="编辑连接"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(relay.id);
                        }}
                        className="icon-btn w-7 h-7 surface-muted rounded-[8px] hover:text-error"
                        title="删除中转站"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {fetchState?.status === 'error' && fetchState.error && (
                    <div
                      className="text-[11px] px-2.5 py-1.5 rounded-[8px] break-words"
                      style={{ background: 'var(--error-soft)', color: 'var(--error)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      拉取模型失败：{fetchState.error}
                      {fetchState.usedPresets ? '（已暂时回退至预设模型）' : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit / Add Relay Sub-Modal */}
      {editingRelay && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(6, 8, 18, 0.56)', backdropFilter: 'blur(6px)' }}
          onClick={() => setEditingRelay(null)}
        >
          <div
            className="w-full max-w-md max-h-[86vh] surface-elevated rounded-[16px] overflow-hidden animate-scale-in flex flex-col"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={editingRelay.id ? '编辑中转站' : '添加中转站'}
          >
            <div className="shrink-0 px-5 py-3.5 border-b border-default flex items-center justify-between">
              <h3 className="text-sm font-semibold text-primary">
                {editingRelay.id ? '编辑中转站' : '添加中转站'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRelay(null)}
                className="icon-btn w-7 h-7"
                aria-label="关闭弹窗"
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
              {!editingRelay.id && (
                <div>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">
                    快速填充常用服务
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setTestResult(null);
                          setEditingRelay((prev) => ({
                            ...prev,
                            name: preset.name,
                            baseUrl: preset.baseUrl,
                            providerType: preset.providerType,
                          }));
                        }}
                        className="chip hover:surface-hover"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Field label="名称">
                <input
                  type="text"
                  value={editingRelay.name || ''}
                  onChange={(e) => { setFormError(''); setEditingRelay({ ...editingRelay, name: e.target.value }); }}
                  placeholder="例如：DeepSeek / OpenAI"
                  className="input px-3 py-2 text-sm"
                />
              </Field>

              <Field label="API 地址">
                <input
                  type="url"
                  value={editingRelay.baseUrl || ''}
                  onChange={(e) => { setFormError(''); setTestResult(null); setEditingRelay({ ...editingRelay, baseUrl: e.target.value }); }}
                  placeholder="https://api.openai.com"
                  className="input px-3 py-2 text-sm"
                />
              </Field>

              <Field label="API Key">
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={editingRelay.apiKey || ''}
                    onChange={(e) => { setFormError(''); setTestResult(null); setEditingRelay({ ...editingRelay, apiKey: e.target.value }); }}
                    placeholder="sk-..."
                    className="input pl-3 pr-9 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn w-7 h-7 text-xs"
                    title={showApiKey ? '隐藏密钥' : '显示密钥'}
                  >
                    {showApiKey ? '隐' : '显'}
                  </button>
                </div>
              </Field>

              <Field label="API 协议">
                <select
                  value={editingRelay.providerType || 'openai'}
                  onChange={(e) => { setTestResult(null); setEditingRelay({ ...editingRelay, providerType: e.target.value as ApiProviderType }); }}
                  className="select px-3 py-2 text-sm"
                >
                  <option value="openai">OpenAI 兼容</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="apimart">APIMart（异步任务）</option>
                  <option value="volcengine">火山方舟</option>
                </select>
              </Field>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvancedEndpoints((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary"
                >
                  <svg className={`w-3.5 h-3.5 transition-transform ${showAdvancedEndpoints ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                  高级端点覆盖（可选）
                </button>
                {showAdvancedEndpoints && (
                  <div className="mt-2.5 space-y-2.5 pl-2.5 border-l-2 border-default animate-fade-in">
                    {editingRelay.providerType === 'gemini' ? (
                      <Field label="图片生成端点覆盖" optional>
                        <input
                          type="text"
                          value={editingRelay.imageGenerationEndpoint || ''}
                          onChange={(e) => setEditingRelay({ ...editingRelay, imageGenerationEndpoint: e.target.value })}
                          placeholder="/v1beta/models/{model}:generateContent"
                          className="input px-3 py-1.5 text-xs"
                        />
                      </Field>
                    ) : (
                      <>
                        <Field label="文生图端点覆盖" optional>
                          <input
                            type="text"
                            value={editingRelay.imageGenerationEndpoint || ''}
                            onChange={(e) => setEditingRelay({ ...editingRelay, imageGenerationEndpoint: e.target.value })}
                            placeholder={editingRelay.providerType === 'volcengine' ? '/api/v3/images/generations' : '/v1/images/generations'}
                            className="input px-3 py-1.5 text-xs"
                          />
                        </Field>
                        <Field label="图生图端点覆盖" optional>
                          <input
                            type="text"
                            value={editingRelay.imageEditEndpoint || ''}
                            onChange={(e) => setEditingRelay({ ...editingRelay, imageEditEndpoint: e.target.value })}
                            placeholder="/v1/images/edits"
                            className="input px-3 py-1.5 text-xs"
                          />
                        </Field>
                        <Field label="异步生图轮询端点" optional>
                          <input
                            type="text"
                            value={editingRelay.imageTaskEndpoint || ''}
                            onChange={(e) => setEditingRelay({ ...editingRelay, imageTaskEndpoint: e.target.value })}
                            placeholder="/v1/tasks/{task_id}"
                            className="input px-3 py-1.5 text-xs"
                          />
                        </Field>
                      </>
                    )}
                  </div>
                )}
              </div>

              {formError && (
                <div className="px-3 py-2 rounded-[8px] text-xs" style={{ background: 'var(--error-soft)', color: 'var(--error)' }}>
                  {formError}
                </div>
              )}

              {testResult && (
                <div
                  className="px-3 py-2 rounded-[8px] text-xs break-words"
                  style={{
                    background: testResult.ok ? 'var(--success-soft)' : 'var(--error-soft)',
                    color: testResult.ok ? 'var(--success)' : 'var(--error)',
                  }}
                >
                  {testResult.text}
                </div>
              )}
            </div>

            <div className="shrink-0 px-5 py-3 border-t border-default flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={testingConn}
                className="btn btn-ghost text-xs disabled:opacity-50"
              >
                {testingConn ? '测试中…' : '测试连接'}
              </button>
              <div className="flex-1" />
              <button type="button" onClick={() => setEditingRelay(null)} className="btn btn-ghost text-xs">
                取消
              </button>
              <button type="button" onClick={handleSaveRelay} className="btn btn-primary text-xs">
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.45)' }}
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm surface-elevated rounded-[16px] p-5 animate-scale-in text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-primary">删除中转站？</h3>
              <p className="text-xs text-tertiary mt-1">此操作不可撤销，相关模型列表也会移除。</p>
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="btn btn-ghost flex-1 text-xs">
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  removeRelay(confirmDeleteId);
                  setConfirmDeleteId(null);
                  pushToast('已删除中转站', 'info', 2000);
                }}
                className="btn flex-1 text-xs text-white"
                style={{ background: 'var(--error)' }}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Models Sub-Modal */}
      {managingModelsRelayId && (() => {
        const relay = relays.find((r) => r.id === managingModelsRelayId);
        if (!relay) return null;
        const refreshing = fetchingModelRelayIds.has(relay.id);
        const disabledSet = new Set(relay.disabledModelIds ?? []);
        const enabledCount = relay.models.filter((m) => !disabledSet.has(m.id)).length;
        const canOverrideProtocol =
          !FIXED_PROTOCOL_PROVIDER_IDS.has(relay.id.toLowerCase()) && relay.providerType !== 'volcengine';
        const filtered = modelSearch.trim()
          ? relay.models.filter(
              (m) =>
                m.id.toLowerCase().includes(modelSearch.toLowerCase()) ||
                m.name.toLowerCase().includes(modelSearch.toLowerCase()),
            )
          : relay.models;

        return (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center p-4 animate-fade-in"
            style={{ background: 'rgba(0,0,0,0.45)' }}
            onClick={() => setManagingModelsRelayId(null)}
          >
            <div
              className="w-full max-w-lg surface-elevated rounded-[16px] overflow-hidden animate-scale-in flex flex-col max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-default flex items-center justify-between">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-primary truncate">管理模型 · {relay.name}</h3>
                  <p className="text-[11px] text-tertiary">
                    已启用 {enabledCount} / {relay.models.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setManagingModelsRelayId(null)}
                  className="icon-btn w-7 h-7"
                  aria-label="关闭模型管理"
                >
                  ×
                </button>
              </div>

              <div className="px-5 pt-3 pb-2 flex items-center gap-2">
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="搜索模型名称或 ID…"
                  className="input flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setDisabledModelIds(relay.id, [])}
                  disabled={relay.disabledModelIds?.length === 0 || relay.models.length === 0}
                  className="chip text-xs disabled:opacity-40"
                >
                  全启
                </button>
                <button
                  type="button"
                  onClick={() => setDisabledModelIds(relay.id, relay.models.map((m) => m.id))}
                  disabled={relay.models.length === 0 || relay.disabledModelIds?.length === relay.models.length}
                  className="chip text-xs disabled:opacity-40"
                >
                  全禁
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-4">
                {relay.models.length === 0 ? (
                  <div className="text-center py-8 text-xs text-tertiary">
                    {refreshing ? '正在拉取模型列表…' : '暂无模型，请先刷新'}
                  </div>
                ) : filtered.length === 0 ? (
                  <p className="text-center py-8 text-xs text-tertiary">未找到匹配模型</p>
                ) : (
                  <div className="space-y-0.5">
                    {filtered.map((m) => {
                      const enabled = !disabledSet.has(m.id);
                      const overrideProto = relay.modelProtocols?.[m.id] ?? '';
                      return (
                        <div
                          key={m.id}
                          className="flex items-center gap-3 px-2.5 py-2 rounded-[9px] hover:bg-[var(--surface-muted)] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => toggleModelEnabled(relay.id, m.id)}
                            className="relative shrink-0 w-9 h-5 rounded-full transition-colors"
                            style={{ background: enabled ? 'var(--accent)' : 'var(--border-strong)' }}
                            role="switch"
                            aria-checked={enabled}
                          >
                            <span
                              className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                              style={{ transform: enabled ? 'translateX(16px)' : 'translateX(0)' }}
                            />
                          </button>
                          <div className="flex-1 min-w-0 cursor-pointer" onClick={() => toggleModelEnabled(relay.id, m.id)}>
                            <div className="text-xs font-medium text-primary truncate">{m.name}</div>
                            <div className="text-[10.5px] text-tertiary truncate">{m.id}</div>
                          </div>
                          {canOverrideProtocol && (
                            <select
                              value={overrideProto}
                              onChange={(e) => setModelProtocol(relay.id, m.id, (e.target.value as ApiProviderType) || null)}
                              className="select w-auto px-2 py-1 text-[11px] shrink-0"
                            >
                              <option value="">默认协议</option>
                              <option value="openai">OpenAI</option>
                              <option value="gemini">Gemini</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function Field({ label, optional, children }: { label: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-tertiary mb-1">
        {label}
        {optional && <span className="normal-case font-normal">（可选）</span>}
      </label>
      {children}
    </div>
  );
}
