import { create } from 'zustand';
import type {
  RelayConfig,
  RelayFetchStatus,
  GenerationSettings,
  ImageSize,
  ImageQuality,
  ImageStyle,
  ModelInfo,
  ApiProviderType,
} from '../types';

/** 返回中转站中已启用（未被禁用）的模型列表 */
export function getEnabledModels(relay: RelayConfig | undefined | null): ModelInfo[] {
  if (!relay) return [];
  const disabled = relay.disabledModelIds;
  if (!disabled || disabled.length === 0) return relay.models;
  const set = new Set(disabled);
  return relay.models.filter((m) => !set.has(m.id));
}

interface SettingsState {
  relays: RelayConfig[];
  activeRelayId: string | null;
  genSettings: GenerationSettings;
  /** 正在拉取模型的 relay id 集合，用于去重 */
  fetchingModelRelayIds: Set<string>;
  /** 每个中转站最近一次模型拉取状态 */
  relayFetchStatus: Record<string, RelayFetchStatus>;

  addRelay: (relay: RelayConfig) => void;
  updateRelay: (id: string, updates: Partial<RelayConfig>) => void;
  removeRelay: (id: string) => void;
  setActiveRelay: (id: string) => void;
  setModels: (relayId: string, models: ModelInfo[]) => void;
  /** 切换某个模型的启用/禁用状态 */
  toggleModelEnabled: (relayId: string, modelId: string) => void;
  /** 批量设置禁用模型 ID 列表 */
  setDisabledModelIds: (relayId: string, modelIds: string[]) => void;
  /** 设置或清除单模型协议覆盖（openai / gemini） */
  setModelProtocol: (relayId: string, modelId: string, protocol: ApiProviderType | null) => void;
  setGenSetting: <K extends keyof GenerationSettings>(
    key: K,
    value: GenerationSettings[K],
  ) => void;
  getActiveRelay: () => RelayConfig | undefined;
  /** 拉取指定 relay 的模型列表（带去重，记录清晰错误状态） */
  fetchModels: (relayId: string, manual?: boolean) => Promise<void>;
}

/** 迁移旧版 RelayConfig 到新格式（补充 enabled / primary / modelProtocols 等字段） */
function migrateRelay(raw: Record<string, unknown>): RelayConfig {
  const providerType = (raw.providerType as ApiProviderType) || 'openai';
  return {
    id: String(raw.id || ''),
    name: String(raw.name || ''),
    baseUrl: String(raw.baseUrl || ''),
    apiKey: String(raw.apiKey || ''),
    providerType,
    imageGenerationEndpoint: raw.imageGenerationEndpoint as string | undefined,
    imageEditEndpoint: raw.imageEditEndpoint as string | undefined,
    imageTaskEndpoint: raw.imageTaskEndpoint as string | undefined,
    enabled: raw.enabled !== false,
    primary: raw.primary === true,
    modelProtocols: (raw.modelProtocols as RelayConfig['modelProtocols']) || {},
    disabledModelIds: Array.isArray(raw.disabledModelIds) ? (raw.disabledModelIds as string[]) : [],
    models: Array.isArray(raw.models) ? (raw.models as ModelInfo[]) : [],
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

function loadRelays(): RelayConfig[] {
  try {
    const raw = localStorage.getItem('ai-chat-relays');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(migrateRelay);
  } catch {
    return [];
  }
}

function saveRelays(relays: RelayConfig[]) {
  try {
    localStorage.setItem('ai-chat-relays', JSON.stringify(relays));
  } catch {
    // localStorage 配额不足，静默忽略
  }
}

const DEFAULT_GEN_SETTINGS: GenerationSettings = {
  relayId: '',
  chatModel: '',
  imageModel: '',
  videoModel: '',
  resolution: '1024x1024',
  aspectRatio: '1:1',
  imageCount: 1,
  imageQuality: 'auto',
  imageStyle: 'vivid',
};

function isImageSize(value: unknown): value is ImageSize {
  return value === 'auto' || (
    typeof value === 'string' && /^\d{2,5}x\d{2,5}$/.test(value)
  );
}

const IMAGE_QUALITIES = new Set<ImageQuality>([
  'auto', 'low', 'medium', 'high', 'standard', 'hd',
]);

export function migrateGenerationSettings(raw: unknown): GenerationSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GEN_SETTINGS };
  const stored = raw as Record<string, unknown>;
  const legacyModel = typeof stored.model === 'string' ? stored.model : '';
  const imageCount = Number(stored.imageCount);
  const quality = stored.imageQuality as ImageQuality;
  const style = stored.imageStyle as ImageStyle;

  return {
    relayId: typeof stored.relayId === 'string' ? stored.relayId : '',
    chatModel: typeof stored.chatModel === 'string' ? stored.chatModel : legacyModel,
    imageModel: typeof stored.imageModel === 'string' ? stored.imageModel : legacyModel,
    videoModel: typeof stored.videoModel === 'string' ? stored.videoModel : '',
    resolution: isImageSize(stored.resolution)
      ? stored.resolution
      : DEFAULT_GEN_SETTINGS.resolution,
    aspectRatio: typeof stored.aspectRatio === 'string' && stored.aspectRatio
      ? stored.aspectRatio
      : DEFAULT_GEN_SETTINGS.aspectRatio,
    imageCount: Number.isFinite(imageCount)
      ? Math.min(4, Math.max(1, Math.round(imageCount)))
      : DEFAULT_GEN_SETTINGS.imageCount,
    imageQuality: IMAGE_QUALITIES.has(quality)
      ? quality
      : DEFAULT_GEN_SETTINGS.imageQuality,
    imageStyle: style === 'natural' ? 'natural' : 'vivid',
  };
}

function loadGenSettings(): GenerationSettings {
  try {
    const raw = localStorage.getItem('ai-chat-gen-settings');
    return raw ? migrateGenerationSettings(JSON.parse(raw)) : { ...DEFAULT_GEN_SETTINGS };
  } catch {
    return { ...DEFAULT_GEN_SETTINGS };
  }
}

function saveGenSettings(gs: GenerationSettings) {
  try {
    localStorage.setItem('ai-chat-gen-settings', JSON.stringify(gs));
  } catch {
    // localStorage 配额不足，静默忽略
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const relays = loadRelays();
  const genSettings = loadGenSettings();
  const validStoredId = relays.some((r) => r.id === genSettings.relayId) ? genSettings.relayId : '';
  const initialActiveId = validStoredId || relays[0]?.id || null;
  if (initialActiveId !== genSettings.relayId) {
    genSettings.relayId = initialActiveId ?? '';
  }

  return {
    relays,
    activeRelayId: initialActiveId,
    genSettings,
    fetchingModelRelayIds: new Set(),
    relayFetchStatus: {},

    addRelay: (relay) => {
      set((s) => {
        const newRelays = [...s.relays, relay];
        const nextActive = s.activeRelayId ?? relay.id;
        const nextGenSettings =
          nextActive !== s.genSettings.relayId
            ? { ...s.genSettings, relayId: nextActive }
            : s.genSettings;
        saveRelays(newRelays);
        if (nextGenSettings !== s.genSettings) saveGenSettings(nextGenSettings);
        return {
          relays: newRelays,
          activeRelayId: nextActive,
          genSettings: nextGenSettings,
        };
      });
    },

    updateRelay: (id, updates) => {
      set((s) => {
        const cleanUpdates = Object.fromEntries(
          Object.entries(updates).filter(([, v]) => v !== undefined),
        );
        const newRelays = s.relays.map((r) =>
          r.id === id ? { ...r, ...cleanUpdates } : r,
        );
        saveRelays(newRelays);
        return { relays: newRelays };
      });
    },

    removeRelay: (id) => {
      set((s) => {
        const newRelays = s.relays.filter((r) => r.id !== id);
        const nextActive =
          s.activeRelayId === id ? newRelays[0]?.id ?? null : s.activeRelayId;
        const nextGenSettings =
          s.genSettings.relayId === id
            ? { ...s.genSettings, relayId: nextActive ?? '' }
            : s.genSettings;
        saveRelays(newRelays);
        if (nextGenSettings !== s.genSettings) saveGenSettings(nextGenSettings);
        const nextStatus = { ...s.relayFetchStatus };
        delete nextStatus[id];
        return {
          relays: newRelays,
          activeRelayId: nextActive,
          genSettings: nextGenSettings,
          relayFetchStatus: nextStatus,
        };
      });
    },

    setActiveRelay: (id) => {
      set((s) => {
        const newSettings = { ...s.genSettings, relayId: id };
        saveGenSettings(newSettings);
        return { activeRelayId: id, genSettings: newSettings };
      });
    },

    setModels: (relayId, models) => {
      set((s) => {
        const newRelays = s.relays.map((r) =>
          r.id === relayId ? { ...r, models } : r,
        );
        saveRelays(newRelays);
        return { relays: newRelays };
      });
    },

    toggleModelEnabled: (relayId, modelId) => {
      set((s) => {
        const newRelays = s.relays.map((r) => {
          if (r.id !== relayId) return r;
          const prev = new Set(r.disabledModelIds ?? []);
          if (prev.has(modelId)) prev.delete(modelId);
          else prev.add(modelId);
          return { ...r, disabledModelIds: Array.from(prev) };
        });
        saveRelays(newRelays);
        return { relays: newRelays };
      });
    },

    setDisabledModelIds: (relayId, modelIds) => {
      set((s) => {
        const newRelays = s.relays.map((r) =>
          r.id === relayId ? { ...r, disabledModelIds: modelIds } : r,
        );
        saveRelays(newRelays);
        return { relays: newRelays };
      });
    },

    setModelProtocol: (relayId, modelId, protocol) => {
      set((s) => {
        const newRelays = s.relays.map((r) => {
          if (r.id !== relayId) return r;
          const nextProtocols = { ...(r.modelProtocols ?? {}) };
          if (protocol) nextProtocols[modelId] = protocol;
          else delete nextProtocols[modelId];
          return { ...r, modelProtocols: nextProtocols };
        });
        saveRelays(newRelays);
        return { relays: newRelays };
      });
    },

    setGenSetting: (key, value) => {
      set((s) => {
        const newSettings = { ...s.genSettings, [key]: value };
        saveGenSettings(newSettings);
        return { genSettings: newSettings };
      });
    },

    getActiveRelay: () => {
      const { relays, activeRelayId } = get();
      return relays.find((r) => r.id === activeRelayId);
    },

    fetchModels: async (relayId, manual = false) => {
      const { relays, fetchingModelRelayIds } = get();
      const relay = relays.find((r) => r.id === relayId);
      if (!relay) return;
      if (relay.models.length > 0 && !manual) return;
      if (fetchingModelRelayIds.has(relayId)) return;

      const newSet = new Set(fetchingModelRelayIds);
      newSet.add(relayId);
      set((s) => ({
        fetchingModelRelayIds: newSet,
        relayFetchStatus: {
          ...s.relayFetchStatus,
          [relayId]: { status: 'loading', updatedAt: Date.now() },
        },
      }));

      try {
        const { getAdapterForModel, getPresetModels, toRelayContext } = await import('../api/adapters');
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, '');
        const models = await adapter.listModels(ctx);
        if (models.length > 0) {
          get().setModels(relayId, models);
          set((s) => ({
            relayFetchStatus: {
              ...s.relayFetchStatus,
              [relayId]: { status: 'ok', usedPresets: false, updatedAt: Date.now() },
            },
          }));
        } else {
          const presets = getPresetModels(relay.providerType);
          if (relay.models.length === 0) get().setModels(relayId, presets);
          set((s) => ({
            relayFetchStatus: {
              ...s.relayFetchStatus,
              [relayId]: {
                status: 'error',
                error: '接口返回空模型列表，已回退预设模型',
                usedPresets: true,
                updatedAt: Date.now(),
              },
            },
          }));
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '拉取模型失败';
        const latestRelay = get().relays.find((r) => r.id === relayId);
        let usedPresets = false;
        if (latestRelay && latestRelay.models.length === 0) {
          const { getPresetModels } = await import('../api/adapters');
          const presets = getPresetModels(latestRelay.providerType);
          get().setModels(relayId, presets);
          usedPresets = true;
        }
        set((s) => ({
          relayFetchStatus: {
            ...s.relayFetchStatus,
            [relayId]: {
              status: 'error',
              error: errMsg,
              usedPresets,
              updatedAt: Date.now(),
            },
          },
        }));
      } finally {
        const cur = get().fetchingModelRelayIds;
        const next = new Set(cur);
        next.delete(relayId);
        set({ fetchingModelRelayIds: next });
      }
    },
  };
});
