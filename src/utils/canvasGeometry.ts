import type {
  CanvasAlignMode,
  CanvasEdge,
  CanvasNode,
  CanvasWireStyle,
} from '../types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuide[];
}

export const PORT_OFFSET_Y = 52;
export const GRID_SNAP_STEP = 20;

export function getNodeVisualHeight(node: CanvasNode): number {
  if (node.collapsed) return 44;
  if (node.type === 'ai-image') return Math.max(node.height, 260);
  if (node.type === 'ai-video') return Math.max(node.height, 280);
  if (node.type === 'ai') return Math.max(node.height, 180);
  return Math.max(node.height, 88);
}

export function getNodeRect(node: CanvasNode): Rect {
  return {
    x: node.x,
    y: node.y,
    width: node.width,
    height: getNodeVisualHeight(node),
  };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

export function isNodeCenterInsideRect(node: CanvasNode, container: Rect): boolean {
  const h = getNodeVisualHeight(node);
  const cx = node.x + node.width / 2;
  const cy = node.y + h / 2;
  return (
    cx >= container.x &&
    cx <= container.x + container.width &&
    cy >= container.y &&
    cy <= container.y + container.height
  );
}

export function getNodesBoundingBox(nodes: CanvasNode[]): Rect | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const h = getNodeVisualHeight(node);
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.width);
    maxY = Math.max(maxY, node.y + h);
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/** Find non-group nodes whose centers sit inside a group node. */
export function getGroupMemberIds(group: CanvasNode, allNodes: CanvasNode[]): string[] {
  if (group.type !== 'group') return [];
  const box = getNodeRect(group);
  return allNodes
    .filter((n) => n.id !== group.id && n.type !== 'group' && isNodeCenterInsideRect(n, box))
    .map((n) => n.id);
}

/**
 * Compute smart edge/center snapping against stationary sibling nodes,
 * falling back to soft grid snapping when no alignment guide triggers.
 */
export function computeSnapAdjustment(
  movingBox: Rect,
  otherNodes: CanvasNode[],
  options: { snapToNodes: boolean; snapToGrid: boolean; threshold?: number; gridStep?: number },
): SnapResult {
  const threshold = options.threshold ?? 7;
  const gridStep = options.gridStep ?? GRID_SNAP_STEP;
  let bestDx: number | null = null;
  let bestDistX = threshold + 1;
  let guideX: SnapGuide | null = null;

  let bestDy: number | null = null;
  let bestDistY = threshold + 1;
  let guideY: SnapGuide | null = null;

  if (options.snapToNodes && otherNodes.length > 0) {
    const mLeft = movingBox.x;
    const mCenterX = movingBox.x + movingBox.width / 2;
    const mRight = movingBox.x + movingBox.width;
    const mTop = movingBox.y;
    const mCenterY = movingBox.y + movingBox.height / 2;
    const mBottom = movingBox.y + movingBox.height;

    const movingXPoints = [mLeft, mCenterX, mRight];
    const movingYPoints = [mTop, mCenterY, mBottom];

    for (const node of otherNodes) {
      const r = getNodeRect(node);
      const targetXPoints = [r.x, r.x + r.width / 2, r.x + r.width];
      const targetYPoints = [r.y, r.y + r.height / 2, r.y + r.height];

      for (const mx of movingXPoints) {
        for (const tx of targetXPoints) {
          const diff = tx - mx;
          const dist = Math.abs(diff);
          if (dist <= threshold && dist < bestDistX) {
            bestDistX = dist;
            bestDx = diff;
            guideX = {
              axis: 'x',
              position: tx,
              start: Math.min(mTop, r.y) - 24,
              end: Math.max(mBottom, r.y + r.height) + 24,
            };
          }
        }
      }

      for (const my of movingYPoints) {
        for (const ty of targetYPoints) {
          const diff = ty - my;
          const dist = Math.abs(diff);
          if (dist <= threshold && dist < bestDistY) {
            bestDistY = dist;
            bestDy = diff;
            guideY = {
              axis: 'y',
              position: ty,
              start: Math.min(mLeft, r.x) - 24,
              end: Math.max(mRight, r.x + r.width) + 24,
            };
          }
        }
      }
    }
  }

  let dx = bestDx ?? 0;
  let dy = bestDy ?? 0;

  if (bestDx === null && options.snapToGrid) {
    const snappedX = Math.round(movingBox.x / gridStep) * gridStep;
    dx = snappedX - movingBox.x;
  }
  if (bestDy === null && options.snapToGrid) {
    const snappedY = Math.round(movingBox.y / gridStep) * gridStep;
    dy = snappedY - movingBox.y;
  }

  const guides: SnapGuide[] = [];
  if (guideX) guides.push(guideX);
  if (guideY) guides.push(guideY);

  return { dx, dy, guides };
}

/** Compute new (x, y) coordinates for aligning, distributing, or tidying a set of nodes. */
export function computeAlignedPositions(
  nodes: CanvasNode[],
  mode: CanvasAlignMode,
): Record<string, Point> {
  const unlocked = nodes.filter((n) => !n.locked);
  if (unlocked.length < 2) return {};

  const result: Record<string, Point> = {};
  const rects = unlocked.map((n) => ({ node: n, rect: getNodeRect(n) }));

  if (mode === 'left') {
    const minX = Math.min(...rects.map((r) => r.rect.x));
    for (const { node } of rects) result[node.id] = { x: minX, y: node.y };
    return result;
  }
  if (mode === 'right') {
    const maxRight = Math.max(...rects.map((r) => r.rect.x + r.rect.width));
    for (const { node, rect } of rects) {
      result[node.id] = { x: maxRight - rect.width, y: node.y };
    }
    return result;
  }
  if (mode === 'center-x') {
    const minX = Math.min(...rects.map((r) => r.rect.x));
    const maxRight = Math.max(...rects.map((r) => r.rect.x + r.rect.width));
    const center = (minX + maxRight) / 2;
    for (const { node, rect } of rects) {
      result[node.id] = { x: Math.round(center - rect.width / 2), y: node.y };
    }
    return result;
  }
  if (mode === 'top') {
    const minY = Math.min(...rects.map((r) => r.rect.y));
    for (const { node } of rects) result[node.id] = { x: node.x, y: minY };
    return result;
  }
  if (mode === 'bottom') {
    const maxBottom = Math.max(...rects.map((r) => r.rect.y + r.rect.height));
    for (const { node, rect } of rects) {
      result[node.id] = { x: node.x, y: maxBottom - rect.height };
    }
    return result;
  }
  if (mode === 'center-y') {
    const minY = Math.min(...rects.map((r) => r.rect.y));
    const maxBottom = Math.max(...rects.map((r) => r.rect.y + r.rect.height));
    const center = (minY + maxBottom) / 2;
    for (const { node, rect } of rects) {
      result[node.id] = { x: node.x, y: Math.round(center - rect.height / 2) };
    }
    return result;
  }
  if (mode === 'distribute-h') {
    if (rects.length < 3) return {};
    const sorted = [...rects].sort((a, b) => a.rect.x - b.rect.x);
    const first = sorted[0].rect.x;
    const lastRight = sorted[sorted.length - 1].rect.x + sorted[sorted.length - 1].rect.width;
    const totalW = sorted.reduce((acc, item) => acc + item.rect.width, 0);
    const gap = Math.max(20, (lastRight - first - totalW) / (sorted.length - 1));
    let cursor = first;
    for (const { node, rect } of sorted) {
      result[node.id] = { x: Math.round(cursor), y: node.y };
      cursor += rect.width + gap;
    }
    return result;
  }
  if (mode === 'distribute-v') {
    if (rects.length < 3) return {};
    const sorted = [...rects].sort((a, b) => a.rect.y - b.rect.y);
    const first = sorted[0].rect.y;
    const lastBottom = sorted[sorted.length - 1].rect.y + sorted[sorted.length - 1].rect.height;
    const totalH = sorted.reduce((acc, item) => acc + item.rect.height, 0);
    const gap = Math.max(20, (lastBottom - first - totalH) / (sorted.length - 1));
    let cursor = first;
    for (const { node, rect } of sorted) {
      result[node.id] = { x: node.x, y: Math.round(cursor) };
      cursor += rect.height + gap;
    }
    return result;
  }

  // 'tidy': clean responsive grid anchored at top-left of selection bounding box
  const sorted = [...rects].sort((a, b) => (Math.abs(a.rect.y - b.rect.y) < 40 ? a.rect.x - b.rect.x : a.rect.y - b.rect.y));
  const originX = Math.min(...sorted.map((r) => r.rect.x));
  const originY = Math.min(...sorted.map((r) => r.rect.y));
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(sorted.length))));
  const gapX = 36;
  const gapY = 36;

  let curY = originY;
  for (let rowStart = 0; rowStart < sorted.length; rowStart += cols) {
    const rowItems = sorted.slice(rowStart, rowStart + cols);
    let curX = originX;
    let rowMaxH = 0;
    for (const { node, rect } of rowItems) {
      result[node.id] = { x: Math.round(curX), y: Math.round(curY) };
      curX += rect.width + gapX;
      rowMaxH = Math.max(rowMaxH, rect.height);
    }
    curY += rowMaxH + gapY;
  }
  return result;
}

/** Merge canonical edges and legacy node.connections into a deduped list of directed edges (from -> to). */
export function resolveCanvasEdges(nodes: CanvasNode[], edges?: CanvasEdge[]): CanvasEdge[] {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const seen = new Set<string>();
  const resolved: CanvasEdge[] = [];

  for (const edge of edges ?? []) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to) || edge.from === edge.to) continue;
    const key = `${edge.from}->${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    resolved.push(edge);
  }

  // Legacy node.connections stores incoming source IDs on target nodes (e.g. ai-image.connections = [imgId])
  for (const target of nodes) {
    for (const sourceId of target.connections ?? []) {
      if (!nodeIds.has(sourceId) || sourceId === target.id) continue;
      const key = `${sourceId}->${target.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      resolved.push({
        id: `edge_${sourceId}_${target.id}`,
        from: sourceId,
        to: target.id,
      });
    }
  }

  return resolved;
}

/** Return all upstream source nodes wired into a given target node. */
export function getUpstreamNodes(
  targetNodeId: string,
  nodes: CanvasNode[],
  edges?: CanvasEdge[],
): CanvasNode[] {
  const allEdges = resolveCanvasEdges(nodes, edges);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const upstream: CanvasNode[] = [];
  const seen = new Set<string>();
  for (const edge of allEdges) {
    if (edge.to === targetNodeId && !seen.has(edge.from)) {
      const src = nodeMap.get(edge.from);
      if (src) {
        seen.add(edge.from);
        upstream.push(src);
      }
    }
  }
  return upstream;
}

/** Build an SVG path and visual midpoint for a wire between two points. */
export function buildWirePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: CanvasWireStyle = 'bezier',
  directionSign = 1,
): { d: string; midX: number; midY: number } {
  if (style === 'straight') {
    return {
      d: `M ${x1} ${y1} L ${x2} ${y2}`,
      midX: (x1 + x2) / 2,
      midY: (y1 + y2) / 2,
    };
  }

  if (style === 'step') {
    const midX = (x1 + x2) / 2;
    const r = Math.min(14, Math.abs(x2 - x1) / 4, Math.abs(y2 - y1) / 2);
    if (r < 2) {
      return {
        d: `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`,
        midX,
        midY: (y1 + y2) / 2,
      };
    }
    const dirX = x2 >= x1 ? 1 : -1;
    const dirY = y2 >= y1 ? 1 : -1;
    const d = [
      `M ${x1} ${y1}`,
      `L ${midX - dirX * r} ${y1}`,
      `Q ${midX} ${y1}, ${midX} ${y1 + dirY * r}`,
      `L ${midX} ${y2 - dirY * r}`,
      `Q ${midX} ${y2}, ${midX + dirX * r} ${y2}`,
      `L ${x2} ${y2}`,
    ].join(' ');
    return { d, midX, midY: (y1 + y2) / 2 };
  }

  // Smooth cubic Bezier (default)
  const dx = Math.max(56, Math.min(260, Math.abs(x2 - x1) * 0.48));
  const c1x = x1 + dx * directionSign;
  const c2x = x2 - dx * directionSign;
  const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
  // Cubic Bezier midpoint at t = 0.5
  const midX = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const midY = (y1 + y2) / 2;
  return { d, midX, midY };
}
