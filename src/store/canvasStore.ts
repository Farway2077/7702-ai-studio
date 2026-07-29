import { create } from 'zustand';
import type { Canvas, CanvasNode, CanvasView } from '../types';

interface CanvasState {
  canvases: Canvas[];
  activeCanvasId: string | null;

  newCanvas: () => string;
  deleteCanvas: (id: string) => void;
  renameCanvas: (id: string, title: string) => void;
  setActiveCanvas: (id: string) => void;

  addNode: (canvasId: string, node: CanvasNode) => void;
  updateNode: (canvasId: string, nodeId: string, updates: Partial<CanvasNode>) => void;
  removeNode: (canvasId: string, nodeId: string) => void;
  addConnection: (canvasId: string, fromNodeId: string, toNodeId: string) => void;
  removeConnection: (canvasId: string, fromNodeId: string, toNodeId: string) => void;
  updateView: (canvasId: string, view: Partial<CanvasView>) => void;

  getActiveCanvas: () => Canvas | undefined;
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function loadCanvases(): Canvas[] {
  try {
    const raw = localStorage.getItem('ai-chat-canvases');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** localStorage 序列化配额降级：依次尝试去掉占空间的内容 */
function saveCanvases(canvases: Canvas[]) {
  const variants: Canvas[][] = [
    canvases,
    // 降级 1：移除节点中的 base64 图片数据
    canvases.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        generatedImages: undefined,
        url: n.url?.startsWith('data:') ? undefined : n.url,
      })),
    })),
    // 降级 2：只保留每个画布最近 50 个节点
    canvases.map((c) => ({
      ...c,
      nodes: c.nodes.slice(-50),
    })),
  ];

  for (const variant of variants) {
    try {
      localStorage.setItem('ai-chat-canvases', JSON.stringify(variant));
      return;
    } catch {
      // 配额不足，尝试下一级降级
    }
  }
}

const DEFAULT_VIEW: CanvasView = { x: 0, y: 0, scale: 1 };

export const useCanvasStore = create<CanvasState>((set, get) => ({
  canvases: loadCanvases(),
  activeCanvasId: null,

  newCanvas: () => {
    const id = genId();
    const canvas: Canvas = {
      id,
      title: '新画布',
      nodes: [],
      view: { ...DEFAULT_VIEW },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((s) => {
      const canvases = [canvas, ...s.canvases];
      saveCanvases(canvases);
      return { canvases, activeCanvasId: id };
    });
    return id;
  },

  deleteCanvas: (id) => {
    set((s) => {
      const canvases = s.canvases.filter((c) => c.id !== id);
      saveCanvases(canvases);
      const nextActive =
        s.activeCanvasId === id ? canvases[0]?.id ?? null : s.activeCanvasId;
      return { canvases, activeCanvasId: nextActive };
    });
  },

  renameCanvas: (id, title) => {
    set((s) => {
      const canvases = s.canvases.map((c) =>
        c.id === id ? { ...c, title: title.trim() || c.title, updatedAt: Date.now() } : c,
      );
      saveCanvases(canvases);
      return { canvases };
    });
  },

  setActiveCanvas: (id) => set({ activeCanvasId: id }),

  addNode: (canvasId, node) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: [...c.nodes, node],
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  updateNode: (canvasId, nodeId, updates) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: c.nodes.map((n) =>
            n.id === nodeId ? { ...n, ...updates, updatedAt: Date.now() } : n,
          ),
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  removeNode: (canvasId, nodeId) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: c.nodes
            .filter((n) => n.id !== nodeId)
            .map((n) =>
              n.connections
                ? { ...n, connections: n.connections.filter((id) => id !== nodeId) }
                : n,
            ),
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  addConnection: (canvasId, fromNodeId, toNodeId) => {
    if (fromNodeId === toNodeId) return;
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: c.nodes.map((n) => {
            if (n.id !== fromNodeId) return n;
            const conns = n.connections ?? [];
            if (conns.includes(toNodeId)) return n;
            return { ...n, connections: [...conns, toNodeId], updatedAt: Date.now() };
          }),
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  removeConnection: (canvasId, fromNodeId, toNodeId) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: c.nodes.map((n) => {
            if (n.id !== fromNodeId || !n.connections) return n;
            return {
              ...n,
              connections: n.connections.filter((id) => id !== toNodeId),
              updatedAt: Date.now(),
            };
          }),
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  updateView: (canvasId, view) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          view: { ...c.view, ...view },
          updatedAt: Date.now(),
        };
      });
      saveCanvases(canvases);
      return { canvases };
    });
  },

  getActiveCanvas: () => {
    const { canvases, activeCanvasId } = get();
    return canvases.find((c) => c.id === activeCanvasId);
  },
}));
