import { useState, useEffect, useCallback } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import type { RelayConfig, ApiProviderType } from '../../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDER_META: Record<ApiProviderType, { label: string; gradient: string; initial: string }> = {
  openai: { label: 'OpenAI', gradient: 'linear-gradient(135deg, #10a37f, #0d8a6c)', initial: 'O' },
  gemini: { label: 'Gemini', gradient: 'linear-gradient(135deg, #4285f4, #9b72cb, #d96570)', initial: 'G' },
  apimart: { label: 'APIMart', gradient: 'linear-gradient(135deg, #6366f1, #4338ca)', initial: 'A' },
  volcengine: { label: '火山方舟', gradient: 'linear-gradient(135deg, #f59e0b, #d97706)', initial: '火' },
};

export default function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    relays,
    activeRelayId,
    addRelay,
    updateRelay,
    removeRelay,
    setActiveRelay,
    getActiveRelay,
    fetchModels,
    fetchingModelRelayIds,
    toggleModelEnabled,
    setDisabledModelIds,
  } = useSettingsStore();

  const [editingRelay, setEditingRelay] = useState<Partial<RelayConfig> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [managingModelsRelayId, setManagingModelsRelayId] = useState<string | null>(null);
  const [modelSearch, setModelSearch] = useState('');

  const activeRelay = getActiveRelay();

  const fetchActiveModels = useCallback(
    (manual = false) => {
      if (!activeRelay) return;
      fetchModels(activeRelay.id, manual);
    },
    [activeRelay, fetchModels],
  );

  useEffect(() => {
    if (open) fetchActiveModels(false);
  }, [open, activeRelayId, fetchActiveModels]);

  useEffect(() => {
    if (managingModelsRelayId) fetchModels(managingModelsRelayId, false);
  }, [managingModelsRelayId, fetchModels]);

  const handleSaveRelay = () => {
    if (!editingRelay?.name || !editingRelay?.baseUrl || !editingRelay?.apiKey) return;
    const providerType = editingRelay.providerType || 'openai';
    if (editingRelay.id) {
      updateRelay(editingRelay.id, editingRelay);
    } else {
      const newRelay: RelayConfig = {
        id: Date.now().toString(36),
        name: editingRelay.name,
        baseUrl: editingRelay.baseUrl,
        apiKey: editingRelay.apiKey,
        providerType,
        imageGenerationEndpoint: editingRelay.imageGenerationEndpoint || '',
        imageEditEndpoint: editingRelay.imageEditEndpoint || '',
        enabled: editingRelay.enabled !== false,
        primary: editingRelay.primary || false,
        modelProtocols: editingRelay.modelProtocols || {},
        disabledModelIds: editingRelay.disabledModelIds ?? [],
        models: [],
        createdAt: Date.now(),
      };
      addRelay(newRelay);
      if (!activeRelayId) setActiveRelay(newRelay.id);
    }
    setEditingRelay(null);
  };

  const handleToggleActive = (relay: RelayConfig) => {
    if (activeRelayId === relay.id) {
      // Already active; nothing
    } else {
      setActiveRelay(relay.id);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
      style={{ background: 'rgba(0,0,0,0.35)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl surface-elevated rounded-[var(--radius-lg)] overflow-hidden animate-scale-in flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-default flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-md flex items-center justify-center text-white"
              style={{ background: 'var(--accent)' }}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <div>
              <h2 className="text-base font-semibold text-primary tracking-tight">设置</h2>
              <p className="text-xs text-tertiary mt-0.5">管理 API 中转站连接</p>
            </div>
          </div>
          <button onClick={onClose} className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:surface-hover">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Sub-intro */}
        <div className="px-6 pt-4 pb-3 flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-primary">中转站管理</span>
            <span className="text-[11px] text-tertiary mt-0.5">点击卡片切换为当前使用的中转站</span>
          </div>
          <div className="chip text-[11px]">
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: relays.length > 0 ? 'var(--success)' : 'var(--text-tertiary)' }} />
            共 {relays.length} 个
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {relays.length === 0 ? (
            <div className="text-center py-14 surface-strong rounded-[var(--radius-md)] border border-dashed border-[var(--border)]">
              <div
                className="w-12 h-12 mx-auto mb-4 rounded-[var(--radius-md)] flex items-center justify-center"
                style={{ background: 'rgba(217, 119, 6, 0.08)' }}
              >
                <svg className="w-6 h-6" style={{ color: 'var(--warning)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-secondary">暂无中转站配置</p>
              <p className="text-xs text-tertiary mt-1 mb-5">添加一个 API 中转站即可开始对话与创作</p>
              <button
                onClick={() => setEditingRelay({ name: '', baseUrl: '', apiKey: '', providerType: 'openai', imageGenerationEndpoint: '', imageEditEndpoint: '', modelProtocols: {} })}
                className="btn btn-primary mx-auto"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                </svg>
                添加中转站
              </button>
            </div>
          ) : (
            <div className="space-y-2 animate-fade-in">
              {relays.map((relay) => {
                const isActive = activeRelayId === relay.id;
                const refreshing = fetchingModelRelayIds.has(relay.id);
                const meta = PROVIDER_META[relay.providerType] || PROVIDER_META.openai;
                const enabledModels = getEnabledModels(relay);
                const disabledCount = relay.models.length - enabledModels.length;
                return (
                  <div
                    key={relay.id}
                    onClick={() => handleToggleActive(relay)}
                    className={`group relative flex items-center gap-3 p-3 rounded-[var(--radius-md)] cursor-pointer transition-colors border ${
                      isActive ? 'border-[var(--accent)]' : 'surface-strong border-default hover:border-strong'
                    }`}
                    style={isActive ? { background: 'rgba(79,70,229,0.04)' } : undefined}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-3 bottom-3 w-0.5 rounded-full"
                        style={{ background: 'var(--accent)' }}
                      />
                    )}

                    {/* provider badge */}
                    <div
                      className="w-10 h-10 rounded-[var(--radius-sm)] flex items-center justify-center text-white font-semibold text-sm shrink-0"
                      style={{ background: meta.gradient }}
                    >
                      {meta.initial}
                    </div>

                    {/* main info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-semibold text-primary truncate">{relay.name}</span>
                        {isActive && (
                          <span className="shrink-0 flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md chip chip-active">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--success)' }} />
                            使用中
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-tertiary">
                        <span className="truncate">{relay.baseUrl.replace(/^https?:\/\//, '')}</span>
                        <span className="text-tertiary">·</span>
                        <span className="shrink-0">{meta.label}</span>
                        <span className="text-tertiary">·</span>
                        <span className="shrink-0 flex items-center gap-1">
                          {refreshing ? (
                            <svg className="w-3 h-3 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                          ) : null}
                          {relay.models.length} 模型
                          {disabledCount > 0 && (
                            <span style={{ color: 'var(--text-tertiary)' }}>（{enabledModels.length} 启用）</span>
                          )}
                        </span>
                      </div>
                    </div>

                    {/* actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); fetchModels(relay.id, true); }}
                        disabled={refreshing}
                        className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:surface-hover"
                        title="刷新模型"
                      >
                        <svg className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setManagingModelsRelayId(relay.id); setModelSearch(''); }}
                        className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:surface-hover"
                        title="管理模型"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditingRelay(relay); }}
                        className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:surface-hover"
                        title="编辑"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setConfirmDeleteId(relay.id); }}
                        className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:text-error hover:surface-hover"
                        title="删除"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}

              <button
                onClick={() => setEditingRelay({ name: '', baseUrl: '', apiKey: '', providerType: 'openai', imageGenerationEndpoint: '', imageEditEndpoint: '', modelProtocols: {} })}
                className="w-full py-3 mt-1 text-sm font-medium text-[var(--accent)] border border-dashed border-[var(--accent)]/35 rounded-[var(--radius-md)] hover:bg-[var(--accent)]/5 hover:border-[var(--accent)]/60 transition-colors flex items-center justify-center gap-1.5"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                </svg>
                添加中转站
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Edit / Add form */}
      {editingRelay && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.35)' }}
          onClick={() => setEditingRelay(null)}
        >
          <div
            className="w-full max-w-md surface-elevated rounded-[var(--radius-lg)] p-6 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 mb-5">
              <div
                className="w-8 h-8 rounded-md flex items-center justify-center text-white"
                style={{ background: 'var(--accent)' }}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div>
                <h3 className="text-base font-semibold text-primary tracking-tight">{editingRelay.id ? '编辑中转站' : '添加中转站'}</h3>
                <p className="text-xs text-tertiary mt-0.5">配置 API 连接信息</p>
              </div>
            </div>

            <div className="space-y-3.5">
              <Field label="名称">
                <input
                  type="text"
                  value={editingRelay.name || ''}
                  onChange={(e) => setEditingRelay({ ...editingRelay, name: e.target.value })}
                  placeholder="例如：我的中转站"
                  className="input px-3.5 py-2.5 text-sm"
                />
              </Field>

              <Field label="API 地址">
                <input
                  type="text"
                  value={editingRelay.baseUrl || ''}
                  onChange={(e) => setEditingRelay({ ...editingRelay, baseUrl: e.target.value })}
                  placeholder="https://api.openai.com"
                  className="input px-3.5 py-2.5 text-sm"
                />
              </Field>

              <Field label="API Key">
                <input
                  type="password"
                  value={editingRelay.apiKey || ''}
                  onChange={(e) => setEditingRelay({ ...editingRelay, apiKey: e.target.value })}
                  placeholder="sk-..."
                  className="input px-3.5 py-2.5 text-sm"
                />
              </Field>

              <Field label="API 协议">
                <select
                  value={editingRelay.providerType || 'openai'}
                  onChange={(e) => setEditingRelay({ ...editingRelay, providerType: e.target.value as ApiProviderType })}
                  className="select px-3.5 py-2.5 text-sm"
                >
                  <option value="openai">OpenAI 兼容</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="apimart">APIMart（异步任务）</option>
                  <option value="volcengine">火山方舟</option>
                </select>
              </Field>

              {(editingRelay.providerType === 'openai' || editingRelay.providerType === 'apimart' || editingRelay.providerType === 'volcengine') && (
                <>
                  <Field label="文生图端点覆盖" optional>
                    <input
                      type="text"
                      value={editingRelay.imageGenerationEndpoint || ''}
                      onChange={(e) => setEditingRelay({ ...editingRelay, imageGenerationEndpoint: e.target.value })}
                      placeholder={editingRelay.providerType === 'volcengine' ? '/api/v3/images/generations' : '/v1/images/generations'}
                      className="input px-3.5 py-2.5 text-sm"
                    />
                  </Field>
                  <Field label="图生图端点覆盖" optional>
                    <input
                      type="text"
                      value={editingRelay.imageEditEndpoint || ''}
                      onChange={(e) => setEditingRelay({ ...editingRelay, imageEditEndpoint: e.target.value })}
                      placeholder="/v1/images/edits"
                      className="input px-3.5 py-2.5 text-sm"
                    />
                  </Field>
                </>
              )}

              {editingRelay.providerType === 'gemini' && (
                <Field label="图片生成端点覆盖" optional>
                  <input
                    type="text"
                    value={editingRelay.imageGenerationEndpoint || ''}
                    onChange={(e) => setEditingRelay({ ...editingRelay, imageGenerationEndpoint: e.target.value })}
                    placeholder="/v1beta/models/{model}:generateContent"
                    className="input px-3.5 py-2.5 text-sm"
                  />
                </Field>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setEditingRelay(null)} className="btn btn-ghost flex-1">取消</button>
              <button onClick={handleSaveRelay} className="btn btn-primary flex-1">保存</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.35)' }}
          onClick={() => setConfirmDeleteId(null)}
        >
          <div
            className="w-full max-w-sm surface-elevated rounded-[var(--radius-lg)] p-6 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center">
              <div className="w-11 h-11 rounded-[var(--radius-md)] flex items-center justify-center mb-3" style={{ background: 'rgba(220,38,38,0.08)' }}>
                <svg className="w-5 h-5 text-error" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-primary mb-1">删除中转站？</h3>
              <p className="text-xs text-tertiary mb-5">此操作不可撤销，相关模型列表也将一并移除。</p>
              <div className="flex gap-3 w-full">
                <button onClick={() => setConfirmDeleteId(null)} className="btn btn-ghost flex-1">取消</button>
                <button
                  onClick={() => { removeRelay(confirmDeleteId); setConfirmDeleteId(null); }}
                  className="btn flex-1 text-white"
                  style={{ background: 'var(--error)' }}
                >
                  删除
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manage models */}
      {managingModelsRelayId && (() => {
        const relay = relays.find((r) => r.id === managingModelsRelayId);
        if (!relay) return null;
        const refreshing = fetchingModelRelayIds.has(relay.id);
        const disabledSet = new Set(relay.disabledModelIds ?? []);
        const enabledCount = relay.models.filter((m) => !disabledSet.has(m.id)).length;
        const filtered = modelSearch.trim()
          ? relay.models.filter((m) =>
              m.id.toLowerCase().includes(modelSearch.toLowerCase()) ||
              m.name.toLowerCase().includes(modelSearch.toLowerCase()),
            )
          : relay.models;
        return (
          <div
            className="fixed inset-0 z-[65] flex items-center justify-center p-4 animate-fade-in"
            style={{ background: 'rgba(0,0,0,0.35)' }}
            onClick={() => setManagingModelsRelayId(null)}
          >
            <div
              className="w-full max-w-md surface-elevated rounded-[var(--radius-lg)] overflow-hidden animate-scale-in flex flex-col max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-default flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-md flex items-center justify-center text-white shrink-0"
                    style={{ background: 'var(--accent)' }}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-primary tracking-tight truncate">管理模型</h3>
                    <p className="text-xs text-tertiary mt-0.5 truncate">{relay.name} · 启用 {enabledCount}/{relay.models.length}</p>
                  </div>
                </div>
                <button
                  onClick={() => setManagingModelsRelayId(null)}
                  className="icon-btn w-8 h-8 surface-muted rounded-[var(--radius-sm)] hover:surface-hover shrink-0"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="px-6 pt-3 pb-2 flex items-center gap-2">
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="搜索模型…"
                  className="input flex-1 px-3 py-2 text-sm"
                />
                <button
                  onClick={() => setDisabledModelIds(relay.id, [])}
                  disabled={relay.disabledModelIds?.length === 0 || relay.models.length === 0}
                  className="chip h-9 text-xs shrink-0 disabled:opacity-40"
                  title="全部启用"
                >
                  全部启用
                </button>
                <button
                  onClick={() => setDisabledModelIds(relay.id, relay.models.map((m) => m.id))}
                  disabled={relay.models.length === 0 || relay.disabledModelIds?.length === relay.models.length}
                  className="chip h-9 text-xs shrink-0 disabled:opacity-40"
                  title="全部禁用"
                >
                  全部禁用
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-5">
                {relay.models.length === 0 ? (
                  <div className="text-center py-10">
                    {refreshing ? (
                      <>
                        <svg className="w-6 h-6 mx-auto mb-3 animate-spin text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                        <p className="text-sm text-tertiary">正在拉取模型列表…</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-secondary mb-1">暂无模型</p>
                        <p className="text-xs text-tertiary mb-4">点击下方按钮拉取可用模型</p>
                        <button
                          onClick={() => fetchModels(relay.id, true)}
                          disabled={refreshing}
                          className="btn btn-primary mx-auto"
                        >
                          刷新模型
                        </button>
                      </>
                    )}
                  </div>
                ) : filtered.length === 0 ? (
                  <p className="text-center py-10 text-sm text-tertiary">未找到匹配的模型</p>
                ) : (
                  <div className="space-y-0.5">
                    {filtered.map((m) => {
                      const enabled = !disabledSet.has(m.id);
                      return (
                        <label
                          key={m.id}
                          className="flex items-center gap-3 px-3 py-2 rounded-[var(--radius-sm)] hover:surface-hover cursor-pointer transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => toggleModelEnabled(relay.id, m.id)}
                            className="relative shrink-0 w-9 h-5 rounded-full transition-colors"
                            style={{ background: enabled ? 'var(--accent)' : 'var(--surface-muted)' }}
                            role="switch"
                            aria-checked={enabled}
                          >
                            <span
                              className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform"
                              style={{ transform: enabled ? 'translateX(16px)' : 'translateX(0)' }}
                            />
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-primary truncate">{m.name}</div>
                            <div className="text-[11px] text-tertiary truncate">{m.id}</div>
                          </div>
                          {(m.supportsVision || m.supportsImageGen || m.supportsVideoGen) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {m.supportsVision && <span className="chip text-[10px] py-0.5">视觉</span>}
                              {m.supportsImageGen && <span className="chip text-[10px] py-0.5">生图</span>}
                              {m.supportsVideoGen && <span className="chip text-[10px] py-0.5">视频</span>}
                            </div>
                          )}
                        </label>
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
      <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">
        {label}
        {optional && <span className="text-tertiary normal-case font-normal">（可选）</span>}
      </label>
      {children}
    </div>
  );
}