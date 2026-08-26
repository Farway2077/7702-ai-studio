import { useRef, useState, useCallback, useEffect } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import CanvasNode from './CanvasNode';
import CanvasToolbar from './CanvasToolbar';
import type { CanvasNode as CanvasNodeType, CanvasView, RelayConfig, GenerationSettings, CanvasAIGenParams } from '../../types';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';

const MIN_SCALE = 0.1;
const MAX_SCALE = 3;
const DEFAULT_VIEW: CanvasView = { x: 0, y: 0, scale: 1 };

interface InfiniteCanvasProps {
  canvasId: string;
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function createDefaultImageParams(
  relay: RelayConfig | undefined,
  settings: GenerationSettings,
): CanvasAIGenParams {
  const models = getImageModels(getEnabledModels(relay), relay?.providerType);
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
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export default function InfiniteCanvas({ canvasId }: InfiniteCanvasProps) {
  const { canvases, updateNode, updateView, addNode, addConnection } = useCanvasStore();
  const { getActiveRelay, genSettings } = useSettingsStore();
  const canvas = canvases.find((c) => c.id === canvasId);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [connectionDrag, setConnectionDrag] = useState<ConnectionDragState | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [quickMenu, setQuickMenu] = useState<{ x: number; y: number; canvasX: number; canvasY: number } | null>(null);
  const dragRef = useRef<{
    nodeId: string | null;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
    didMove: boolean;
  }>({
    nodeId: null,
    offsetX: 0,
    offsetY: 0,
    startX: 0,
    startY: 0,
    viewX: 0,
    viewY: 0,
    didMove: false,
  });

  const view = canvas?.view ?? DEFAULT_VIEW;
  const viewX = view.x;
  const viewY = view.y;
  const viewScale = view.scale;

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - viewX) / viewScale,
        y: (clientY - rect.top - viewY) / viewScale,
      };
    },
    [viewX, viewY, viewScale],
  );

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, viewScale * delta));
      const scaleRatio = newScale / viewScale;

      updateView(canvasId, {
        x: mouseX - (mouseX - viewX) * scaleRatio,
        y: mouseY - (mouseY - viewY) * scaleRatio,
        scale: newScale,
      });
    },
    [viewX, viewY, viewScale, canvasId, updateView],
  );

  // 用原生事件监听 wheel，确保能 preventDefault（React onWheel 在部分浏览器为 passive）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest('.canvas-node') || (e.target as HTMLElement).closest('.canvas-ui')) return;
      e.preventDefault();
      setIsPanning(true);
      dragRef.current = {
        nodeId: null,
        offsetX: 0,
        offsetY: 0,
        startX: e.clientX,
        startY: e.clientY,
        viewX,
        viewY,
        didMove: false,
      };
    },
    [viewX, viewY],
  );

  const handleNodeDragStart = useCallback(
    (nodeId: string, offsetX: number, offsetY: number) => {
      setIsPanning(false);
      dragRef.current = {
        nodeId,
        offsetX,
        offsetY,
        startX: 0,
        startY: 0,
        viewX: 0,
        viewY: 0,
        didMove: true,
      };
    },
    [],
  );

  const handleStartConnection = useCallback(
    (fromNodeId: string, e: React.MouseEvent) => {
      const start = clientToCanvas(e.clientX, e.clientY);
      setConnectionDrag({
        fromNodeId,
        startX: start.x,
        startY: start.y,
        endX: start.x,
        endY: start.y,
      });
    },
    [clientToCanvas],
  );

  const handleEndConnection = useCallback(
    (targetNodeId: string) => {
      if (!connectionDrag) return;
      if (connectionDrag.fromNodeId !== targetNodeId) {
        addConnection(canvasId, connectionDrag.fromNodeId, targetNodeId);
      }
      setConnectionDrag(null);
      setHoveredNodeId(null);
    },
    [connectionDrag, canvasId, addConnection],
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (connectionDrag) {
        const pos = clientToCanvas(e.clientX, e.clientY);
        setConnectionDrag((d) =>
          d ? { ...d, endX: pos.x, endY: pos.y } : d,
        );
        const target = (e.target as HTMLElement).closest('.canvas-node') as HTMLElement | null;
        const targetId = target?.getAttribute('data-node-id') ?? null;
        setHoveredNodeId(targetId);
        return;
      }

      const drag = dragRef.current;
      if (!drag.nodeId && !isPanning) return;

      if (drag.nodeId) {
        const pos = clientToCanvas(e.clientX, e.clientY);
        updateNode(canvasId, drag.nodeId, {
          x: pos.x - drag.offsetX,
          y: pos.y - drag.offsetY,
        });
        drag.didMove = true;
      } else if (isPanning) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.didMove = true;
        updateView(canvasId, {
          x: drag.viewX + dx,
          y: drag.viewY + dy,
        });
      }
    },
    [isPanning, canvasId, clientToCanvas, updateNode, updateView, connectionDrag],
  );

  const handleMouseUp = useCallback(() => {
    if (connectionDrag) {
      setConnectionDrag(null);
      setHoveredNodeId(null);
    }
    dragRef.current.nodeId = null;
    setIsPanning(false);
  }, [connectionDrag]);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // 双击空白打开卡片类型选择菜单
  const handleCanvasDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('.canvas-node') || (e.target as HTMLElement).closest('.canvas-ui')) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setQuickMenu({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        canvasX: (e.clientX - rect.left - viewX) / viewScale,
        canvasY: (e.clientY - rect.top - viewY) / viewScale,
      });
    },
    [viewX, viewY, viewScale],
  );

  const addNodeAtCenter = useCallback(
    (type: CanvasNodeType['type'], content = '', url?: string) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const centerX = rect ? (rect.width / 2 - viewX) / viewScale : 0;
      const centerY = rect ? (rect.height / 2 - viewY) / viewScale : 0;
      let width = 280;
      let height = 120;
      if (type === 'image') {
        width = 260;
        height = 80;
      } else if (type === 'ai-image') {
        width = 300;
        height = 220;
      }
      const node: CanvasNodeType = {
        id: genId(),
        type,
        x: centerX - width / 2,
        y: centerY - height / 2,
        width,
        height,
        content,
        url,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      if (type === 'ai-image') {
        const relay = getActiveRelay();
        node.genParams = createDefaultImageParams(relay, genSettings);
        node.genStatus = 'idle';
        node.connections = [];
        node.relayId = relay?.id;
      }
      addNode(canvasId, node);
    },
    [canvasId, viewX, viewY, viewScale, addNode, getActiveRelay, genSettings],
  );

  const createNodeAt = useCallback(
    (type: CanvasNodeType['type'], x: number, y: number) => {
      let width = 280;
      let height = 120;
      let content = '';
      let url: string | undefined;
      if (type === 'text') {
        width = 240;
        height = 100;
        content = '双击编辑文本';
      } else if (type === 'image') {
        width = 260;
        height = 80;
      } else if (type === 'ai-image') {
        width = 300;
        height = 220;
      } else if (type === 'link') {
        const linkUrl = window.prompt('请输入链接地址');
        if (!linkUrl) return;
        content = linkUrl;
        url = linkUrl;
      }
      const node: CanvasNodeType = {
        id: genId(),
        type,
        x: x - width / 2,
        y: y - height / 2,
        width,
        height,
        content,
        url,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      if (type === 'ai-image') {
        const relay = getActiveRelay();
        node.genParams = createDefaultImageParams(relay, genSettings);
        node.genStatus = 'idle';
        node.connections = [];
        node.relayId = relay?.id;
      } else if (type === 'image') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            updateNode(canvasId, node.id, { content: file.name, url: reader.result as string });
          };
          reader.readAsDataURL(file);
        };
        input.click();
      }
      addNode(canvasId, node);
    },
    [canvasId, addNode, updateNode, getActiveRelay, genSettings],
  );

  const handleQuickMenuPick = useCallback(
    (type: CanvasNodeType['type']) => {
      if (!quickMenu) return;
      createNodeAt(type, quickMenu.canvasX, quickMenu.canvasY);
      setQuickMenu(null);
    },
    [quickMenu, createNodeAt],
  );

  // 点击空白关闭快捷菜单
  useEffect(() => {
    if (!quickMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.quick-menu')) {
        setQuickMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [quickMenu]);

  const handleAddText = () => addNodeAtCenter('text', '新便签');
  const handleAddLink = () => {
    const url = window.prompt('请输入链接地址');
    if (!url) return;
    addNodeAtCenter('link', url, url);
  };
  const handleAddImage = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        addNodeAtCenter('image', file.name, reader.result as string);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };
  const handleAddAIGen = () => addNodeAtCenter('ai-image', '');

  const handleFitView = useCallback(() => {
    updateView(canvasId, { x: 0, y: 0, scale: 1 });
  }, [canvasId, updateView]);

  const handleZoomIn = useCallback(() => {
    updateView(canvasId, { scale: Math.min(MAX_SCALE, viewScale * 1.2) });
  }, [canvasId, updateView, viewScale]);

  const handleZoomOut = useCallback(() => {
    updateView(canvasId, { scale: Math.max(MIN_SCALE, viewScale / 1.2) });
  }, [canvasId, updateView, viewScale]);

  // 计算连接线：参考图卡片（to）右边 → AI 生图卡片（from）左边
  const connectionPaths: { id: string; d: string; fromId: string; toId: string }[] = [];
  if (canvas) {
    const nodeMap = new Map(canvas.nodes.map((n) => [n.id, n]));
    for (const node of canvas.nodes) {
      if (!node.connections || node.connections.length === 0) continue;
      const from = nodeMap.get(node.id);
      if (!from) continue;
      for (const toId of node.connections) {
        const to = nodeMap.get(toId);
        if (!to) continue;
        // 参考图右边 → AI 卡片左边
        const x1 = to.x + to.width;
        const y1 = to.y + to.height / 2;
        const x2 = from.x;
        const y2 = from.y + from.height / 2;
        const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
        const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        connectionPaths.push({ id: `${from.id}->${toId}`, d, fromId: from.id, toId });
      }
    }
  }

  // 拖拽中的临时连接线：从 AI 卡片左侧端口出发
  const tempPath = connectionDrag
    ? (() => {
        const fromNode = canvas?.nodes.find((n) => n.id === connectionDrag.fromNodeId);
        const x1 = fromNode ? fromNode.x : connectionDrag.startX;
        const y1 = fromNode ? fromNode.y + fromNode.height / 2 : connectionDrag.startY;
        const x2 = connectionDrag.endX;
        const y2 = connectionDrag.endY;
        const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
        return `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
      })()
    : null;

  if (!canvas) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-tertiary text-sm">画布不存在或已被删除</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
      onMouseDown={handleMouseDown}
      onDoubleClick={handleCanvasDoubleClick}
      style={{ background: 'var(--bg)' }}
    >
      {/* Infinite grid background */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(var(--border) 1px, transparent 1px),
            linear-gradient(90deg, var(--border) 1px, transparent 1px)
          `,
          backgroundSize: `${40 * viewScale}px ${40 * viewScale}px`,
          backgroundPosition: `${viewX}px ${viewY}px`,
          opacity: 0.5,
        }}
      />

      {/* Nodes layer with connections */}
      <div
        className="absolute inset-0"
        style={{
          transform: `translate(${viewX}px, ${viewY}px) scale(${viewScale})`,
          transformOrigin: '0 0',
        }}
      >
        {/* Connection lines SVG */}
        <svg
          className="absolute pointer-events-none"
          style={{ overflow: 'visible', left: 0, top: 0 }}
          width="1"
          height="1"
        >
          <defs>
            <marker
              id="arrow-ai"
              markerWidth="10"
              markerHeight="10"
              refX="8"
              refY="3"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L0,6 L8,3 z" fill="var(--accent)" />
            </marker>
          </defs>
          {connectionPaths.map((c) => (
            <path
              key={c.id}
              d={c.d}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.5}
              strokeOpacity={0.5}
              markerEnd="url(#arrow-ai)"
            />
          ))}
          {tempPath && (
            <path
              d={tempPath}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.5}
              strokeDasharray="5 3"
              strokeOpacity={0.7}
            />
          )}
        </svg>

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
              scale={viewScale}
              onDragStart={handleNodeDragStart}
              onStartConnection={handleStartConnection}
              onEndConnection={handleEndConnection}
              isConnectionTarget={connectionDrag != null && hoveredNodeId === node.id && connectionDrag.fromNodeId !== node.id}
            />
          </div>
        ))}
      </div>

      {/* 双击快捷菜单 */}
      {quickMenu && (
        <div
          className="quick-menu canvas-ui absolute z-30 surface-elevated rounded-[var(--radius-md)] p-1.5 flex flex-col gap-1 animate-scale-in"
          style={{ left: quickMenu.x, top: quickMenu.y, minWidth: 160 }}
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary">添加卡片</div>
          <button
            onClick={() => handleQuickMenuPick('text')}
            className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] surface-hover text-xs text-primary transition-colors text-left"
          >
            <svg className="w-4 h-4 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
            文本
          </button>
          <button
            onClick={() => handleQuickMenuPick('image')}
            className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] surface-hover text-xs text-primary transition-colors text-left"
          >
            <svg className="w-4 h-4 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            图片
          </button>
          <button
            onClick={() => handleQuickMenuPick('link')}
            className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] surface-hover text-xs text-primary transition-colors text-left"
          >
            <svg className="w-4 h-4 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            链接
          </button>
          <button
            onClick={() => handleQuickMenuPick('ai-image')}
            className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] surface-hover text-xs text-primary transition-colors text-left"
          >
            <svg className="w-4 h-4" fill="none" stroke="var(--accent)" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
            </svg>
            AI 生图
          </button>
        </div>
      )}

      <CanvasToolbar
        scale={view.scale}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitView={handleFitView}
        onAddText={handleAddText}
        onAddImage={handleAddImage}
        onAddLink={handleAddLink}
        onAddAIGen={handleAddAIGen}
      />
    </div>
  );
}
