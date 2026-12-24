import { create } from 'zustand';
import type { AgentActionRecord } from '../agent/canvasTools';
import { genId } from '../utils/id';

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isStreaming?: boolean;
  usedLocalFallback?: boolean;
  actions?: AgentActionRecord[];
  error?: string;
  timestamp: number;
}

interface PendingDispatch {
  canvasId: string;
  prompt: string;
}

interface AgentState {
  messagesByCanvas: Record<string, AgentMessage[]>;
  panelOpen: boolean;
  isRunning: boolean;
  pendingDispatch: PendingDispatch | null;

  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  setIsRunning: (running: boolean) => void;
  queueDispatch: (canvasId: string, prompt: string) => void;
  consumePendingDispatch: () => PendingDispatch | null;

  addMessage: (canvasId: string, msg: Omit<AgentMessage, 'id' | 'timestamp'>) => string;
  updateMessage: (canvasId: string, msgId: string, patch: Partial<AgentMessage>) => void;
  appendAction: (canvasId: string, msgId: string, action: AgentActionRecord) => void;
  clearMessages: (canvasId: string) => void;
}

export const useAgentStore = create<AgentState>((set, get) => ({
  messagesByCanvas: {},
  panelOpen: true,
  isRunning: false,
  pendingDispatch: null,

  setPanelOpen: (panelOpen) => set({ panelOpen }),
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setIsRunning: (isRunning) => set({ isRunning }),

  queueDispatch: (canvasId, prompt) =>
    set({ pendingDispatch: { canvasId, prompt }, panelOpen: true }),

  consumePendingDispatch: () => {
    const pending = get().pendingDispatch;
    if (pending) set({ pendingDispatch: null });
    return pending;
  },

  addMessage: (canvasId, msg) => {
    const id = genId('amsg');
    const full: AgentMessage = {
      ...msg,
      id,
      timestamp: Date.now(),
    };
    set((s) => ({
      messagesByCanvas: {
        ...s.messagesByCanvas,
        [canvasId]: [...(s.messagesByCanvas[canvasId] ?? []), full],
      },
    }));
    return id;
  },

  updateMessage: (canvasId, msgId, patch) => {
    set((s) => ({
      messagesByCanvas: {
        ...s.messagesByCanvas,
        [canvasId]: (s.messagesByCanvas[canvasId] ?? []).map((m) =>
          m.id === msgId ? { ...m, ...patch } : m,
        ),
      },
    }));
  },

  appendAction: (canvasId, msgId, action) => {
    set((s) => ({
      messagesByCanvas: {
        ...s.messagesByCanvas,
        [canvasId]: (s.messagesByCanvas[canvasId] ?? []).map((m) =>
          m.id === msgId ? { ...m, actions: [...(m.actions ?? []), action] } : m,
        ),
      },
    }));
  },

  clearMessages: (canvasId) => {
    set((s) => ({
      messagesByCanvas: {
        ...s.messagesByCanvas,
        [canvasId]: [],
      },
    }));
  },
}));
