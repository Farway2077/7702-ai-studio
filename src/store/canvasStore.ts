import { create } from 'zustand';
import type {
  Canvas,
  CanvasAlignMode,
  CanvasEdge,
  CanvasGridMode,
  CanvasNode,
  CanvasNodeColor,
  CanvasView,
  CanvasWireStyle,
} from '../types';
import { genId } from '../utils/id';
import {
  computeAlignedPositions,
  getNodesBoundingBox,
  resolveCanvasEdges,
} from '../utils/canvasGeometry';
import { instantiateCanvasTemplate } from '../config/canvasTemplates';
import { isDesktopApp, readDesktopStorage, writeDesktopStorage } from '../utils/desktop';
import { useAppPreferencesStore } from './appPreferencesStore';

interface CanvasSnapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

interface CanvasHistory {
  past: CanvasSnapshot[];
  future: CanvasSnapshot[];
}

interface CanvasPreferences {
  gridMode: CanvasGridMode;
  snapEnabled: boolean;
  wireStyle: CanvasWireStyle;
  showMinimap: boolean;
}

interface CanvasState {
  canvases: Canvas[];
  activeCanvasId: string | null;
  history: Record<string, CanvasHistory>;
  preferences: CanvasPreferences;
  desktopHydrated: boolean;

  newCanvas: (title?: string) => string;
  createCanvasFromTemplate: (templateId: string) => string;
  duplicateCanvas: (id: string) => string | null;
  importCanvas: (rawCanvas: Partial<Canvas>) => string;
  deleteCanvas: (id: string) => void;
  renameCanvas: (id: string, title: string) => void;
  setActiveCanvas: (id: string | null) => void;

  pushHistorySnapshot: (canvasId: string) => void;
  undo: (canvasId: string) => boolean;
  redo: (canvasId: string) => boolean;
  canUndo: (canvasId: string) => boolean;
  canRedo: (canvasId: string) => boolean;

  addNode: (canvasId: string, node: CanvasNode) => void;
  addNodes: (canvasId: string, nodes: CanvasNode[], edges?: CanvasEdge[]) => void;
  addImageNode: (
    canvasId: string | null,
    opts: { url: string; content: string; x?: number; y?: number; width?: number; height?: number },
  ) => string;
  updateNode: (canvasId: string, nodeId: string, updates: Partial<CanvasNode>, immediate?: boolean) => void;
  updateNodes: (
    canvasId: string,
    updatesById: Record<string, Partial<CanvasNode>>,
    options?: { immediate?: boolean; recordHistory?: boolean },
  ) => void;
  moveNodes: (
    canvasId: string,
    positions: Record<string, { x: number; y: number }>,
    options?: { immediate?: boolean; recordHistory?: boolean },
  ) => void;
  duplicateNode: (canvasId: string, nodeId: string) => string | null;
  duplicateNodes: (canvasId: string, nodeIds: string[]) => string[];
  removeNode: (canvasId: string, nodeId: string) => void;
  removeNodes: (canvasId: string, nodeIds: string[]) => void;

  bringToFront: (canvasId: string, nodeIds: string[]) => void;
  sendToBack: (canvasId: string, nodeIds: string[]) => void;
  setNodesColor: (canvasId: string, nodeIds: string[], color: CanvasNodeColor) => void;
  toggleLockNodes: (canvasId: string, nodeIds: string[]) => void;
  toggleCollapseNodes: (canvasId: string, nodeIds: string[]) => void;
  alignNodes: (canvasId: string, nodeIds: string[], mode: CanvasAlignMode) => boolean;
  wrapNodesInGroup: (canvasId: string, nodeIds: string[], title?: string) => string | null;

  addConnection: (canvasId: string, fromNodeId: string, toNodeId: string) => void;
  removeConnection: (canvasId: string, fromNodeId: string, toNodeId: string) => void;
  addEdge: (canvasId: string, fromNodeId: string, toNodeId: string, label?: string) => string | null;
  removeEdge: (canvasId: string, edgeId: string) => void;
  updateEdgeLabel: (canvasId: string, edgeId: string, label: string) => void;

  updateView: (canvasId: string, view: Partial<CanvasView>) => void;
  setPreference: <K extends keyof CanvasPreferences>(key: K, value: CanvasPreferences[K]) => void;

  getActiveCanvas: () => Canvas | undefined;
}

const CANVASES_KEY = 'ai-chat-canvases';
const ACTIVE_CANVAS_KEY = 'ai-chat-active-canvas';
const PREFS_KEY = 'ai-chat-canvas-prefs';
const DESKTOP_STORAGE_KEY = 'canvases';
const MAX_HISTORY = 60;
const DEFAULT_VIEW: CanvasView = { x: 0, y: 0, scale: 1 };
const DEFAULT_PREFS: CanvasPreferences = {
  gridMode: 'dots',
  snapEnabled: true,
  wireStyle: 'bezier',
  showMinimap: true,
};

function cloneNodes(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.map((n) => ({
    ...n,
    connections: n.connections ? [...n.connections] : undefined,
    genParams: n.genParams ? { ...n.genParams } : undefined,
    generatedImages: n.generatedImages ? n.generatedImages.map((img) => ({ ...img })) : undefined,
    videoParams: n.videoParams ? { ...n.videoParams } : undefined,
    generatedVideo: n.generatedVideo ? { ...n.generatedVideo } : undefined,
  }));
}

function cloneEdges(edges?: CanvasEdge[]): CanvasEdge[] {
  return (edges ?? []).map((e) => ({ ...e }));
}

function takeSnapshot(canvas: Canvas): CanvasSnapshot {
  return {
    nodes: cloneNodes(canvas.nodes),
    edges: cloneEdges(resolveCanvasEdges(canvas.nodes, canvas.edges)),
  };
}

function pushToHistoryMap(
  history: Record<string, CanvasHistory>,
  canvas: Canvas,
): Record<string, CanvasHistory> {
  const prev = history[canvas.id] ?? { past: [], future: [] };
  const nextPast = [...prev.past.slice(-(MAX_HISTORY - 1)), takeSnapshot(canvas)];
  return {
    ...history,
    [canvas.id]: { past: nextPast, future: [] },
  };
}

/** 恢复已保存的画布，清理刷新中断遗留的 generating/isStreaming 卡死状态 */
export function sanitizeLoadedCanvases(raw: unknown): Canvas[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Canvas => Boolean(item) && typeof item === 'object' && typeof (item as Canvas).id === 'string')
    .map((canvas) => {
      const nodes = Array.isArray(canvas.nodes)
        ? canvas.nodes.map((node) => {
            const next = { ...node };
            if (next.isStreaming) {
              next.isStreaming = false;
            }
            if (next.genStatus === 'generating') {
              next.genStatus = next.generatedImages?.length ? 'done' : 'idle';
            }
            if (next.videoStatus === 'queued' || next.videoStatus === 'in_progress') {
              next.videoStatus = next.generatedVideo ? 'completed' : 'idle';
            }
            return next;
          })
        : [];
      const edges = resolveCanvasEdges(
        nodes,
        Array.isArray(canvas.edges) ? canvas.edges : undefined,
      );
      return {
        ...canvas,
        title: typeof canvas.title === 'string' && canvas.title.trim() ? canvas.title : '新画布',
        view:
          canvas.view && typeof canvas.view.scale === 'number' && Number.isFinite(canvas.view.scale)
            ? canvas.view
            : { ...DEFAULT_VIEW },
        nodes,
        edges,
      };
    });
}

function loadCanvases(): Canvas[] {
  try {
    const raw = localStorage.getItem(CANVASES_KEY);
    return raw ? sanitizeLoadedCanvases(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function loadActiveCanvasId(canvases: Canvas[]): string | null {
  try {
    const stored = localStorage.getItem(ACTIVE_CANVAS_KEY);
    if (stored && canvases.some((c) => c.id === stored)) return stored;
  } catch {
    // 忽略
  }
  return canvases[0]?.id ?? null;
}

function saveActiveCanvasId(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_CANVAS_KEY, id);
    else localStorage.removeItem(ACTIVE_CANVAS_KEY);
  } catch {
    // 忽略
  }
}

function loadPreferences(): CanvasPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<CanvasPreferences>;
    return {
      gridMode: parsed.gridMode === 'lines' || parsed.gridMode === 'none' ? parsed.gridMode : 'dots',
      snapEnabled: parsed.snapEnabled !== false,
      wireStyle: parsed.wireStyle === 'step' || parsed.wireStyle === 'straight' ? parsed.wireStyle : 'bezier',
      showMinimap: parsed.showMinimap !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePreferences(prefs: CanvasPreferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 忽略
  }
}

/** localStorage 序列化配额降级 + 桌面端完整无损落盘 */
function saveCanvases(canvases: Canvas[]) {
  if (isDesktopApp()) {
    void writeDesktopStorage(DESKTOP_STORAGE_KEY, canvases);
  }

  const stripInlineImages = (nodes: CanvasNode[]) =>
    nodes.map((n) => ({
      ...n,
      generatedImages: n.generatedImages?.filter((img) => !img.url.startsWith('data:')),
      url: n.url?.startsWith('data:') ? undefined : n.url,
    }));

  const variants: Canvas[][] = [
    canvases,
    canvases.map((c) => ({ ...c, nodes: stripInlineImages(c.nodes) })),
    canvases.map((c) => ({
      ...c,
      nodes: stripInlineImages(c.nodes.slice(-50)).map((n) => ({
        ...n,
        generatedImages: undefined,
      })),
    })),
  ];

  for (const variant of variants) {
    try {
      localStorage.setItem(CANVASES_KEY, JSON.stringify(variant));
      return;
    } catch {
      // 配额不足，尝试下一级降级
    }
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCanvases: Canvas[] | null = null;

function schedulePersist(canvases: Canvas[]) {
  pendingCanvases = canvases;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (pendingCanvases) {
      saveCanvases(pendingCanvases);
      pendingCanvases = null;
    }
  }, 400);
}

function persistNow(canvases: Canvas[]) {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  pendingCanvases = null;
  saveCanvases(canvases);
}

export function flushCanvasPersistence() {
  if (pendingCanvases) {
    persistNow(pendingCanvases);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushCanvasPersistence);
  window.addEventListener('beforeunload', flushCanvasPersistence);
}

function nextTopZIndex(nodes: CanvasNode[], isGroup = false): number {
  if (isGroup) return 0;
  let max = 1;
  for (const n of nodes) {
    if (n.type !== 'group') {
      max = Math.max(max, n.zIndex ?? 2);
    }
  }
  return max + 1;
}

const initialCanvases = loadCanvases();

export const useCanvasStore = create<CanvasState>((set, get) => ({
  canvases: initialCanvases,
  activeCanvasId: loadActiveCanvasId(initialCanvases),
  history: {},
  preferences: loadPreferences(),
  desktopHydrated: !isDesktopApp(),

  newCanvas: (title) => {
    const id = genId('canvas');
    const defaultScale = useAppPreferencesStore.getState().prefs.defaultCanvasScale;
    const canvas: Canvas = {
      id,
      title: title?.trim() || '新画布',
      nodes: [],
      edges: [],
      view: { x: 0, y: 0, scale: defaultScale },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((s) => {
      const canvases = [canvas, ...s.canvases];
      persistNow(canvases);
      saveActiveCanvasId(id);
      return { canvases, activeCanvasId: id };
    });
    return id;
  },

  createCanvasFromTemplate: (templateId) => {
    const tpl = instantiateCanvasTemplate(templateId);
    const id = genId('canvas');
    const now = Date.now();
    const defaultScale = useAppPreferencesStore.getState().prefs.defaultCanvasScale;
    const canvas: Canvas = {
      id,
      title: tpl.title,
      nodes: tpl.nodes,
      edges: tpl.edges,
      view: { x: 64, y: 74, scale: defaultScale },
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const canvases = [canvas, ...s.canvases];
      persistNow(canvases);
      saveActiveCanvasId(id);
      return { canvases, activeCanvasId: id };
    });
    return id;
  },

  duplicateCanvas: (id) => {
    const source = get().canvases.find((c) => c.id === id);
    if (!source) return null;
    const now = Date.now();
    const idMap = new Map<string, string>();
    const newNodes = cloneNodes(source.nodes).map((n) => {
      const nextId = genId('node');
      idMap.set(n.id, nextId);
      return { ...n, id: nextId, isStreaming: false, createdAt: now, updatedAt: now };
    });
    for (const n of newNodes) {
      if (n.connections) {
        n.connections = n.connections
          .map((oldId) => idMap.get(oldId))
          .filter((mapped): mapped is string => Boolean(mapped));
      }
    }
    const newEdges = resolveCanvasEdges(source.nodes, source.edges)
      .map((e) => {
        const from = idMap.get(e.from);
        const to = idMap.get(e.to);
        if (!from || !to) return null;
        return { ...e, id: genId('edge'), from, to };
      })
      .filter((e): e is CanvasEdge => Boolean(e));

    const copyId = genId('canvas');
    const copy: Canvas = {
      id: copyId,
      title: `${source.title} (副本)`,
      nodes: newNodes,
      edges: newEdges,
      view: { ...source.view },
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const canvases = [copy, ...s.canvases];
      persistNow(canvases);
      saveActiveCanvasId(copyId);
      return { canvases, activeCanvasId: copyId };
    });
    return copyId;
  },

  importCanvas: (rawCanvas) => {
    const now = Date.now();
    const sanitized = sanitizeLoadedCanvases([
      {
        id: genId('canvas'),
        title: rawCanvas.title || '导入画布',
        nodes: Array.isArray(rawCanvas.nodes) ? rawCanvas.nodes : [],
        edges: Array.isArray(rawCanvas.edges) ? rawCanvas.edges : [],
        view: rawCanvas.view ?? { ...DEFAULT_VIEW },
        createdAt: now,
        updatedAt: now,
      },
    ])[0];
    const idMap = new Map<string, string>();
    const nodes = sanitized.nodes.map((n) => {
      const nextId = genId('node');
      idMap.set(n.id, nextId);
      return { ...n, id: nextId };
    });
    for (const n of nodes) {
      if (n.connections) {
        n.connections = n.connections
          .map((oldId) => idMap.get(oldId))
          .filter((mapped): mapped is string => Boolean(mapped));
      }
    }
    const edges = (sanitized.edges ?? [])
      .map((e) => {
        const from = idMap.get(e.from);
        const to = idMap.get(e.to);
        if (!from || !to) return null;
        return { ...e, id: genId('edge'), from, to };
      })
      .filter((e): e is CanvasEdge => Boolean(e));

    const imported: Canvas = { ...sanitized, nodes, edges };
    set((s) => {
      const canvases = [imported, ...s.canvases];
      persistNow(canvases);
      saveActiveCanvasId(imported.id);
      return { canvases, activeCanvasId: imported.id };
    });
    return imported.id;
  },

  deleteCanvas: (id) => {
    set((s) => {
      const canvases = s.canvases.filter((c) => c.id !== id);
      const nextHistory = { ...s.history };
      delete nextHistory[id];
      persistNow(canvases);
      const nextActive =
        s.activeCanvasId === id ? canvases[0]?.id ?? null : s.activeCanvasId;
      saveActiveCanvasId(nextActive);
      return { canvases, activeCanvasId: nextActive, history: nextHistory };
    });
  },

  renameCanvas: (id, title) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    set((s) => {
      const canvases = s.canvases.map((c) =>
        c.id === id ? { ...c, title: trimmed, updatedAt: Date.now() } : c,
      );
      persistNow(canvases);
      return { canvases };
    });
  },

  setActiveCanvas: (id) => {
    saveActiveCanvasId(id);
    set({ activeCanvasId: id });
  },

  pushHistorySnapshot: (canvasId) => {
    set((s) => {
      const canvas = s.canvases.find((c) => c.id === canvasId);
      if (!canvas) return s;
      return { history: pushToHistoryMap(s.history, canvas) };
    });
  },

  undo: (canvasId) => {
    const state = get();
    const canvas = state.canvases.find((c) => c.id === canvasId);
    const hist = state.history[canvasId];
    if (!canvas || !hist || hist.past.length === 0) return false;

    const target = hist.past[hist.past.length - 1];
    const currentSnap = takeSnapshot(canvas);

    set((s) => {
      const canvases = s.canvases.map((c) =>
        c.id === canvasId
          ? {
              ...c,
              nodes: cloneNodes(target.nodes),
              edges: cloneEdges(target.edges),
              updatedAt: Date.now(),
            }
          : c,
      );
      persistNow(canvases);
      return {
        canvases,
        history: {
          ...s.history,
          [canvasId]: {
            past: hist.past.slice(0, -1),
            future: [...hist.future.slice(-(MAX_HISTORY - 1)), currentSnap],
          },
        },
      };
    });
    return true;
  },

  redo: (canvasId) => {
    const state = get();
    const canvas = state.canvases.find((c) => c.id === canvasId);
    const hist = state.history[canvasId];
    if (!canvas || !hist || hist.future.length === 0) return false;

    const target = hist.future[hist.future.length - 1];
    const currentSnap = takeSnapshot(canvas);

    set((s) => {
      const canvases = s.canvases.map((c) =>
        c.id === canvasId
          ? {
              ...c,
              nodes: cloneNodes(target.nodes),
              edges: cloneEdges(target.edges),
              updatedAt: Date.now(),
            }
          : c,
      );
      persistNow(canvases);
      return {
        canvases,
        history: {
          ...s.history,
          [canvasId]: {
            past: [...hist.past.slice(-(MAX_HISTORY - 1)), currentSnap],
            future: hist.future.slice(0, -1),
          },
        },
      };
    });
    return true;
  },

  canUndo: (canvasId) => (get().history[canvasId]?.past.length ?? 0) > 0,
  canRedo: (canvasId) => (get().history[canvasId]?.future.length ?? 0) > 0,

  addNode: (canvasId, node) => {
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = pushToHistoryMap(s.history, target);
      const zIndex = node.zIndex ?? nextTopZIndex(target.nodes, node.type === 'group');
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: [...c.nodes, { ...node, zIndex }],
          updatedAt: Date.now(),
        };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  addNodes: (canvasId, newNodes, newEdges = []) => {
    if (newNodes.length === 0 && newEdges.length === 0) return;
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = pushToHistoryMap(s.history, target);
      let topZ = nextTopZIndex(target.nodes, false);
      const stamped = newNodes.map((n) => ({
        ...n,
        zIndex: n.zIndex ?? (n.type === 'group' ? 0 : topZ++),
      }));
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const mergedNodes = [...c.nodes, ...stamped];
        const mergedEdges = resolveCanvasEdges(mergedNodes, [...(c.edges ?? []), ...newEdges]);
        return {
          ...c,
          nodes: mergedNodes,
          edges: mergedEdges,
          updatedAt: Date.now(),
        };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  addImageNode: (canvasId, opts) => {
    const state = get();
    const targetId = canvasId && state.canvases.some((c) => c.id === canvasId)
      ? canvasId
      : state.activeCanvasId && state.canvases.some((c) => c.id === state.activeCanvasId)
        ? state.activeCanvasId
        : state.canvases[0]?.id ?? state.newCanvas();

    const targetCanvas = get().canvases.find((c) => c.id === targetId);
    const offset = (targetCanvas?.nodes.length ?? 0) * 28;
    const nodeId = genId('node');
    const now = Date.now();
    get().addNode(targetId, {
      id: nodeId,
      type: 'image',
      x: opts.x ?? 120 + offset,
      y: opts.y ?? 120 + offset,
      width: opts.width ?? 270,
      height: opts.height ?? 180,
      content: opts.content,
      url: opts.url,
      createdAt: now,
      updatedAt: now,
    });
    return nodeId;
  },

  updateNode: (canvasId, nodeId, updates, immediate = false) => {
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
      if (immediate) persistNow(canvases);
      else schedulePersist(canvases);
      return { canvases };
    });
  },

  updateNodes: (canvasId, updatesById, options = {}) => {
    const keys = Object.keys(updatesById);
    if (keys.length === 0) return;
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = options.recordHistory ? pushToHistoryMap(s.history, target) : s.history;
      const now = Date.now();
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        return {
          ...c,
          nodes: c.nodes.map((n) => {
            const patch = updatesById[n.id];
            return patch ? { ...n, ...patch, updatedAt: now } : n;
          }),
          updatedAt: now,
        };
      });
      if (options.immediate) persistNow(canvases);
      else schedulePersist(canvases);
      return { canvases, history };
    });
  },

  moveNodes: (canvasId, positions, options = {}) => {
    const patchMap: Record<string, Partial<CanvasNode>> = {};
    for (const [id, pos] of Object.entries(positions)) {
      patchMap[id] = { x: pos.x, y: pos.y };
    }
    get().updateNodes(canvasId, patchMap, options);
  },

  duplicateNode: (canvasId, nodeId) => {
    const created = get().duplicateNodes(canvasId, [nodeId]);
    return created[0] ?? null;
  },

  duplicateNodes: (canvasId, nodeIds) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas || nodeIds.length === 0) return [];
    const selectedSet = new Set(nodeIds);
    const sources = canvas.nodes.filter((n) => selectedSet.has(n.id));
    if (sources.length === 0) return [];

    const now = Date.now();
    const idMap = new Map<string, string>();
    const copies: CanvasNode[] = sources.map((source) => {
      const copyId = genId('node');
      idMap.set(source.id, copyId);
      return {
        ...source,
        id: copyId,
        x: source.x + 36,
        y: source.y + 36,
        locked: false,
        isStreaming: false,
        genStatus: source.type === 'ai-image' ? (source.generatedImages?.length ? 'done' : 'idle') : undefined,
        videoStatus: source.type === 'ai-video' ? (source.generatedVideo ? 'completed' : 'idle') : undefined,
        connections: source.connections ? [...source.connections] : undefined,
        genParams: source.genParams ? { ...source.genParams } : undefined,
        generatedImages: source.generatedImages ? source.generatedImages.map((i) => ({ ...i })) : undefined,
        videoParams: source.videoParams ? { ...source.videoParams } : undefined,
        generatedVideo: source.generatedVideo ? { ...source.generatedVideo } : undefined,
        createdAt: now,
        updatedAt: now,
      };
    });

    // Preserve edges between duplicated nodes
    const existingEdges = resolveCanvasEdges(canvas.nodes, canvas.edges);
    const copiedEdges: CanvasEdge[] = [];
    for (const edge of existingEdges) {
      const from = idMap.get(edge.from);
      const to = idMap.get(edge.to);
      if (from && to) {
        copiedEdges.push({ ...edge, id: genId('edge'), from, to });
      }
    }
    for (const copy of copies) {
      if (copy.connections) {
        copy.connections = copy.connections.map((cid) => idMap.get(cid) ?? cid);
      }
    }

    get().addNodes(canvasId, copies, copiedEdges);
    return copies.map((c) => c.id);
  },

  removeNode: (canvasId, nodeId) => {
    get().removeNodes(canvasId, [nodeId]);
  },

  removeNodes: (canvasId, nodeIds) => {
    if (nodeIds.length === 0) return;
    const removeSet = new Set(nodeIds);
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      // Do not remove locked nodes unless single explicit removal? Respect locked flag on batch removal
      const actualRemove = new Set(
        target.nodes
          .filter((n) => removeSet.has(n.id) && (nodeIds.length === 1 || !n.locked))
          .map((n) => n.id),
      );
      if (actualRemove.size === 0) return s;

      const history = pushToHistoryMap(s.history, target);
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const remainingNodes = c.nodes
          .filter((n) => !actualRemove.has(n.id))
          .map((n) =>
            n.connections
              ? { ...n, connections: n.connections.filter((id) => !actualRemove.has(id)) }
              : n,
          );
        const remainingEdges = (c.edges ?? []).filter(
          (e) => !actualRemove.has(e.from) && !actualRemove.has(e.to),
        );
        return {
          ...c,
          nodes: remainingNodes,
          edges: remainingEdges,
          updatedAt: Date.now(),
        };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  bringToFront: (canvasId, nodeIds) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas || nodeIds.length === 0) return;
    let topZ = nextTopZIndex(canvas.nodes, false);
    const updates: Record<string, Partial<CanvasNode>> = {};
    for (const id of nodeIds) {
      const node = canvas.nodes.find((n) => n.id === id);
      if (!node || node.type === 'group') continue;
      updates[id] = { zIndex: topZ++ };
    }
    get().updateNodes(canvasId, updates, { immediate: true, recordHistory: true });
  },

  sendToBack: (canvasId, nodeIds) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas || nodeIds.length === 0) return;
    let minZ = Infinity;
    for (const n of canvas.nodes) {
      if (n.type !== 'group') minZ = Math.min(minZ, n.zIndex ?? 2);
    }
    const base = Number.isFinite(minZ) ? Math.max(1, minZ - nodeIds.length) : 1;
    const updates: Record<string, Partial<CanvasNode>> = {};
    nodeIds.forEach((id, idx) => {
      const node = canvas.nodes.find((n) => n.id === id);
      if (!node || node.type === 'group') return;
      updates[id] = { zIndex: base + idx };
    });
    get().updateNodes(canvasId, updates, { immediate: true, recordHistory: true });
  },

  setNodesColor: (canvasId, nodeIds, color) => {
    const updates: Record<string, Partial<CanvasNode>> = {};
    for (const id of nodeIds) updates[id] = { color };
    get().updateNodes(canvasId, updates, { immediate: true, recordHistory: true });
  },

  toggleLockNodes: (canvasId, nodeIds) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas || nodeIds.length === 0) return;
    const selected = canvas.nodes.filter((n) => nodeIds.includes(n.id));
    const allLocked = selected.every((n) => n.locked);
    const updates: Record<string, Partial<CanvasNode>> = {};
    for (const n of selected) updates[n.id] = { locked: !allLocked };
    get().updateNodes(canvasId, updates, { immediate: true, recordHistory: true });
  },

  toggleCollapseNodes: (canvasId, nodeIds) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas || nodeIds.length === 0) return;
    const selected = canvas.nodes.filter((n) => nodeIds.includes(n.id) && n.type !== 'group');
    if (selected.length === 0) return;
    const allCollapsed = selected.every((n) => n.collapsed);
    const updates: Record<string, Partial<CanvasNode>> = {};
    for (const n of selected) updates[n.id] = { collapsed: !allCollapsed };
    get().updateNodes(canvasId, updates, { immediate: true, recordHistory: true });
  },

  alignNodes: (canvasId, nodeIds, mode) => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas) return false;
    const targets = canvas.nodes.filter((n) => nodeIds.includes(n.id) && n.type !== 'group');
    const positions = computeAlignedPositions(targets, mode);
    if (Object.keys(positions).length === 0) return false;
    get().moveNodes(canvasId, positions, { immediate: true, recordHistory: true });
    return true;
  },

  wrapNodesInGroup: (canvasId, nodeIds, title = '新分组') => {
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas) return null;
    const targets = canvas.nodes.filter((n) => nodeIds.includes(n.id) && n.type !== 'group');
    const box = getNodesBoundingBox(targets);
    if (!box) return null;
    const padX = 36;
    const padTop = 58;
    const padBottom = 36;
    const groupId = genId('node');
    const now = Date.now();
    get().addNode(canvasId, {
      id: groupId,
      type: 'group',
      title,
      x: Math.round(box.x - padX),
      y: Math.round(box.y - padTop),
      width: Math.round(box.width + padX * 2),
      height: Math.round(box.height + padTop + padBottom),
      content: '',
      color: 'indigo',
      zIndex: 0,
      createdAt: now,
      updatedAt: now,
    });
    return groupId;
  },

  // Legacy connection API: targetNodeId holds reference sourceNodeId in `connections`,
  // and we mirror it into directed `edges` (source -> target) for unified rendering.
  addConnection: (canvasId, fromNodeId, toNodeId) => {
    if (fromNodeId === toNodeId) return;
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = pushToHistoryMap(s.history, target);
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const nodes = c.nodes.map((n) => {
          if (n.id !== fromNodeId) return n;
          const conns = n.connections ?? [];
          if (conns.includes(toNodeId)) return n;
          return { ...n, connections: [...conns, toNodeId], updatedAt: Date.now() };
        });
        const existingEdges = resolveCanvasEdges(nodes, c.edges);
        const alreadyExists = existingEdges.some((e) => e.from === toNodeId && e.to === fromNodeId);
        const edges = alreadyExists
          ? existingEdges
          : [...existingEdges, { id: genId('edge'), from: toNodeId, to: fromNodeId }];
        return { ...c, nodes, edges, updatedAt: Date.now() };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  removeConnection: (canvasId, fromNodeId, toNodeId) => {
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = pushToHistoryMap(s.history, target);
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const nodes = c.nodes.map((n) => {
          if (n.id !== fromNodeId || !n.connections) return n;
          return {
            ...n,
            connections: n.connections.filter((id) => id !== toNodeId),
            updatedAt: Date.now(),
          };
        });
        const edges = (c.edges ?? []).filter(
          (e) => !(e.from === toNodeId && e.to === fromNodeId),
        );
        return { ...c, nodes, edges, updatedAt: Date.now() };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  // General directed edge API: source (fromNodeId) -> target (toNodeId)
  addEdge: (canvasId, fromNodeId, toNodeId, label) => {
    if (fromNodeId === toNodeId) return null;
    const canvas = get().canvases.find((c) => c.id === canvasId);
    if (!canvas) return null;
    const resolved = resolveCanvasEdges(canvas.nodes, canvas.edges);
    if (resolved.some((e) => e.from === fromNodeId && e.to === toNodeId)) {
      return null;
    }

    const edgeId = genId('edge');
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const history = pushToHistoryMap(s.history, target);
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const nodes = c.nodes.map((n) => {
          if (n.id !== toNodeId) return n;
          const conns = n.connections ?? [];
          if (conns.includes(fromNodeId)) return n;
          return { ...n, connections: [...conns, fromNodeId], updatedAt: Date.now() };
        });
        const nextEdges = [
          ...resolveCanvasEdges(c.nodes, c.edges),
          { id: edgeId, from: fromNodeId, to: toNodeId, ...(label ? { label } : {}) },
        ];
        return { ...c, nodes, edges: nextEdges, updatedAt: Date.now() };
      });
      persistNow(canvases);
      return { canvases, history };
    });
    return edgeId;
  },

  removeEdge: (canvasId, edgeId) => {
    set((s) => {
      const target = s.canvases.find((c) => c.id === canvasId);
      if (!target) return s;
      const allEdges = resolveCanvasEdges(target.nodes, target.edges);
      const edge = allEdges.find((e) => e.id === edgeId);
      if (!edge) return s;
      const history = pushToHistoryMap(s.history, target);
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const nodes = c.nodes.map((n) => {
          if (n.id !== edge.to || !n.connections) return n;
          return {
            ...n,
            connections: n.connections.filter((id) => id !== edge.from),
            updatedAt: Date.now(),
          };
        });
        const edges = resolveCanvasEdges(c.nodes, c.edges).filter((e) => e.id !== edgeId);
        return { ...c, nodes, edges, updatedAt: Date.now() };
      });
      persistNow(canvases);
      return { canvases, history };
    });
  },

  updateEdgeLabel: (canvasId, edgeId, label) => {
    set((s) => {
      const canvases = s.canvases.map((c) => {
        if (c.id !== canvasId) return c;
        const edges = resolveCanvasEdges(c.nodes, c.edges).map((e) =>
          e.id === edgeId ? { ...e, label: label.trim() || undefined } : e,
        );
        return { ...c, edges, updatedAt: Date.now() };
      });
      persistNow(canvases);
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
        };
      });
      schedulePersist(canvases);
      return { canvases };
    });
  },

  setPreference: (key, value) => {
    set((s) => {
      const preferences = { ...s.preferences, [key]: value };
      savePreferences(preferences);
      return { preferences };
    });
  },

  getActiveCanvas: () => {
    const { canvases, activeCanvasId } = get();
    return canvases.find((c) => c.id === activeCanvasId);
  },
}));

/** Hydrate canvases from Electron native disk storage (preserves full high-res base64 images). */
export async function hydrateCanvasesFromDesktop(): Promise<void> {
  if (!isDesktopApp()) return;
  try {
    const diskRaw = await readDesktopStorage<unknown>(DESKTOP_STORAGE_KEY);
    if (Array.isArray(diskRaw) && diskRaw.length > 0) {
      const canvases = sanitizeLoadedCanvases(diskRaw);
      if (canvases.length > 0) {
        const activeCanvasId = loadActiveCanvasId(canvases);
        useCanvasStore.setState({ canvases, activeCanvasId, desktopHydrated: true });
        return;
      }
    }

    // First desktop launch: migrate existing localStorage canvases or seed starter template
    const current = useCanvasStore.getState();
    if (current.canvases.length > 0) {
      await writeDesktopStorage(DESKTOP_STORAGE_KEY, current.canvases);
    }
    useCanvasStore.setState({ desktopHydrated: true });
  } catch {
    useCanvasStore.setState({ desktopHydrated: true });
  }
}

/** Ensure there is always an active canvas ready when landing directly in canvas-first desktop mode. */
export function ensureInitialCanvas(): void {
  const state = useCanvasStore.getState();
  if (state.canvases.length === 0) {
    state.createCanvasFromTemplate('starter-studio');
  } else if (!state.activeCanvasId) {
    state.setActiveCanvas(state.canvases[0].id);
  }
}
