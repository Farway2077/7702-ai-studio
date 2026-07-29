import { create } from 'zustand';

/** 应用顶层模式：主页 / 对话 / 画布 */
export type AppMode = 'home' | 'chat' | 'canvas';

/** 对话模式下的子视图：生图（聊天） / 生视频 */
export type ChatView = 'image' | 'video';

interface UIState {
  appMode: AppMode;
  chatView: ChatView;

  setAppMode: (mode: AppMode) => void;
  setChatView: (view: ChatView) => void;
  goHome: () => void;
  enterChat: (view?: ChatView) => void;
  enterCanvas: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  appMode: 'home',
  chatView: 'image',

  setAppMode: (appMode) => set({ appMode }),
  setChatView: (chatView) => set({ chatView }),
  goHome: () => set({ appMode: 'home' }),
  enterChat: (view) => set({ appMode: 'chat', chatView: view ?? 'image' }),
  enterCanvas: () => set({ appMode: 'canvas' }),
}));