import { useMemo, useRef } from 'react';
import type { CanvasNode, CanvasView } from '../../types';
import { getNodeVisualHeight } from '../../utils/canvasGeometry';
import { getNodeTypeMinimapColor } from './nodeTheme';

interface CanvasMinimapProps {
  nodes: CanvasNode[];
  selectedIds: Set<string>;
  view: CanvasView;
  viewportSize: { width: number; height: number };
  visible: boolean;
  onNavigateToCanvasPoint: (canvasX: number, canvasY: number, immediate?: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitView: () => void;
  onToggleVisible: () => void;
}

const MAP_W = 196;
const MAP_H = 128;
const PAD = 140;

export default function CanvasMinimap({
  nodes,
  selectedIds,
  view,
  viewportSize,
  visible,
  onNavigateToCanvasPoint,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitView,
  onToggleVisible,
}: CanvasMinimapProps) {
  const draggingRef = useRef(false);
  const mapRef = useRef<HTMLDivElement>(null);

  const bounds = useMemo(() => {
    const viewLeft = -view.x / view.scale;
    const viewTop = -view.y / view.scale;
    const viewRight = viewLeft + Math.max(200, viewportSize.width) / view.scale;
    const viewBottom = viewTop + Math.max(200, viewportSize.height) / view.scale;

    let minX = viewLeft;
    let minY = viewTop;
    let maxX = viewRight;
    let maxY = viewBottom;

    for (const n of nodes) {
      const h = getNodeVisualHeight(n);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + h);
    }

    minX -= PAD;
    minY -= PAD;
    maxX += PAD;
    maxY += PAD;

    const worldW = Math.max(400, maxX - minX);
    const worldH = Math.max(300, maxY - minY);
    const scale = Math.min(MAP_W / worldW, MAP_H / worldH);
    const offsetX = (MAP_W - worldW * scale) / 2;
    const offsetY = (MAP_H - worldH * scale) / 2;

    return { minX, minY, scale, offsetX, offsetY, viewLeft, viewTop, viewRight, viewBottom };
  }, [nodes, view.x, view.y, view.scale, viewportSize.width, viewportSize.height]);

  const mapPointToCanvas = (clientX: number, clientY: number) => {
    const rect = mapRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    return {
      x: (mx - bounds.offsetX) / bounds.scale + bounds.minX,
      y: (my - bounds.offsetY) / bounds.scale + bounds.minY,
    };
  };

  const handlePointerDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    draggingRef.current = true;
    const pt = mapPointToCanvas(e.clientX, e.clientY);
    if (pt) onNavigateToCanvasPoint(pt.x, pt.y, false);

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const movePt = mapPointToCanvas(ev.clientX, ev.clientY);
      if (movePt) onNavigateToCanvasPoint(movePt.x, movePt.y, true);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const vpX = (bounds.viewLeft - bounds.minX) * bounds.scale + bounds.offsetX;
  const vpY = (bounds.viewTop - bounds.minY) * bounds.scale + bounds.offsetY;
  const vpW = Math.max(16, (bounds.viewRight - bounds.viewLeft) * bounds.scale);
  const vpH = Math.max(12, (bounds.viewBottom - bounds.viewTop) * bounds.scale);

  return (
    <div
      className="canvas-ui absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Minimap card */}
      {visible && (
        <div
          ref={mapRef}
          onMouseDown={handlePointerDown}
          className="relative overflow-hidden rounded-[14px] surface-strong cursor-crosshair animate-scale-in"
          style={{
            width: MAP_W,
            height: MAP_H,
            boxShadow: 'var(--shadow-md)',
          }}
          title="点击或拖拽快速导航画布"
        >
          <svg width={MAP_W} height={MAP_H} className="block">
            {nodes.map((node) => {
              const nx = (node.x - bounds.minX) * bounds.scale + bounds.offsetX;
              const ny = (node.y - bounds.minY) * bounds.scale + bounds.offsetY;
              const nw = Math.max(4, node.width * bounds.scale);
              const nh = Math.max(3, getNodeVisualHeight(node) * bounds.scale);
              const isSelected = selectedIds.has(node.id);
              const fill = getNodeTypeMinimapColor(node.type, node.color);
              return (
                <rect
                  key={node.id}
                  x={nx}
                  y={ny}
                  width={nw}
                  height={nh}
                  rx={node.type === 'group' ? 3 : 1.5}
                  fill={fill}
                  fillOpacity={node.type === 'group' ? 0.25 : 0.82}
                  stroke={isSelected ? 'var(--accent)' : node.type === 'group' ? fill : 'none'}
                  strokeWidth={isSelected ? 1.5 : 0.75}
                />
              );
            })}

            {/* Viewport indicator */}
            <rect
              x={vpX}
              y={vpY}
              width={vpW}
              height={vpH}
              rx={4}
              fill="rgba(99, 102, 241, 0.12)"
              stroke="var(--accent)"
              strokeWidth={1.4}
            />
          </svg>
        </div>
      )}

      {/* Zoom & Fit HUD Pill */}
      <div
        className="surface-strong rounded-[12px] p-1 flex items-center gap-0.5"
        style={{ boxShadow: 'var(--shadow-md)' }}
      >
        <button
          type="button"
          onClick={onZoomOut}
          className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
          title="缩小 (Ctrl -)"
          aria-label="缩小"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M20 12H4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onResetZoom}
          className="px-2 h-7 rounded-[8px] text-[11px] font-semibold tabular-nums text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors min-w-[46px]"
          title="重置为 100% 缩放"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
          title="放大 (Ctrl +)"
          aria-label="放大"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>

        <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />

        <button
          type="button"
          onClick={onFitView}
          className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
          title="适应全部内容 (Ctrl+0)"
          aria-label="适应画布"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onToggleVisible}
          className={`w-7 h-7 rounded-[8px] flex items-center justify-center transition-colors ${
            visible
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
          }`}
          title={visible ? '隐藏小地图' : '显示小地图'}
          aria-label="切换小地图"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
