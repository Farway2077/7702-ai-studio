import { create } from 'zustand';
import { genId } from '../utils/id';

/** 应用顶层模式：无限画布（主力）/ Agent 导航页 */
export type AppMode = 'canvas' | 'agent';

/** 总设置中心分类标签 */
export type SettingsTab = 'general' | 'canvas' | 'agent' | 'api' | 'data' | 'shortcuts';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface UIState {
  appMode: AppMode;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  sidebarCollapsed: boolean;
  toasts: ToastItem[];

  setAppMode: (mode: AppMode) => void;
  enterAgent: () => void;
  enterCanvas: () => void;
  openSettings: (tab?: SettingsTab) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  closeSettings: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  pushToast: (message: string, type?: ToastType, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useUIStore = create<UIState>((set) => ({
  appMode: 'canvas',
  settingsOpen: false,
  settingsTab: 'general',
  sidebarCollapsed: true,
  toasts: [],

  setAppMode: (appMode) => set({ appMode }),
  enterAgent: () => set({ appMode: 'agent' }),
  enterCanvas: () => set({ appMode: 'canvas' }),
  openSettings: (tab) =>
    set((s) => ({ settingsOpen: true, settingsTab: tab ?? s.settingsTab })),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  closeSettings: () => set({ settingsOpen: false }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  pushToast: (message, type = 'info', durationMs = 3200) => {
    const id = genId('toast');
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, type, message }],
    }));
    const timer = setTimeout(() => {
      toastTimers.delete(id);
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, durationMs);
    toastTimers.set(id, timer);
  },

  dismissToast: (id) => {
    const timer = toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.delete(id);
    }
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));
