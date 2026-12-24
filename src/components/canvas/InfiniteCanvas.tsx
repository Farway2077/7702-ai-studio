import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useAgentStore } from '../../store/agentStore';
import { useAppPreferencesStore } from '../../store/appPreferencesStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useThemeStore } from '../../store/themeStore';
import { useUIStore } from '../../store/uiStore';
import { getPresetModels } from '../../api/adapters';
import CanvasNode from './CanvasNode';
import CanvasDock from './CanvasDock';
import CanvasMinimap from './CanvasMinimap';
import SelectionActionBar from './SelectionActionBar';
import CanvasCommandPalette from './CanvasCommandPalette';
import CanvasContextMenu, { type ContextMenuState } from './CanvasContextMenu';
import CanvasAgentPanel from '../agent/CanvasAgentPanel';
import { subscribeCanvasBridge } from '../../agent/canvasBridge';
import { CameraController } from './cameraEngine';
import type {
  CanvasAlignMode,
  CanvasAIGenParams,
  CanvasNode as CanvasNodeType,
  CanvasNodeColor,
  CanvasNodeType as NodeKind,
  CanvasToolMode,
  CanvasView,
  GenerationSettings,
  RelayConfig,
} from '../../types';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';
import { genId } from '../../utils/id';
import { sanitizeHttpUrl } from '../../utils/url';
import {
  buildWirePath,
  computeSnapAdjustment,
  getGroupMemberIds,
  getNodeRect,
  getNodesBoundingBox,
  getNodeVisualHeight,
  PORT_OFFSET_Y,
  rectsIntersect,
  resolveCanvasEdges,
  type SnapGuide,
} from '../../utils/canvasGeometry';
import {
  exportCanvasToJson,
  exportCanvasToPng,
  importCanvasFromJson,
} from '../../utils/canvasExport';
import { getDesktopAPI } from '../../utils/desktop';

const DEFAULT_VIEW: CanvasView = { x: 0, y: 0, scale: 1 };
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;

interface InfiniteCanvasProps {
  canvasId: string;
  paletteOpenExternal?: boolean;
  onPaletteOpenChange?: (open: boolean) => void;
}

function createDefaultImageParams(
  relay: RelayConfig | undefined,
  settings: GenerationSettings,
): CanvasAIGenParams {
  const enabled = getEnabledModels(relay);
  const models = getImageModels(
    enabled.length > 0 ? enabled : getPresetModels(relay?.providerType ?? 'openai'),
    relay?.providerType,
  );
  const model = models.find((item) => item.id === settings.imageModel)?.id ?? models[0]?.id ?? '';
  const normalized = normalizeImageSelection(
    {
      resolution: settings.resolution,
      aspectRatio: settings.aspectRatio,
      imageCount: settings.imageCount,
      imageQuality: settings.imageQuality,
      imageStyle: settings.imageStyle,
    },
    model,
    relay?.providerType,
  );
  return {
    model,
    size: normalized.resolution,
    quality: normalized.imageQuality,
    style: normalized.imageStyle,
    n: normalized.imageCount,
  };
}

interface ConnectionDragState {
  fromNodeId: string;
  direction: 'input' | 'output';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

interface MarqueeState {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  additive: boolean;
}

type InteractionState =
  | { kind: 'idle' }
  | {
      kind: 'pan';
      startX: number;
      startY: number;
      viewX: number;
      viewY: number;
      lastX: number;
      lastY: number;
      lastTs: number;
      vx: number;
      vy: number;
    }
  | {
      kind: 'drag-nodes';
      anchorNodeId: string;
      startClientX: number;
      startClientY: number;
      initialPositions: Record<string, { x: number; y: number }>;
      dragIds: string[];
      snapshotTaken: boolean;
    }
  | {
      kind: 'resize-node';
      nodeId: string;
      startClientX: number;
      startClientY: number;
      startW: number;
      startH: number;
      snapshotTaken: boolean;
    }
  | { kind: 'marquee'; startX: number; startY: number; additive: boolean; baseSelection: string[] }
  | { kind: 'connect' };

export default function InfiniteCanvas({
  canvasId,
  paletteOpenExternal,
  onPaletteOpenChange,
}: InfiniteCanvasProps) {
  const {
    canvases,
    preferences,
    history,
    updateNode,
    moveNodes,
    updateView,
    addNode,
    removeNodes,
    duplicateNodes,
    addEdge,
    removeEdge,
    updateEdgeLabel,
    pushHistorySnapshot,
    undo,
    redo,
    bringToFront,
    sendToBack,
    setNodesColor,
    toggleLockNodes,
    toggleCollapseNodes,
    alignNodes,
    wrapNodesInGroup,
    setPreference,
    setActiveCanvas,
    createCanvasFromTemplate,
    importCanvas,
  } = useCanvasStore();

  const { getActiveRelay, genSettings } = useSettingsStore();
  const { panelOpen: agentPanelOpen, togglePanel: toggleAgentPanel } = useAgentStore();
  const appPrefs = useAppPreferencesStore((s) => s.prefs);
  const setAppPref = useAppPreferencesStore((s) => s.setPref);
  const { resolved: themeResolved, toggleTheme } = useThemeStore();
  const { pushToast, openSettings } = useUIStore();

  const canvas = canvases.find((c) => c.id === canvasId);
  const initialView = canvas?.view ?? DEFAULT_VIEW;

  const containerRef = useRef<HTMLDivElement>(null);
  const viewportLayerRef = useRef<HTMLDivElement>(null);
  const gridLayerRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<CameraController | null>(null);
  const viewRef = useRef<CanvasView>(initialView);
  const lastHudSyncRef = useRef(0);

  const [hudView, setHudView] = useState<CanvasView>(initialView);
  const [viewportSize, setViewportSize] = useState({ width: 1200, height: 800 });
  const toolMode = appPrefs.defaultToolMode;
  const setToolMode = useCallback(
    (mode: CanvasToolMode) => setAppPref('defaultToolMode', mode),
    [setAppPref],
  );
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draggingIds, setDraggingIds] = useState<Set<string>>(new Set());
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [connectionDrag, setConnectionDrag] = useState<ConnectionDragState | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [linkDialog, setLinkDialog] = useState<{ canvasX: number; canvasY: number; url: string } | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [internalPaletteOpen, setInternalPaletteOpen] = useState(false);
  const [animateLayout, setAnimateLayout] = useState(false);

  const paletteOpen = paletteOpenExternal ?? internalPaletteOpen;
  const setPaletteOpen = useCallback(
    (open: boolean) => {
      setInternalPaletteOpen(open);
      onPaletteOpenChange?.(open);
    },
    [onPaletteOpenChange],
  );

  const interactionRef = useRef<InteractionState>({ kind: 'idle' });
  const connectionDragRef = useRef<ConnectionDragState | null>(null);
  const selectedIdsRef = useRef<string[]>(selectedIds);
  const animateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  useEffect(() => {
    connectionDragRef.current = connectionDrag;
  }, [connectionDrag]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Trigger smooth CSS layout glide briefly when aligning / tidying nodes
  const triggerLayoutAnimation = useCallback(() => {
    setAnimateLayout(true);
    if (animateTimerRef.current) clearTimeout(animateTimerRef.current);
    animateTimerRef.current = setTimeout(() => {
      setAnimateLayout(false);
      animateTimerRef.current = null;
    }, 340);
  }, []);

  useEffect(() => {
    return () => {
      if (animateTimerRef.current) clearTimeout(animateTimerRef.current);
    };
  }, []);

  // Directly apply viewport transform:
  // - During active motion: GPU translate3d + will-change for silky 60/120fps fluidity
  // - On settle / static: snap to physical display pixels, drop will-change, and use 2D
  //   translate/scale (omitting scale() at 100%) so Chromium re-rasterizes vector text razor-sharp!
  const applyCameraDom = useCallback(
    (
      v: CanvasView,
      syncHudMode: 'none' | 'throttled' | 'force' = 'throttled',
      isMoving = true,
    ) => {
      const crisp = useAppPreferencesStore.getState().prefs.crispTextRendering;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const rx = !isMoving && crisp ? Math.round(v.x * dpr) / dpr : v.x;
      const ry = !isMoving && crisp ? Math.round(v.y * dpr) / dpr : v.y;
      const rs =
        !isMoving && crisp
          ? Math.abs(v.scale - 1) < 0.004
            ? 1
            : Math.round(v.scale * 1000) / 1000
          : v.scale;

      viewRef.current = { x: rx, y: ry, scale: rs };
      const vp = viewportLayerRef.current;
      if (vp) {
        if (isMoving || !crisp) {
          vp.style.willChange = 'transform';
          vp.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${rs})`;
        } else {
          vp.style.willChange = 'auto';
          vp.style.transform =
            rs === 1
              ? `translate(${rx}px, ${ry}px)`
              : `translate(${rx}px, ${ry}px) scale(${rs})`;
        }
      }
      const grid = gridLayerRef.current;
      if (grid) {
        const baseStep = preferences.gridMode === 'dots' ? 28 : 40;
        let step = baseStep * rs;
        while (step < 14) step *= 2;
        while (step > 84) step /= 2;
        grid.style.backgroundSize = `${step}px ${step}px`;
        grid.style.backgroundPosition = `${rx}px ${ry}px`;
      }

      if (syncHudMode === 'none') return;
      const now = performance.now();
      if (syncHudMode === 'force' || now - lastHudSyncRef.current > 32) {
        lastHudSyncRef.current = now;
        setHudView({ x: rx, y: ry, scale: rs });
      }
    },
    [preferences.gridMode],
  );

  // Initialize CameraController for this canvas instance
  useEffect(() => {
    const startView = useCanvasStore.getState().canvases.find((c) => c.id === canvasId)?.view ?? DEFAULT_VIEW;
    const ctrl = new CameraController(startView, {
      onFrame: (v) => applyCameraDom(v, 'throttled', true),
      onSettle: (v) => {
        applyCameraDom(v, 'force', false);
        updateView(canvasId, viewRef.current);
      },
    });
    cameraRef.current = ctrl;
    applyCameraDom(startView, 'none', false);
    return () => {
      ctrl.destroy();
      cameraRef.current = null;
    };
  }, [canvasId, applyCameraDom, updateView]);

  // Re-apply crisp transform when grid mode or crispText preference toggles
  useEffect(() => {
    applyCameraDom(viewRef.current, 'none', false);
  }, [preferences.gridMode, appPrefs.crispTextRendering, applyCameraDom]);

  // Track viewport container size for minimap & fit-view calculations
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setViewportSize({ width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clientToCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const v = viewRef.current;
    return {
      x: (clientX - rect.left - v.x) / v.scale,
      y: (clientY - rect.top - v.y) / v.scale,
    };
  }, []);

  const getViewportCenter = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    return {
      x: rect ? (rect.width / 2 - v.x) / v.scale : 0,
      y: rect ? (rect.height / 2 - v.y) / v.scale : 0,
    };
  }, []);

  const moveCameraTo = useCallback(
    (target: CanvasView, forceImmediate = false) => {
      const cam = cameraRef.current;
      if (!cam) return;
      const { smoothCameraFlight, motionLevel } = useAppPreferencesStore.getState().prefs;
      if (forceImmediate || !smoothCameraFlight || motionLevel === 'none') {
        cam.setImmediate(target, false);
        applyCameraDom(target, 'force', false);
        updateView(canvasId, viewRef.current);
      } else {
        cam.springTo(target);
      }
    },
    [applyCameraDom, canvasId, updateView],
  );

  const flyToNodes = useCallback((nodes: CanvasNodeType[], maxScale = 1.05) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const box = getNodesBoundingBox(nodes);
    if (!box) {
      moveCameraTo({ x: 0, y: 0, scale: 1 });
      return;
    }
    const pad = 80;
    const availW = Math.max(240, rect.width - pad * 2);
    const availH = Math.max(200, rect.height - pad * 2);
    const scale = Math.min(maxScale, Math.max(0.22, Math.min(availW / box.width, availH / box.height)));
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    moveCameraTo({
      x: rect.width / 2 - cx * scale,
      y: rect.height / 2 - cy * scale,
      scale,
    });
  }, [moveCameraTo]);

  const handleFitView = useCallback(() => {
    const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    if (!cur || cur.nodes.length === 0) {
      moveCameraTo({ x: 0, y: 0, scale: 1 });
      return;
    }
    flyToNodes(cur.nodes, 1.05);
  }, [canvasId, flyToNodes, moveCameraTo]);

  const handleFocusNode = useCallback(
    (node: CanvasNodeType) => {
      setSelectedIds([node.id]);
      flyToNodes([node], 1.0);
    },
    [flyToNodes],
  );

  const handleZoomIn = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cam = cameraRef.current;
    if (!rect || !cam) return;
    const immediate = !useAppPreferencesStore.getState().prefs.smoothCameraFlight || useAppPreferencesStore.getState().prefs.motionLevel === 'none';
    cam.zoomAround(1.24, rect.width / 2, rect.height / 2, immediate);
    if (immediate) applyCameraDom(cam.getView(), 'force', false);
  }, [applyCameraDom]);

  const handleZoomOut = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cam = cameraRef.current;
    if (!rect || !cam) return;
    const immediate = !useAppPreferencesStore.getState().prefs.smoothCameraFlight || useAppPreferencesStore.getState().prefs.motionLevel === 'none';
    cam.zoomAround(1 / 1.24, rect.width / 2, rect.height / 2, immediate);
    if (immediate) applyCameraDom(cam.getView(), 'force', false);
  }, [applyCameraDom]);

  const handleResetZoom = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cam = cameraRef.current;
    if (!rect || !cam) return;
    const v = cam.getTargetView();
    const cx = (rect.width / 2 - v.x) / v.scale;
    const cy = (rect.height / 2 - v.y) / v.scale;
    moveCameraTo({
      x: rect.width / 2 - cx,
      y: rect.height / 2 - cy,
      scale: 1,
    });
  }, [moveCameraTo]);

  // Subscribe to Native Canvas Agent bridge commands (spring fly-to, selection, layout glide)
  useEffect(() => {
    return subscribeCanvasBridge((cmd) => {
      if (cmd.canvasId !== canvasId) return;
      if (cmd.type === 'fit-view') {
        handleFitView();
      } else if (cmd.type === 'focus-nodes') {
        const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        if (!cur) return;
        const set = new Set(cmd.nodeIds);
        const targetNodes = cur.nodes.filter((n) => set.has(n.id));
        if (targetNodes.length > 0) {
          flyToNodes(targetNodes, 1.05);
        }
      } else if (cmd.type === 'select-nodes') {
        setSelectedIds(cmd.nodeIds);
      } else if (cmd.type === 'animate-layout') {
        triggerLayoutAnimation();
      }
    });
  }, [canvasId, flyToNodes, handleFitView, triggerLayoutAnimation]);

  const handleMinimapNavigate = useCallback((canvasX: number, canvasY: number, immediate = false) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cam = cameraRef.current;
    if (!rect || !cam) return;
    const v = cam.getView();
    const next: CanvasView = {
      x: rect.width / 2 - canvasX * v.scale,
      y: rect.height / 2 - canvasY * v.scale,
      scale: v.scale,
    };
    if (immediate) cam.setImmediate(next);
    else cam.springTo(next);
  }, []);

  // Native wheel listener: smooth cursor-anchored spring zoom + trackpad pinch/pan support
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Allow scrolling inside scrollable node contents (e.g., long AI markdown or textarea)
      const target = e.target as HTMLElement | null;
      if (target && !e.ctrlKey && !e.metaKey) {
        const scrollable = target.closest('textarea, .overflow-y-auto, .overflow-auto') as HTMLElement | null;
        if (scrollable && scrollable.scrollHeight > scrollable.clientHeight + 2) {
          const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
          const atBottom =
            scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
            e.deltaY > 0;
          if (!atTop && !atBottom) return;
        }
      }

      e.preventDefault();
      const cam = cameraRef.current;
      const rect = el.getBoundingClientRect();
      if (!cam) return;

      const anchorX = e.clientX - rect.left;
      const anchorY = e.clientY - rect.top;
      const prefs = useAppPreferencesStore.getState().prefs;
      const immediate = !prefs.smoothCameraFlight || prefs.motionLevel === 'none';

      // Trackpad pinch (ctrlKey) always zooms smoothly
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0085 * prefs.wheelZoomSpeed);
        cam.zoomAround(factor, anchorX, anchorY, immediate);
        if (immediate) applyCameraDom(cam.getView(), 'force', false);
        return;
      }

      // Pan mode on wheel (trackpad/Figma preference) OR Shift/horizontal pan
      if (
        prefs.wheelBehavior === 'pan' ||
        e.shiftKey ||
        (Math.abs(e.deltaX) > 2 && Math.abs(e.deltaX) >= Math.abs(e.deltaY) * 0.6)
      ) {
        const dx = e.shiftKey && e.deltaX === 0 ? -e.deltaY : -e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : -e.deltaY;
        cam.panBy(dx, dy, true);
        applyCameraDom(cam.getView(), 'force', false);
        return;
      }

      // Default: mouse wheel vertical zoom anchored on pointer
      const normalizedDelta = Math.max(-180, Math.min(180, e.deltaY));
      const factor = Math.exp(-normalizedDelta * 0.0018 * prefs.wheelZoomSpeed);
      cam.zoomAround(factor, anchorX, anchorY, immediate);
      if (immediate) applyCameraDom(cam.getView(), 'force', false);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyCameraDom]);

  // Node placement avoiding overlap
  const getStaggeredCenter = useCallback(
    (cardWidth: number, cardHeight: number) => {
      const base = getViewportCenter();
      const nodes = useCanvasStore.getState().canvases.find((c) => c.id === canvasId)?.nodes ?? [];
      const gap = 30;
      const overlaps = (cx: number, cy: number) => {
        const left = cx - cardWidth / 2;
        const top = cy - cardHeight / 2;
        const right = left + cardWidth;
        const bottom = top + cardHeight;
        return nodes.some((n) => {
          if (n.type === 'group') return false;
          const nh = getNodeVisualHeight(n);
          return !(
            right + gap <= n.x ||
            left >= n.x + n.width + gap ||
            bottom + gap <= n.y ||
            top >= n.y + nh + gap
          );
        });
      };

      const stepX = Math.max(cardWidth + gap, 320);
      const stepY = Math.max(cardHeight + gap, 260);
      const candidates: [number, number][] = [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
        [0, -1],
        [1, -1],
        [-1, -1],
        [2, 0],
        [-2, 0],
      ];
      for (const [col, row] of candidates) {
        const cx = base.x + col * stepX;
        const cy = base.y + row * stepY;
        if (!overlaps(cx, cy)) return { x: cx, y: cy };
      }
      const step = (nodes.length % 6) + 1;
      return { x: base.x + step * 44, y: base.y + step * 44 };
    },
    [canvasId, getViewportCenter],
  );

  const createImageNodeFromFile = useCallback(
    (file: File, canvasX: number, canvasY: number) => {
      if (!file.type.startsWith('image/')) {
        pushToast('仅支持添加图片文件', 'warning');
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        pushToast(`图片 ${file.name} 超过 16 MB 上限`, 'warning');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const width = 270;
        const height = 180;
        const id = genId('node');
        const now = Date.now();
        addNode(canvasId, {
          id,
          type: 'image',
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 26) || '图片',
          x: Math.round(canvasX - width / 2),
          y: Math.round(canvasY - height / 2),
          width,
          height,
          content: file.name || '图片',
          url: reader.result as string,
          createdAt: now,
          updatedAt: now,
        });
        setSelectedIds([id]);
      };
      reader.readAsDataURL(file);
    },
    [addNode, canvasId, pushToast],
  );

  const pickImageAndCreateAt = useCallback(
    (canvasX: number, canvasY: number) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      input.onchange = () => {
        const files = Array.from(input.files ?? []);
        files.forEach((file, idx) => createImageNodeFromFile(file, canvasX + idx * 36, canvasY + idx * 36));
      };
      input.click();
    },
    [createImageNodeFromFile],
  );

  const createNodeAt = useCallback(
    (type: NodeKind, x: number, y: number, initialContent?: string): string | null => {
      if (type === 'image') {
        pickImageAndCreateAt(x, y);
        return null;
      }
      if (type === 'link') {
        setLinkDialog({ canvasX: x, canvasY: y, url: '' });
        return null;
      }

      const dims: Record<Exclude<NodeKind, 'image' | 'link'>, { w: number; h: number }> = {
        text: { w: 280, h: 132 },
        sticky: { w: 240, h: 156 },
        ai: { w: 345, h: 235 },
        'ai-image': { w: 315, h: 270 },
        'ai-video': { w: 320, h: 285 },
        group: { w: 560, h: 380 },
      };
      const { w, h } = dims[type];
      const id = genId('node');
      const now = Date.now();
      const relay = getActiveRelay();

      const node: CanvasNodeType = {
        id,
        type,
        x: Math.round(x - w / 2),
        y: Math.round(y - h / 2),
        width: w,
        height: h,
        content:
          initialContent ??
          (type === 'text'
            ? '双击编辑 Markdown 笔记内容…'
            : type === 'sticky'
              ? '记录一个灵感碎片…'
              : ''),
        color:
          type === 'sticky'
            ? 'amber'
            : type === 'ai'
              ? 'violet'
              : type === 'ai-image'
                ? 'sky'
                : type === 'ai-video'
                  ? 'rose'
                  : type === 'group'
                    ? 'indigo'
                    : 'default',
        createdAt: now,
        updatedAt: now,
      };

      if (type === 'group') {
        node.title = '新建分组';
      } else if (type === 'ai') {
        node.title = 'AI 对话节点';
        node.aiModel = genSettings.chatModel || undefined;
        node.relayId = relay?.id;
        node.aiPrompt = initialContent ?? '';
        node.content = '';
      } else if (type === 'ai-image') {
        node.title = 'AI 生图节点';
        node.genParams = createDefaultImageParams(relay, genSettings);
        node.genStatus = 'idle';
        node.connections = [];
        node.relayId = relay?.id;
      } else if (type === 'ai-video') {
        node.title = 'AI 视频节点';
        const enabled = getEnabledModels(relay);
        const vidModel =
          genSettings.videoModel ||
          enabled.find((m) => m.supportsVideoGen)?.id ||
          enabled[0]?.id ||
          '';
        node.videoParams = {
          model: vidModel,
          mode: 'text2video',
          width: 1152,
          height: 768,
          num_frames: 121,
          frame_rate: 24,
        };
        node.videoStatus = 'idle';
        node.videoProgress = 0;
        node.connections = [];
        node.relayId = relay?.id;
      }

      addNode(canvasId, node);
      setSelectedIds([id]);
      return id;
    },
    [addNode, canvasId, genSettings, getActiveRelay, pickImageAndCreateAt],
  );

  const handleCreateFromDock = useCallback(
    (type: NodeKind) => {
      const sizeHint =
        type === 'group' ? [560, 380] : type.startsWith('ai') ? [330, 270] : [270, 150];
      const pos = getStaggeredCenter(sizeHint[0], sizeHint[1]);
      createNodeAt(type, pos.x, pos.y);
    },
    [createNodeAt, getStaggeredCenter],
  );

  const handleSpawnConnectedNode = useCallback(
    (sourceNodes: CanvasNodeType[], targetType: 'ai' | 'ai-image' | 'ai-video') => {
      const sources = sourceNodes.filter((n) => n.type !== 'group');
      if (sources.length === 0) return;
      const box = getNodesBoundingBox(sources);
      if (!box) return;
      const targetX = box.x + box.width + 230;
      const targetY = box.y + box.height / 2;
      const newId = createNodeAt(targetType, targetX, targetY);
      if (!newId) return;
      for (const src of sources) {
        addEdge(canvasId, src.id, newId, src.type === 'image' ? '参考图' : '上下文');
      }
      pushToast(`已创建相连的 ${targetType === 'ai' ? 'AI 问答' : targetType === 'ai-image' ? 'AI 生图' : 'AI 视频'} 节点`, 'success', 2000);
    },
    [addEdge, canvasId, createNodeAt, pushToast],
  );

  const handleConfirmLink = () => {
    if (!linkDialog) return;
    const safeUrl = sanitizeHttpUrl(linkDialog.url);
    if (!safeUrl) {
      pushToast('请输入有效的 http:// 或 https:// 网址', 'warning');
      return;
    }
    const width = 270;
    const height = 108;
    const id = genId('node');
    const now = Date.now();
    addNode(canvasId, {
      id,
      type: 'link',
      title: '网页书签',
      x: Math.round(linkDialog.canvasX - width / 2),
      y: Math.round(linkDialog.canvasY - height / 2),
      width,
      height,
      content: safeUrl,
      url: safeUrl,
      color: 'emerald',
      createdAt: now,
      updatedAt: now,
    });
    setSelectedIds([id]);
    setLinkDialog(null);
  };

  const handleExportPng = useCallback(async () => {
    const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    if (!cur || cur.nodes.length === 0) {
      pushToast('当前画布为空，请先添加卡片', 'warning');
      return;
    }
    try {
      const saved = await exportCanvasToPng(cur, {
        isDark: themeResolved === 'dark',
        wireStyle: preferences.wireStyle,
      });
      if (saved) pushToast('已导出高清 PNG 图片', 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导出 PNG 失败', 'error');
    }
  }, [canvasId, preferences.wireStyle, pushToast, themeResolved]);

  const handleExportJson = useCallback(async () => {
    const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    if (!cur) return;
    try {
      const saved = await exportCanvasToJson(cur);
      if (saved) pushToast('已导出画布 JSON 文件', 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导出失败', 'error');
    }
  }, [canvasId, pushToast]);

  const handleImportJson = useCallback(async () => {
    try {
      const parsed = await importCanvasFromJson();
      if (!parsed) return;
      importCanvas(parsed);
      pushToast(`已导入画布「${parsed.title || '导入画布'}」`, 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导入画布失败', 'error');
    }
  }, [importCanvas, pushToast]);

  const handleTidyAll = useCallback(() => {
    const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    if (!cur) return;
    const ids = cur.nodes.filter((n) => n.type !== 'group' && !n.locked).map((n) => n.id);
    if (ids.length < 2) {
      pushToast('至少需要 2 张未锁定卡片才能排版', 'info', 1800);
      return;
    }
    triggerLayoutAnimation();
    alignNodes(canvasId, ids, 'tidy');
    pushToast('已完成自动网格排版', 'success', 1800);
  }, [alignNodes, canvasId, pushToast, triggerLayoutAnimation]);

  const handleAlignSelected = useCallback(
    (mode: CanvasAlignMode) => {
      triggerLayoutAnimation();
      const ok = alignNodes(canvasId, selectedIdsRef.current, mode);
      if (ok) pushToast('已对齐选中卡片', 'success', 1400);
    },
    [alignNodes, canvasId, pushToast, triggerLayoutAnimation],
  );

  // Global mousemove/mouseup ONLY while actively interacting
  useEffect(() => {
    if (!isInteracting) return;

    const handleMouseMove = (e: MouseEvent) => {
      const state = interactionRef.current;

      if (state.kind === 'pan') {
        const now = performance.now();
        const dt = Math.max(4, now - state.lastTs);
        const instVx = ((e.clientX - state.lastX) / dt) * 1000;
        const instVy = ((e.clientY - state.lastY) / dt) * 1000;
        state.vx = state.vx * 0.45 + instVx * 0.55;
        state.vy = state.vy * 0.45 + instVy * 0.55;
        state.lastX = e.clientX;
        state.lastY = e.clientY;
        state.lastTs = now;

        const v = viewRef.current;
        cameraRef.current?.setImmediate({
          x: state.viewX + (e.clientX - state.startX),
          y: state.viewY + (e.clientY - state.startY),
          scale: v.scale,
        });
        return;
      }

      if (state.kind === 'marquee') {
        const pt = clientToCanvas(e.clientX, e.clientY);
        const nextMarquee: MarqueeState = {
          startX: state.startX,
          startY: state.startY,
          curX: pt.x,
          curY: pt.y,
          additive: state.additive,
        };
        setMarquee(nextMarquee);

        const selRect = {
          x: Math.min(state.startX, pt.x),
          y: Math.min(state.startY, pt.y),
          width: Math.abs(pt.x - state.startX),
          height: Math.abs(pt.y - state.startY),
        };
        const curCanvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        if (curCanvas) {
          const hit = curCanvas.nodes
            .filter((n) => n.type !== 'group' && rectsIntersect(selRect, getNodeRect(n)))
            .map((n) => n.id);
          if (state.additive) {
            setSelectedIds(Array.from(new Set([...state.baseSelection, ...hit])));
          } else {
            setSelectedIds(hit);
          }
        }
        return;
      }

      if (state.kind === 'connect') {
        const pos = clientToCanvas(e.clientX, e.clientY);
        setConnectionDrag((d) => (d ? { ...d, endX: pos.x, endY: pos.y } : d));
        const target = (e.target as HTMLElement | null)?.closest('.canvas-node') as HTMLElement | null;
        setHoveredNodeId(target?.getAttribute('data-node-id') ?? null);
        return;
      }

      if (state.kind === 'drag-nodes') {
        const distPx = Math.hypot(e.clientX - state.startClientX, e.clientY - state.startClientY);
        if (!state.snapshotTaken && distPx > 2) {
          pushHistorySnapshot(canvasId);
          state.snapshotTaken = true;
          setDraggingIds(new Set(state.dragIds));
        }
        if (!state.snapshotTaken) return;

        const v = viewRef.current;
        let dx = (e.clientX - state.startClientX) / v.scale;
        let dy = (e.clientY - state.startClientY) / v.scale;

        const curCanvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        const snapEnabled = useCanvasStore.getState().preferences.snapEnabled && !e.altKey;

        if (curCanvas && snapEnabled) {
          const dragSet = new Set(state.dragIds);
          const anchor = curCanvas.nodes.find((n) => n.id === state.anchorNodeId);
          const initAnchor = state.initialPositions[state.anchorNodeId];
          if (anchor && initAnchor) {
            const movingRect = {
              x: initAnchor.x + dx,
              y: initAnchor.y + dy,
              width: anchor.width,
              height: getNodeVisualHeight(anchor),
            };
            const siblings = curCanvas.nodes.filter(
              (n) => !dragSet.has(n.id) && n.type !== 'group',
            );
            const snap = computeSnapAdjustment(movingRect, siblings, {
              snapToNodes: true,
              snapToGrid: true,
              threshold: Math.max(5, 8 / v.scale),
              gridStep: useAppPreferencesStore.getState().prefs.gridSnapStep,
            });
            dx += snap.dx;
            dy += snap.dy;
            setSnapGuides(snap.guides);
          }
        } else {
          setSnapGuides([]);
        }

        const nextPositions: Record<string, { x: number; y: number }> = {};
        for (const id of state.dragIds) {
          const init = state.initialPositions[id];
          if (init) {
            nextPositions[id] = {
              x: Math.round(init.x + dx),
              y: Math.round(init.y + dy),
            };
          }
        }
        moveNodes(canvasId, nextPositions, { immediate: false, recordHistory: false });
        return;
      }

      if (state.kind === 'resize-node') {
        if (!state.snapshotTaken) {
          pushHistorySnapshot(canvasId);
          state.snapshotTaken = true;
        }
        const v = viewRef.current;
        const curCanvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        const node = curCanvas?.nodes.find((n) => n.id === state.nodeId);
        const maxW = node?.type === 'group' ? 2400 : 860;
        const maxH = node?.type === 'group' ? 1800 : 960;
        const minW = node?.type === 'group' ? 260 : 210;
        const minH = node?.type === 'group' ? 160 : 96;
        const nextW = Math.max(minW, Math.min(maxW, Math.round(state.startW + (e.clientX - state.startClientX) / v.scale)));
        const nextH = Math.max(minH, Math.min(maxH, Math.round(state.startH + (e.clientY - state.startClientY) / v.scale)));
        updateNode(canvasId, state.nodeId, { width: nextW, height: nextH });
      }
    };

    const handleMouseUp = () => {
      const state = interactionRef.current;
      if (state.kind === 'pan') {
        const movedDist = Math.hypot(state.lastX - state.startX, state.lastY - state.startY);
        if (movedDist < 4) {
          setSelectedIds([]);
        }
        const { inertialPan, motionLevel } = useAppPreferencesStore.getState().prefs;
        const sinceLast = performance.now() - state.lastTs;
        if (movedDist >= 4 && inertialPan && motionLevel !== 'none' && sinceLast < 65) {
          cameraRef.current?.startCoast(state.vx, state.vy);
        } else {
          applyCameraDom(viewRef.current, 'force', false);
          updateView(canvasId, viewRef.current);
        }
      } else if (state.kind === 'drag-nodes') {
        setSnapGuides([]);
        setDraggingIds(new Set());
      } else if (state.kind === 'marquee') {
        setMarquee(null);
      } else if (state.kind === 'connect') {
        setConnectionDrag(null);
        setHoveredNodeId(null);
      }

      interactionRef.current = { kind: 'idle' };
      setIsPanning(false);
      setIsInteracting(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isInteracting, applyCameraDom, canvasId, clientToCanvas, moveNodes, pushHistorySnapshot, updateNode, updateView]);

  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent) => {
      setContextMenu(null);
      if ((e.target as HTMLElement).closest('.canvas-node') || (e.target as HTMLElement).closest('.canvas-ui')) {
        return;
      }

      // Only handle left mouse button on empty canvas (right-click opens context menu; middle-click unused)
      if (e.button !== 0) return;

      cameraRef.current?.stop();

      // Default Left-drag pans the canvas smoothly; hold Shift or switch to Select tool (V) for marquee box select
      const shouldPan = (toolMode === 'pan' || spacePressed) && !e.shiftKey;
      if (shouldPan) {
        e.preventDefault();
        const v = viewRef.current;
        interactionRef.current = {
          kind: 'pan',
          startX: e.clientX,
          startY: e.clientY,
          viewX: v.x,
          viewY: v.y,
          lastX: e.clientX,
          lastY: e.clientY,
          lastTs: performance.now(),
          vx: 0,
          vy: 0,
        };
        setIsPanning(true);
        setIsInteracting(true);
        return;
      }

      // Shift + Left-drag (or Select tool V) -> rubber-band marquee box selection
      e.preventDefault();
      const pt = clientToCanvas(e.clientX, e.clientY);
      const baseSelection = e.shiftKey ? [...selectedIdsRef.current] : [];
      if (!e.shiftKey) setSelectedIds([]);
      interactionRef.current = {
        kind: 'marquee',
        startX: pt.x,
        startY: pt.y,
        additive: e.shiftKey,
        baseSelection,
      };
      setMarquee({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y, additive: e.shiftKey });
      setIsInteracting(true);
    },
    [clientToCanvas, spacePressed, toolMode],
  );

  const handleCanvasContextMenu = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.canvas-ui')) return;
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pt = clientToCanvas(e.clientX, e.clientY);
    setContextMenu({
      kind: 'canvas',
      x: Math.min(e.clientX - rect.left, Math.max(8, rect.width - 220)),
      y: Math.min(e.clientY - rect.top, Math.max(8, rect.height - 380)),
      canvasX: pt.x,
      canvasY: pt.y,
    });
  }, [clientToCanvas]);

  const handleCanvasDoubleClick = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.canvas-node') || (e.target as HTMLElement).closest('.canvas-ui')) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pt = clientToCanvas(e.clientX, e.clientY);
    setContextMenu({
      kind: 'canvas',
      x: Math.min(e.clientX - rect.left, Math.max(8, rect.width - 220)),
      y: Math.min(e.clientY - rect.top, Math.max(8, rect.height - 380)),
      canvasX: pt.x,
      canvasY: pt.y,
    });
  }, [clientToCanvas]);

  const handleSelectNode = useCallback((nodeId: string, additive: boolean) => {
    setContextMenu(null);
    setSelectedIds((prev) => {
      if (additive) {
        return prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId];
      }
      return prev.includes(nodeId) ? prev : [nodeId];
    });
  }, []);

  const handleNodeDragStart = useCallback(
    (nodeId: string, clientX: number, clientY: number) => {
      const curCanvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
      if (!curCanvas) return;
      const anchor = curCanvas.nodes.find((n) => n.id === nodeId);
      if (!anchor || anchor.locked) return;

      const currentSel = selectedIdsRef.current;
      let dragIds = currentSel.includes(nodeId) ? [...currentSel] : [nodeId];

      // If dragging a group frame, carry all unlocked enclosed cards along!
      const extraMembers = new Set<string>(dragIds);
      for (const id of dragIds) {
        const n = curCanvas.nodes.find((item) => item.id === id);
        if (n?.type === 'group') {
          for (const memberId of getGroupMemberIds(n, curCanvas.nodes)) {
            const m = curCanvas.nodes.find((item) => item.id === memberId);
            if (m && !m.locked) extraMembers.add(memberId);
          }
        }
      }
      dragIds = Array.from(extraMembers).filter((id) => {
        const n = curCanvas.nodes.find((item) => item.id === id);
        return Boolean(n && !n.locked);
      });

      const initialPositions: Record<string, { x: number; y: number }> = {};
      for (const id of dragIds) {
        const n = curCanvas.nodes.find((item) => item.id === id);
        if (n) initialPositions[id] = { x: n.x, y: n.y };
      }

      interactionRef.current = {
        kind: 'drag-nodes',
        anchorNodeId: nodeId,
        startClientX: clientX,
        startClientY: clientY,
        initialPositions,
        dragIds,
        snapshotTaken: false,
      };
      setIsInteracting(true);
    },
    [canvasId],
  );

  const handleNodeResizeStart = useCallback(
    (nodeId: string, startClientX: number, startClientY: number, startW: number, startH: number) => {
      interactionRef.current = {
        kind: 'resize-node',
        nodeId,
        startClientX,
        startClientY,
        startW,
        startH,
        snapshotTaken: false,
      };
      setIsInteracting(true);
    },
    [],
  );

  const handleStartConnection = useCallback(
    (fromNodeId: string, direction: 'input' | 'output', e: React.MouseEvent) => {
      const start = clientToCanvas(e.clientX, e.clientY);
      const nextDrag: ConnectionDragState = {
        fromNodeId,
        direction,
        startX: start.x,
        startY: start.y,
        endX: start.x,
        endY: start.y,
      };
      connectionDragRef.current = nextDrag;
      setConnectionDrag(nextDrag);
      interactionRef.current = { kind: 'connect' };
      setIsInteracting(true);
    },
    [clientToCanvas],
  );

  const handleEndConnection = useCallback(
    (targetNodeId: string) => {
      const drag = connectionDragRef.current;
      if (!drag || drag.fromNodeId === targetNodeId) {
        setConnectionDrag(null);
        setHoveredNodeId(null);
        return;
      }

      const sourceId = drag.direction === 'output' ? drag.fromNodeId : targetNodeId;
      const destId = drag.direction === 'output' ? targetNodeId : drag.fromNodeId;
      const edgeId = addEdge(canvasId, sourceId, destId);
      if (edgeId) {
        pushToast('已建立节点连线', 'success', 1600);
      } else {
        pushToast('该连接已存在', 'info', 1400);
      }

      setConnectionDrag(null);
      setHoveredNodeId(null);
      interactionRef.current = { kind: 'idle' };
      setIsInteracting(false);
    },
    [addEdge, canvasId, pushToast],
  );

  const handleNodeContextMenu = useCallback((nodeId: string, e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
    const node = cur?.nodes.find((n) => n.id === nodeId);
    if (!rect || !node) return;
    if (!selectedIdsRef.current.includes(nodeId)) {
      setSelectedIds([nodeId]);
    }
    setContextMenu({
      kind: 'node',
      x: Math.min(e.clientX - rect.left, Math.max(8, rect.width - 220)),
      y: Math.min(e.clientY - rect.top, Math.max(8, rect.height - 400)),
      node,
    });
  }, [canvasId]);

  // Dismiss context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.canvas-context-menu')) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [contextMenu]);

  // Comprehensive keyboard shortcuts + Spacebar temporary pan + Clipboard paste
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      // Ctrl+K / Ctrl+F always opens Command Palette
      if (mod && (e.key.toLowerCase() === 'k' || (e.key.toLowerCase() === 'f' && !isEditable(e.target)))) {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
        return;
      }

      if (e.key === 'Escape') {
        setContextMenu(null);
        setLinkDialog(null);
        setConnectionDrag(null);
        setPaletteOpen(false);
        setSelectedIds([]);
        return;
      }

      if (isEditable(e.target)) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      // Undo / Redo
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (redo(canvasId)) pushToast('已重做', 'info', 1200);
        } else {
          if (undo(canvasId)) pushToast('已撤销', 'info', 1200);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (redo(canvasId)) pushToast('已重做', 'info', 1200);
        return;
      }

      // Select all
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        if (cur) setSelectedIds(cur.nodes.filter((n) => n.type !== 'group').map((n) => n.id));
        return;
      }

      // Duplicate selected
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedIdsRef.current.length > 0) {
          const copies = duplicateNodes(canvasId, selectedIdsRef.current);
          if (copies.length > 0) setSelectedIds(copies);
        }
        return;
      }

      // Wrap selected into group (Ctrl+G)
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (selectedIdsRef.current.length > 0) {
          const gid = wrapNodesInGroup(canvasId, selectedIdsRef.current);
          if (gid) {
            setSelectedIds([gid]);
            pushToast('已将选中卡片归入新分组', 'success', 1600);
          }
        }
        return;
      }

      // View zoom controls
      if (mod && e.key === '0') {
        e.preventDefault();
        handleFitView();
        return;
      }
      if (mod && e.key === '1') {
        e.preventDefault();
        handleResetZoom();
        return;
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        handleZoomIn();
        return;
      }
      if (mod && e.key === '-') {
        e.preventDefault();
        handleZoomOut();
        return;
      }

      // Delete selected
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        removeNodes(canvasId, selectedIdsRef.current);
        setSelectedIds([]);
        return;
      }

      if (mod || e.altKey) return;

      // Single-key tool & quick creation shortcuts
      const k = e.key.toLowerCase();
      if (k === 'v') setToolMode('select');
      else if (k === 'h') setToolMode('pan');
      else if (k === 'n') handleCreateFromDock('text');
      else if (k === 's') handleCreateFromDock('sticky');
      else if (k === 'i') handleCreateFromDock('image');
      else if (k === 'l') handleCreateFromDock('link');
      else if (k === 'a') handleCreateFromDock('ai');
      else if (k === 'g') handleCreateFromDock('ai-image');
      else if (k === 'm') handleCreateFromDock('ai-video');
      else if (k === 'f') handleCreateFromDock('group');
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const center = getViewportCenter();

      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            createImageNodeFromFile(file, center.x, center.y);
            return;
          }
        }
      }

      const pastedText = e.clipboardData?.getData('text/plain')?.trim();
      if (pastedText) {
        e.preventDefault();
        const safeUrl = /^https?:\/\//i.test(pastedText) ? sanitizeHttpUrl(pastedText) : null;
        if (safeUrl) {
          const id = genId('node');
          const now = Date.now();
          addNode(canvasId, {
            id,
            type: 'link',
            title: '网页书签',
            x: Math.round(center.x - 135),
            y: Math.round(center.y - 54),
            width: 270,
            height: 108,
            content: safeUrl,
            url: safeUrl,
            color: 'emerald',
            createdAt: now,
            updatedAt: now,
          });
          setSelectedIds([id]);
        } else {
          createNodeAt('text', center.x, center.y, pastedText);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('paste', handlePaste);
    };
  }, [
    addNode,
    canvasId,
    createImageNodeFromFile,
    createNodeAt,
    duplicateNodes,
    getViewportCenter,
    handleCreateFromDock,
    handleFitView,
    handleResetZoom,
    handleZoomIn,
    handleZoomOut,
    paletteOpen,
    pushToast,
    redo,
    removeNodes,
    setPaletteOpen,
    setToolMode,
    undo,
    wrapNodesInGroup,
  ]);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    // Support dropping .canvas.json files directly onto the canvas!
    const jsonFile = files.find((f) => f.name.endsWith('.json'));
    if (jsonFile) {
      try {
        const text = await jsonFile.text();
        const parsed = JSON.parse(text) as Record<string, unknown>;
        const inner = (parsed.canvas && typeof parsed.canvas === 'object' ? parsed.canvas : parsed) as Partial<CanvasNodeType[]>;
        if (inner && Array.isArray((inner as { nodes?: unknown }).nodes)) {
          importCanvas(inner as Partial<import('../../types').Canvas>);
          pushToast(`已导入画布文件「${jsonFile.name}」`, 'success');
          return;
        }
      } catch {
        pushToast('JSON 文件格式无效', 'warning');
      }
    }

    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length === 0) return;
    const pos = clientToCanvas(e.clientX, e.clientY);
    images.forEach((file, idx) => {
      createImageNodeFromFile(file, pos.x + idx * 42, pos.y + idx * 42);
    });
  };

  // Compute all directed edges & paths
  const renderedEdges = useMemo(() => {
    if (!canvas) return [];
    const edges = resolveCanvasEdges(canvas.nodes, canvas.edges);
    const nodeMap = new Map(canvas.nodes.map((n) => [n.id, n]));
    return edges
      .map((edge) => {
        const src = nodeMap.get(edge.from);
        const dst = nodeMap.get(edge.to);
        if (!src || !dst) return null;
        const x1 = src.x + src.width;
        const y1 = src.y + (src.collapsed ? 22 : PORT_OFFSET_Y);
        const x2 = dst.x;
        const y2 = dst.y + (dst.collapsed ? 22 : PORT_OFFSET_Y);
        const { d, midX, midY } = buildWirePath(x1, y1, x2, y2, preferences.wireStyle, 1);
        const isFlowing = Boolean(
          dst.isStreaming ||
            dst.genStatus === 'generating' ||
            dst.videoStatus === 'queued' ||
            dst.videoStatus === 'in_progress',
        );
        return {
          ...edge,
          d,
          midX,
          midY,
          isFlowing,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [canvas, preferences.wireStyle]);

  const tempWire = useMemo(() => {
    if (!connectionDrag || !canvas) return null;
    const fromNode = canvas.nodes.find((n) => n.id === connectionDrag.fromNodeId);
    const x1 = fromNode
      ? connectionDrag.direction === 'output'
        ? fromNode.x + fromNode.width
        : fromNode.x
      : connectionDrag.startX;
    const y1 = fromNode ? fromNode.y + (fromNode.collapsed ? 22 : PORT_OFFSET_Y) : connectionDrag.startY;
    const sign = connectionDrag.direction === 'output' ? 1 : -1;
    return buildWirePath(x1, y1, connectionDrag.endX, connectionDrag.endY, preferences.wireStyle, sign);
  }, [canvas, connectionDrag, preferences.wireStyle]);

  const selectedNodes = useMemo(
    () => (canvas ? canvas.nodes.filter((n) => selectedSet.has(n.id)) : []),
    [canvas, selectedSet],
  );

  if (!canvas) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-tertiary text-sm">画布不存在或已被删除</p>
      </div>
    );
  }

  const canUndoCanvas = (history[canvasId]?.past.length ?? 0) > 0;
  const canRedoCanvas = (history[canvasId]?.future.length ?? 0) > 0;
  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : toolMode === 'pan' || spacePressed
      ? 'cursor-grab'
      : 'cursor-default';

  const gridStyleBackground =
    preferences.gridMode === 'dots'
      ? {
          backgroundImage: 'radial-gradient(circle, var(--canvas-dot) 1.3px, transparent 1.3px)',
          opacity: 0.9,
        }
      : preferences.gridMode === 'lines'
        ? {
            backgroundImage: `
              linear-gradient(var(--border) 1px, transparent 1px),
              linear-gradient(90deg, var(--border) 1px, transparent 1px)
            `,
            opacity: 0.65,
          }
        : { backgroundImage: 'none', opacity: 0 };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      <div
        ref={containerRef}
        className={`flex-1 relative overflow-hidden select-none ${cursorClass}`}
        onMouseDown={handleCanvasMouseDown}
        onDoubleClick={handleCanvasDoubleClick}
        onContextMenu={handleCanvasContextMenu}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => void handleDrop(e)}
        style={{ background: 'var(--bg)' }}
      >
      {/* Dynamic LOD infinite grid */}
      <div
        ref={gridLayerRef}
        className="absolute inset-0 pointer-events-none"
        style={gridStyleBackground}
      />

      {/* Empty canvas guide */}
      {canvas.nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 px-6">
          <div className="text-center surface-strong rounded-[20px] px-7 py-5 max-w-md animate-scale-in">
            <p className="text-sm font-semibold text-primary">空白无限画布已就绪</p>
            <p className="text-xs text-tertiary mt-2 leading-relaxed">
              双击或右键空白处添加卡片，使用底部 Dock 快捷创建 AI 对话 / 生图 / 视频节点；也可直接拖入图片或按 Ctrl+K 呼出命令面板。
            </p>
          </div>
        </div>
      )}

      {/* Drag & drop overlay */}
      {isDragOver && (
        <div className="absolute inset-4 z-30 pointer-events-none rounded-[20px] border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)] flex items-center justify-center animate-fade-in">
          <span className="text-sm font-semibold text-[var(--accent)] surface-elevated px-5 py-2.5 rounded-[14px]">
            松手即可将图片或 .canvas.json 画布添加到工作区
          </span>
        </div>
      )}

      {/* Crisp 2D / GPU-composited infinite viewport layer */}
      <div
        ref={viewportLayerRef}
        className="absolute inset-0"
        style={{
          transform:
            initialView.scale === 1
              ? `translate(${Math.round(initialView.x)}px, ${Math.round(initialView.y)}px)`
              : `translate(${Math.round(initialView.x)}px, ${Math.round(initialView.y)}px) scale(${initialView.scale})`,
          transformOrigin: '0 0',
        }}
      >
        {/* SVG Layer: Edges + Temp Wire + Snap Alignment Guides + Marquee Box */}
        <svg
          className="absolute"
          style={{ overflow: 'visible', left: 0, top: 0, pointerEvents: 'none', zIndex: 1 }}
          width="1"
          height="1"
        >
          <defs>
            <marker
              id="arrow-ai"
              markerWidth="9"
              markerHeight="9"
              refX="7"
              refY="3"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L0,6 L7.5,3 z" fill="var(--accent)" />
            </marker>
            <marker
              id="arrow-danger"
              markerWidth="9"
              markerHeight="9"
              refX="7"
              refY="3"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L0,6 L7.5,3 z" fill="var(--error)" />
            </marker>
          </defs>

          {/* Directed Edges */}
          {renderedEdges.map((edge) => {
            const hovered = hoveredEdgeId === edge.id;
            return (
              <g key={edge.id}>
                <path
                  d={edge.d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredEdgeId(edge.id)}
                  onMouseLeave={() => setHoveredEdgeId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeEdge(canvasId, edge.id);
                    pushToast('已断开节点连线', 'info', 1500);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = containerRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    setContextMenu({
                      kind: 'edge',
                      x: Math.min(e.clientX - rect.left, Math.max(8, rect.width - 220)),
                      y: Math.min(e.clientY - rect.top, Math.max(8, rect.height - 200)),
                      edgeId: edge.id,
                      currentLabel: edge.label,
                    });
                  }}
                >
                  <title>点击断开连线 · 右键编辑标签</title>
                </path>

                {/* Base curve */}
                <path
                  d={edge.d}
                  fill="none"
                  stroke={hovered ? 'var(--error)' : 'var(--accent)'}
                  strokeWidth={hovered ? 2.6 : edge.isFlowing ? 2.4 : 1.85}
                  strokeOpacity={hovered ? 0.92 : edge.isFlowing ? 0.88 : 0.58}
                  markerEnd={hovered ? 'url(#arrow-danger)' : 'url(#arrow-ai)'}
                  style={{ pointerEvents: 'none', transition: 'stroke 0.15s ease, stroke-width 0.15s ease' }}
                />

                {/* Animated glowing pulse along active AI data-flow wires */}
                {edge.isFlowing && !hovered && (
                  <path
                    d={edge.d}
                    fill="none"
                    stroke="#c084fc"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeDasharray="10 18"
                    className="canvas-wire-flow"
                    style={{ pointerEvents: 'none' }}
                  />
                )}

                {/* Edge Label Pill */}
                {(edge.label || hovered) && (
                  <g
                    transform={`translate(${edge.midX}, ${edge.midY})`}
                    style={{ pointerEvents: 'none' }}
                  >
                    <rect
                      x={-34}
                      y={-11}
                      width={68}
                      height={22}
                      rx={11}
                      fill={hovered ? 'var(--error)' : 'var(--surface-elevated)'}
                      stroke={hovered ? 'var(--error)' : 'var(--border-accent)'}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fill={hovered ? '#fff' : 'var(--text-secondary)'}
                    >
                      {hovered ? '点击断开' : edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Temporary wire while connecting */}
          {tempWire && (
            <path
              d={tempWire.d}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2}
              strokeDasharray="6 4"
              strokeOpacity={0.88}
              className="canvas-wire-flow"
            />
          )}

          {/* Smart alignment snap guides */}
          {snapGuides.map((g, idx) =>
            g.axis === 'x' ? (
              <line
                key={`gx-${idx}`}
                x1={g.position}
                y1={g.start}
                x2={g.position}
                y2={g.end}
                stroke="#ec4899"
                strokeWidth={1.25 / Math.max(0.4, hudView.scale)}
                strokeDasharray="4 4"
                strokeOpacity={0.85}
              />
            ) : (
              <line
                key={`gy-${idx}`}
                x1={g.start}
                y1={g.position}
                x2={g.end}
                y2={g.position}
                stroke="#ec4899"
                strokeWidth={1.25 / Math.max(0.4, hudView.scale)}
                strokeDasharray="4 4"
                strokeOpacity={0.85}
              />
            ),
          )}

          {/* Marquee rubber-band selection rectangle */}
          {marquee && (
            <rect
              x={Math.min(marquee.startX, marquee.curX)}
              y={Math.min(marquee.startY, marquee.curY)}
              width={Math.abs(marquee.curX - marquee.startX)}
              height={Math.abs(marquee.curY - marquee.startY)}
              rx={6}
              fill="rgba(99, 102, 241, 0.12)"
              stroke="var(--accent)"
              strokeWidth={1.5 / Math.max(0.4, hudView.scale)}
              strokeDasharray="5 3"
            />
          )}
        </svg>

        {/* Nodes Layer */}
        {canvas.nodes.map((node) => (
          <div
            key={node.id}
            className="canvas-node"
            data-node-id={node.id}
            onMouseEnter={() => connectionDrag && setHoveredNodeId(node.id)}
            onMouseLeave={() => connectionDrag && setHoveredNodeId(null)}
          >
            <CanvasNode
              canvasId={canvasId}
              node={node}
              isSelected={selectedSet.has(node.id)}
              isConnecting={connectionDrag != null && connectionDrag.fromNodeId !== node.id}
              isConnectionTarget={
                connectionDrag != null &&
                hoveredNodeId === node.id &&
                connectionDrag.fromNodeId !== node.id
              }
              animatePosition={animateLayout}
              isBeingDragged={draggingIds.has(node.id)}
              onSelect={handleSelectNode}
              onSelectMultiple={setSelectedIds}
              onDragStart={handleNodeDragStart}
              onResizeStart={handleNodeResizeStart}
              onStartConnection={handleStartConnection}
              onEndConnection={handleEndConnection}
              onContextMenu={handleNodeContextMenu}
            />
          </div>
        ))}
      </div>

      {/* Compact interactive shortcut cheat-sheet trigger (bottom-left) */}
      <div
        className="canvas-ui absolute bottom-4 left-4 z-20 flex flex-col items-start gap-2"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {showShortcuts && (
          <div
            className="w-64 surface-elevated rounded-[14px] p-3 space-y-2 text-[11px] animate-scale-in"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-primary">画布快捷键速查</span>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="icon-btn w-5 h-5"
                aria-label="关闭快捷键面板"
              >
                ×
              </button>
            </div>
            <div className="space-y-1 text-secondary">
              {[
                ['左键拖拽', '直接拖动画布（默认）'],
                ['Shift + 拖框', '拉框批量多选卡片'],
                ['H / V', '切换拖动画布 / 框选模式'],
                ['鼠标滚轮', '指针居中弹簧缩放'],
                ['Ctrl + K', '全局搜索并飞跃定位'],
                ['Ctrl + ,', '打开应用总设置'],
                ['Ctrl + Z / Y', '撤销 / 重做'],
                ['Ctrl + G / D', '打包分组 / 克隆卡片'],
                ['Ctrl + 0 / 1', '适应全览 / 100% 缩放'],
                ['Ctrl + J', '展开/收起原生 Agent 面板'],
                ['Ctrl + B', '收起/展开左侧画布列表'],
                ['N S I L F', '笔记 便签 图片 链接 分组'],
                ['A G M', 'AI 对话 / 生图 / 视频'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <span className="text-tertiary">{desc}</span>
                  <kbd className="px-1.5 py-0.5 rounded border border-default bg-[var(--bg-subtle)] text-[10px] font-semibold text-primary shrink-0">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowShortcuts((v) => !v)}
          className={`h-9 px-3 rounded-[12px] surface-strong hover:surface-hover flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
            showShortcuts ? 'text-[var(--accent)] border-[var(--border-accent)]' : 'text-secondary hover:text-primary'
          }`}
          style={{ boxShadow: 'var(--shadow-md)' }}
          title="查看画布快捷键"
        >
          <span className="w-4 h-4 rounded-full bg-[var(--surface-muted)] flex items-center justify-center text-[10px] font-bold">
            ?
          </span>
          <span className="hidden sm:inline">快捷键</span>
        </button>
      </div>

      {/* Floating Contextual Selection Action Bar */}
      <SelectionActionBar
        selectedNodes={selectedNodes}
        onSetColor={(color: CanvasNodeColor) => setNodesColor(canvasId, selectedIds, color)}
        onAlign={handleAlignSelected}
        onWrapGroup={() => {
          const gid = wrapNodesInGroup(canvasId, selectedIds);
          if (gid) {
            setSelectedIds([gid]);
            pushToast('已打包为新分组容器', 'success', 1600);
          }
        }}
        onAskAIFromSelection={() => handleSpawnConnectedNode(selectedNodes, 'ai')}
        onBringToFront={() => bringToFront(canvasId, selectedIds)}
        onSendToBack={() => sendToBack(canvasId, selectedIds)}
        onToggleLock={() => toggleLockNodes(canvasId, selectedIds)}
        onToggleCollapse={() => toggleCollapseNodes(canvasId, selectedIds)}
        onDuplicate={() => {
          const copies = duplicateNodes(canvasId, selectedIds);
          if (copies.length > 0) setSelectedIds(copies);
        }}
        onDelete={() => {
          removeNodes(canvasId, selectedIds);
          setSelectedIds([]);
        }}
      />

      {/* Bottom Floating Creation & Tool Dock */}
      <CanvasDock
        toolMode={toolMode}
        canUndo={canUndoCanvas}
        canRedo={canRedoCanvas}
        agentPanelOpen={agentPanelOpen}
        gridMode={preferences.gridMode}
        snapEnabled={preferences.snapEnabled}
        wireStyle={preferences.wireStyle}
        showMinimap={preferences.showMinimap}
        onToolModeChange={setToolMode}
        onCreateNode={handleCreateFromDock}
        onUndo={() => {
          if (undo(canvasId)) pushToast('已撤销', 'info', 1200);
        }}
        onRedo={() => {
          if (redo(canvasId)) pushToast('已重做', 'info', 1200);
        }}
        onToggleAgentPanel={toggleAgentPanel}
        onGridModeChange={(mode) => setPreference('gridMode', mode)}
        onToggleSnap={() => setPreference('snapEnabled', !preferences.snapEnabled)}
        onWireStyleChange={(style) => setPreference('wireStyle', style)}
        onToggleMinimap={() => setPreference('showMinimap', !preferences.showMinimap)}
        onApplyTemplate={(templateId) => {
          createCanvasFromTemplate(templateId);
          pushToast('已从模板创建新画布', 'success');
        }}
        onExportPng={() => void handleExportPng()}
        onExportJson={() => void handleExportJson()}
        onImportJson={() => void handleImportJson()}
        onOpenPalette={() => setPaletteOpen(true)}
      />

      {/* Bottom-right Interactive Minimap & Zoom Controls */}
      <CanvasMinimap
        nodes={canvas.nodes}
        selectedIds={selectedSet}
        view={hudView}
        viewportSize={viewportSize}
        visible={preferences.showMinimap}
        onNavigateToCanvasPoint={handleMinimapNavigate}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetZoom={handleResetZoom}
        onFitView={handleFitView}
        onToggleVisible={() => setPreference('showMinimap', !preferences.showMinimap)}
      />

      {/* Right-click / Double-click Context Menu */}
      <CanvasContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(null)}
        onCreateNodeAt={(type, cx, cy) => {
          createNodeAt(type, cx, cy);
        }}
        onSelectAll={() => {
          setSelectedIds(canvas.nodes.filter((n) => n.type !== 'group').map((n) => n.id));
        }}
        onFitView={handleFitView}
        onTidyAll={handleTidyAll}
        onExportPng={() => void handleExportPng()}
        onFocusNode={handleFocusNode}
        onSpawnConnected={(srcNode, targetType) => handleSpawnConnectedNode([srcNode], targetType)}
        onSetNodeColor={(nodeId, color) => setNodesColor(canvasId, [nodeId], color)}
        onBringToFront={(nodeId) => bringToFront(canvasId, [nodeId])}
        onSendToBack={(nodeId) => sendToBack(canvasId, [nodeId])}
        onToggleLock={(nodeId) => toggleLockNodes(canvasId, [nodeId])}
        onToggleCollapse={(nodeId) => toggleCollapseNodes(canvasId, [nodeId])}
        onDuplicateNode={(nodeId) => {
          const copies = duplicateNodes(canvasId, [nodeId]);
          if (copies.length > 0) setSelectedIds(copies);
        }}
        onDeleteNode={(nodeId) => {
          removeNodes(canvasId, [nodeId]);
          setSelectedIds((prev) => prev.filter((id) => id !== nodeId));
        }}
        onRemoveEdge={(edgeId) => {
          removeEdge(canvasId, edgeId);
          pushToast('已断开节点连线', 'info', 1400);
        }}
        onSetEdgeLabel={(edgeId, label) => {
          updateEdgeLabel(canvasId, edgeId, label);
        }}
      />

      {/* Add Link Modal */}
      {linkDialog && (
        <div
          className="canvas-ui absolute inset-0 z-40 flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(6,8,18,0.35)', backdropFilter: 'blur(4px)' }}
          onClick={() => setLinkDialog(null)}
        >
          <div
            className="w-full max-w-sm surface-elevated rounded-[16px] p-4 space-y-3 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="添加网页链接"
          >
            <h3 className="text-sm font-semibold text-primary">添加网页书签链接</h3>
            <input
              type="url"
              autoFocus
              value={linkDialog.url}
              onChange={(e) => setLinkDialog({ ...linkDialog, url: e.target.value })}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') handleConfirmLink();
                if (e.key === 'Escape') setLinkDialog(null);
              }}
              placeholder="https://example.com"
              className="input px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkDialog(null)} className="btn btn-ghost">
                取消
              </button>
              <button type="button" onClick={handleConfirmLink} className="btn btn-primary">
                添加
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Spotlight Command Palette & Node Search (Ctrl+K) */}
      <CanvasCommandPalette
        open={paletteOpen}
        canvases={canvases}
        activeCanvas={canvas}
        onClose={() => setPaletteOpen(false)}
        onFocusNode={handleFocusNode}
        onSwitchCanvas={setActiveCanvas}
        onCreateNode={handleCreateFromDock}
        onFitView={handleFitView}
        onTidyAll={handleTidyAll}
        onApplyTemplate={(templateId) => {
          createCanvasFromTemplate(templateId);
          pushToast('已从模板创建新画布', 'success');
        }}
        onExportPng={() => void handleExportPng()}
        onExportJson={() => void handleExportJson()}
        onImportJson={() => void handleImportJson()}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => openSettings('general')}
        onOpenDataDir={() => {
          void getDesktopAPI()?.storage.openDir();
        }}
      />
      </div>

      {/* Native Canvas Agent Side Panel */}
      <CanvasAgentPanel canvasId={canvasId} selectedNodeIds={selectedIds} />
    </div>
  );
}
