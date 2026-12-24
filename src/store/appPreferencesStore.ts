import { create } from 'zustand';
import type { CanvasToolMode } from '../types';
import { isDesktopApp, readDesktopStorage, writeDesktopStorage } from '../utils/desktop';

export type AccentPresetId = 'indigo' | 'sky' | 'emerald' | 'rose' | 'amber' | 'slate';
export type MotionLevel = 'full' | 'subtle' | 'none';
export type WheelBehavior = 'zoom' | 'pan';
export type AgentWorkflowDensity = 'compact' | 'balanced' | 'detailed';
export type StartPage = 'canvas' | 'agent';

export interface AppPreferences {
  prefsVersion: number;
  // General & Appearance
  startPage: StartPage;
  accentPreset: AccentPresetId;
  uiScale: number; // 0.95 | 1 | 1.06
  highContrastText: boolean;
  motionLevel: MotionLevel;
  ambientAurora: boolean;
  desktopNotifications: boolean;

  // Infinite Canvas & Crisp Rendering
  crispTextRendering: boolean;
  canvasFontSize: number; // 13 | 14 | 15.5 | 17
  defaultCanvasScale: number; // 1 | 0.9 | 0.85
  defaultToolMode: CanvasToolMode;
  wheelBehavior: WheelBehavior;
  wheelZoomSpeed: number; // 0.6 .. 1.8
  inertialPan: boolean;
  smoothCameraFlight: boolean;
  gridSnapStep: number; // 10 | 20 | 40
  openAgentByDefault: boolean;

  // Native Canvas Agent
  agentCustomInstructions: string;
  agentWorkflowDensity: AgentWorkflowDensity;
  agentStaggerMs: number; // 0 | 25 | 65
  agentAllowAutoRun: boolean;
  agentLocalFallback: boolean;
  agentHistoryTurns: number; // 4 | 8 | 16
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  prefsVersion: 2,
  startPage: 'canvas',
  accentPreset: 'indigo',
  uiScale: 1,
  highContrastText: true,
  motionLevel: 'full',
  ambientAurora: true,
  desktopNotifications: true,

  crispTextRendering: true,
  canvasFontSize: 14,
  defaultCanvasScale: 1,
  defaultToolMode: 'pan',
  wheelBehavior: 'zoom',
  wheelZoomSpeed: 1,
  inertialPan: true,
  smoothCameraFlight: true,
  gridSnapStep: 20,
  openAgentByDefault: true,

  agentCustomInstructions: '',
  agentWorkflowDensity: 'balanced',
  agentStaggerMs: 65,
  agentAllowAutoRun: true,
  agentLocalFallback: true,
  agentHistoryTurns: 8,
};

export interface AccentPresetSpec {
  id: AccentPresetId;
  label: string;
  swatch: string;
  light: {
    accent: string;
    hover: string;
    accent2: string;
    gradient: string;
    soft: string;
    border: string;
  };
  dark: {
    accent: string;
    hover: string;
    accent2: string;
    gradient: string;
    soft: string;
    border: string;
  };
}

export const ACCENT_PRESETS: AccentPresetSpec[] = [
  {
    id: 'indigo',
    label: '靛蓝紫',
    swatch: '#6366f1',
    light: {
      accent: '#6366f1',
      hover: '#4f46e5',
      accent2: '#8b5cf6',
      gradient: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 55%, #a855f7 100%)',
      soft: 'rgba(99, 102, 241, 0.12)',
      border: 'rgba(99, 102, 241, 0.48)',
    },
    dark: {
      accent: '#818cf8',
      hover: '#a5b4fc',
      accent2: '#a78bfa',
      gradient: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 55%, #a855f7 100%)',
      soft: 'rgba(129, 140, 248, 0.17)',
      border: 'rgba(129, 140, 248, 0.52)',
    },
  },
  {
    id: 'sky',
    label: '晴空蓝',
    swatch: '#0ea5e9',
    light: {
      accent: '#0284c7',
      hover: '#0369a1',
      accent2: '#38bdf8',
      gradient: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 55%, #38bdf8 100%)',
      soft: 'rgba(14, 165, 233, 0.12)',
      border: 'rgba(14, 165, 233, 0.48)',
    },
    dark: {
      accent: '#38bdf8',
      hover: '#7dd3fc',
      accent2: '#0ea5e9',
      gradient: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 55%, #38bdf8 100%)',
      soft: 'rgba(56, 189, 248, 0.16)',
      border: 'rgba(56, 189, 248, 0.52)',
    },
  },
  {
    id: 'emerald',
    label: '翡翠绿',
    swatch: '#10b981',
    light: {
      accent: '#059669',
      hover: '#047857',
      accent2: '#10b981',
      gradient: 'linear-gradient(135deg, #059669 0%, #10b981 55%, #34d399 100%)',
      soft: 'rgba(16, 185, 129, 0.12)',
      border: 'rgba(16, 185, 129, 0.48)',
    },
    dark: {
      accent: '#34d399',
      hover: '#6ee7b7',
      accent2: '#10b981',
      gradient: 'linear-gradient(135deg, #059669 0%, #10b981 55%, #14b8a6 100%)',
      soft: 'rgba(52, 211, 153, 0.16)',
      border: 'rgba(52, 211, 153, 0.52)',
    },
  },
  {
    id: 'rose',
    label: '珊瑚粉',
    swatch: '#f43f5e',
    light: {
      accent: '#e11d48',
      hover: '#be123c',
      accent2: '#f43f5e',
      gradient: 'linear-gradient(135deg, #e11d48 0%, #f43f5e 55%, #fb7185 100%)',
      soft: 'rgba(244, 63, 94, 0.11)',
      border: 'rgba(244, 63, 94, 0.46)',
    },
    dark: {
      accent: '#fb7185',
      hover: '#fda4af',
      accent2: '#f43f5e',
      gradient: 'linear-gradient(135deg, #e11d48 0%, #f43f5e 55%, #ec4899 100%)',
      soft: 'rgba(251, 113, 133, 0.16)',
      border: 'rgba(251, 113, 133, 0.52)',
    },
  },
  {
    id: 'amber',
    label: '暖阳金',
    swatch: '#f59e0b',
    light: {
      accent: '#d97706',
      hover: '#b45309',
      accent2: '#f59e0b',
      gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 55%, #fbbf24 100%)',
      soft: 'rgba(245, 158, 11, 0.13)',
      border: 'rgba(245, 158, 11, 0.48)',
    },
    dark: {
      accent: '#fbbf24',
      hover: '#fcd34d',
      accent2: '#f59e0b',
      gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 55%, #fb923c 100%)',
      soft: 'rgba(251, 191, 36, 0.16)',
      border: 'rgba(251, 191, 36, 0.52)',
    },
  },
  {
    id: 'slate',
    label: '极简石墨',
    swatch: '#475569',
    light: {
      accent: '#334155',
      hover: '#1e293b',
      accent2: '#475569',
      gradient: 'linear-gradient(135deg, #334155 0%, #475569 100%)',
      soft: 'rgba(51, 65, 85, 0.1)',
      border: 'rgba(51, 65, 85, 0.42)',
    },
    dark: {
      accent: '#cbd5e1',
      hover: '#f1f5f9',
      accent2: '#94a3b8',
      gradient: 'linear-gradient(135deg, #475569 0%, #64748b 100%)',
      soft: 'rgba(203, 213, 225, 0.14)',
      border: 'rgba(203, 213, 225, 0.45)',
    },
  },
];

const STORAGE_KEY = 'ai-chat-app-preferences';
const DESKTOP_KEY = 'app-preferences';

export function sanitizeAppPreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_PREFERENCES };
  const s = raw as Partial<AppPreferences>;
  const validAccents = new Set<AccentPresetId>(ACCENT_PRESETS.map((a) => a.id));

  const isLegacyVersion = (Number(s.prefsVersion) || 1) < 2;

  return {
    prefsVersion: 2,
    startPage: s.startPage === 'agent' ? 'agent' : 'canvas',
    accentPreset: s.accentPreset && validAccents.has(s.accentPreset) ? s.accentPreset : 'indigo',
    uiScale:
      typeof s.uiScale === 'number' && Number.isFinite(s.uiScale)
        ? Math.min(1.12, Math.max(0.9, s.uiScale))
        : 1,
    highContrastText: s.highContrastText !== false,
    motionLevel: s.motionLevel === 'subtle' || s.motionLevel === 'none' ? s.motionLevel : 'full',
    ambientAurora: s.ambientAurora !== false,
    desktopNotifications: s.desktopNotifications !== false,

    crispTextRendering: s.crispTextRendering !== false,
    canvasFontSize:
      typeof s.canvasFontSize === 'number' && Number.isFinite(s.canvasFontSize)
        ? Math.min(18, Math.max(12, s.canvasFontSize))
        : 14,
    defaultCanvasScale:
      typeof s.defaultCanvasScale === 'number' && Number.isFinite(s.defaultCanvasScale)
        ? Math.min(1.2, Math.max(0.7, s.defaultCanvasScale))
        : 1,
    defaultToolMode: isLegacyVersion
      ? 'pan'
      : s.defaultToolMode === 'select'
        ? 'select'
        : 'pan',
    wheelBehavior: s.wheelBehavior === 'pan' ? 'pan' : 'zoom',
    wheelZoomSpeed:
      typeof s.wheelZoomSpeed === 'number' && Number.isFinite(s.wheelZoomSpeed)
        ? Math.min(1.8, Math.max(0.5, s.wheelZoomSpeed))
        : 1,
    inertialPan: s.inertialPan !== false,
    smoothCameraFlight: s.smoothCameraFlight !== false,
    gridSnapStep: s.gridSnapStep === 10 || s.gridSnapStep === 40 ? s.gridSnapStep : 20,
    openAgentByDefault: s.openAgentByDefault !== false,

    agentCustomInstructions: typeof s.agentCustomInstructions === 'string' ? s.agentCustomInstructions : '',
    agentWorkflowDensity:
      s.agentWorkflowDensity === 'compact' || s.agentWorkflowDensity === 'detailed'
        ? s.agentWorkflowDensity
        : 'balanced',
    agentStaggerMs:
      s.agentStaggerMs === 0 || s.agentStaggerMs === 25 ? s.agentStaggerMs : 65,
    agentAllowAutoRun: s.agentAllowAutoRun !== false,
    agentLocalFallback: s.agentLocalFallback !== false,
    agentHistoryTurns:
      s.agentHistoryTurns === 4 || s.agentHistoryTurns === 16 ? s.agentHistoryTurns : 8,
  };
}

function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeAppPreferences(JSON.parse(raw)) : { ...DEFAULT_APP_PREFERENCES };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

function persistPreferences(prefs: AppPreferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
  if (isDesktopApp()) {
    void writeDesktopStorage(DESKTOP_KEY, prefs);
  }
}

/** Apply visual preferences directly to `:root` CSS variables and data attributes. */
export function applyAppPreferencesToDom(prefs: AppPreferences, isDark?: boolean) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const dark = isDark ?? root.classList.contains('dark');

  const preset = ACCENT_PRESETS.find((p) => p.id === prefs.accentPreset) ?? ACCENT_PRESETS[0];
  const palette = dark ? preset.dark : preset.light;

  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-hover', palette.hover);
  root.style.setProperty('--accent-2', palette.accent2);
  root.style.setProperty('--accent-gradient', palette.gradient);
  root.style.setProperty('--accent-soft', palette.soft);
  root.style.setProperty('--border-accent', palette.border);
  root.style.setProperty('--canvas-font-size', `${prefs.canvasFontSize}px`);
  root.style.fontSize = `${Math.round(prefs.uiScale * 16 * 10) / 10}px`;

  root.dataset.contrast = prefs.highContrastText ? 'high' : 'normal';
  root.dataset.motion = prefs.motionLevel;
  root.dataset.crispText = prefs.crispTextRendering ? 'on' : 'off';
}

interface AppPreferencesState {
  prefs: AppPreferences;
  setPref: <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => void;
  patchPrefs: (patch: Partial<AppPreferences>) => void;
  resetPrefs: () => void;
}

const initialPrefs = loadPreferences();
applyAppPreferencesToDom(initialPrefs);

export const useAppPreferencesStore = create<AppPreferencesState>((set) => ({
  prefs: initialPrefs,

  setPref: (key, value) => {
    set((s) => {
      const next = sanitizeAppPreferences({ ...s.prefs, [key]: value });
      persistPreferences(next);
      applyAppPreferencesToDom(next);
      return { prefs: next };
    });
  },

  patchPrefs: (patch) => {
    set((s) => {
      const next = sanitizeAppPreferences({ ...s.prefs, ...patch });
      persistPreferences(next);
      applyAppPreferencesToDom(next);
      return { prefs: next };
    });
  },

  resetPrefs: () => {
    const next = { ...DEFAULT_APP_PREFERENCES };
    persistPreferences(next);
    applyAppPreferencesToDom(next);
    set({ prefs: next });
  },
}));

export async function hydrateAppPreferencesFromDesktop(): Promise<void> {
  if (!isDesktopApp()) return;
  try {
    const raw = await readDesktopStorage<unknown>(DESKTOP_KEY);
    if (raw && typeof raw === 'object') {
      const next = sanitizeAppPreferences(raw);
      useAppPreferencesStore.setState({ prefs: next });
      applyAppPreferencesToDom(next);
    }
  } catch {
    // Ignore disk hydration errors
  }
}
