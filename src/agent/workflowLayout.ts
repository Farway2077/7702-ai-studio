import type { CanvasEdge, CanvasNode } from '../types';
import { getNodesBoundingBox, getNodeVisualHeight } from '../utils/canvasGeometry';

export interface LayoutNodeInput {
  id: string;
  width: number;
  height: number;
  type: CanvasNode['type'];
}

export interface LayoutResult {
  positions: Record<string, { x: number; y: number }>;
  bounds: { x: number; y: number; width: number; height: number } | null;
}

/**
 * Computes a crisp left-to-right topological DAG layout with vertically centered
 * parallel branches and zero card overlaps. Handles cyclic graphs gracefully.
 */
export function computeDAGLayout(
  nodes: LayoutNodeInput[],
  edges: Pick<CanvasEdge, 'from' | 'to'>[],
  origin: { x: number; y: number } = { x: 0, y: 0 },
  options?: { colGap?: number; rowGap?: number },
): LayoutResult {
  const nonGroup = nodes.filter((n) => n.type !== 'group');
  if (nonGroup.length === 0) {
    return { positions: {}, bounds: null };
  }

  const colGap = options?.colGap ?? 96;
  const rowGap = options?.rowGap ?? 40;
  const nodeMap = new Map(nonGroup.map((n) => [n.id, n]));

  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const n of nonGroup) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }
  for (const e of edges) {
    if (!nodeMap.has(e.from) || !nodeMap.has(e.to) || e.from === e.to) continue;
    outgoing.get(e.from)!.push(e.to);
    incoming.get(e.to)!.push(e.from);
  }

  // Assign column depths via relaxed longest-path BFS (cycle-safe)
  const depth = new Map<string, number>();
  const roots = nonGroup.filter((n) => (incoming.get(n.id)?.length ?? 0) === 0);
  const queue: string[] = roots.length > 0 ? roots.map((r) => r.id) : [nonGroup[0].id];
  for (const r of queue) depth.set(r, 0);

  const maxDepthCap = nonGroup.length;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curDepth = depth.get(cur) ?? 0;
    for (const nxt of outgoing.get(cur) ?? []) {
      const nextDepth = Math.min(maxDepthCap, curDepth + 1);
      if ((depth.get(nxt) ?? -1) < nextDepth && nextDepth < nonGroup.length) {
        depth.set(nxt, nextDepth);
        queue.push(nxt);
      }
    }
  }

  // Place disconnected islands cleanly
  for (const n of nonGroup) {
    if (!depth.has(n.id)) depth.set(n.id, 0);
  }

  // Group into columns preserving input order
  const columns = new Map<number, LayoutNodeInput[]>();
  for (const n of nonGroup) {
    const d = depth.get(n.id) ?? 0;
    const col = columns.get(d) ?? [];
    col.push(n);
    columns.set(d, col);
  }

  const sortedColKeys = [...columns.keys()].sort((a, b) => a - b);
  const colHeights = new Map<number, number>();
  const colWidths = new Map<number, number>();

  let maxColHeight = 0;
  for (const colIdx of sortedColKeys) {
    const colNodes = columns.get(colIdx)!;
    const totalH =
      colNodes.reduce((sum, n) => sum + Math.max(n.height, 130), 0) +
      Math.max(0, colNodes.length - 1) * rowGap;
    const maxW = Math.max(...colNodes.map((n) => n.width));
    colHeights.set(colIdx, totalH);
    colWidths.set(colIdx, maxW);
    maxColHeight = Math.max(maxColHeight, totalH);
  }

  const positions: Record<string, { x: number; y: number }> = {};
  let cursorX = origin.x;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const colIdx of sortedColKeys) {
    const colNodes = columns.get(colIdx)!;
    const colH = colHeights.get(colIdx)!;
    const colW = colWidths.get(colIdx)!;
    let cursorY = origin.y + Math.round((maxColHeight - colH) / 2);

    for (const n of colNodes) {
      const h = Math.max(n.height, 130);
      positions[n.id] = { x: Math.round(cursorX), y: Math.round(cursorY) };
      minX = Math.min(minX, cursorX);
      minY = Math.min(minY, cursorY);
      maxX = Math.max(maxX, cursorX + n.width);
      maxY = Math.max(maxY, cursorY + h);
      cursorY += h + rowGap;
    }
    cursorX += colW + colGap;
  }

  return {
    positions,
    bounds: Number.isFinite(minX)
      ? { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) }
      : null,
  };
}

/** Find a clean non-overlapping anchor point for a brand-new workflow on an existing canvas. */
export function findCleanWorkflowOrigin(existingNodes: CanvasNode[]): { x: number; y: number } {
  if (existingNodes.length === 0) return { x: 40, y: 40 };
  const box = getNodesBoundingBox(existingNodes);
  if (!box) return { x: 40, y: 40 };
  return {
    x: Math.round(box.x),
    y: Math.round(box.y + box.height + 120),
  };
}

export function estimateNodeSize(type: CanvasNode['type'], content = ''): { width: number; height: number } {
  const textLines = Math.max(2, Math.ceil(content.length / 22) + (content.match(/\n/g)?.length ?? 0));
  switch (type) {
    case 'ai':
      return { width: 340, height: 245 };
    case 'ai-image':
      return { width: 315, height: 275 };
    case 'ai-video':
      return { width: 320, height: 290 };
    case 'image':
      return { width: 270, height: 195 };
    case 'link':
      return { width: 270, height: 112 };
    case 'sticky':
      return { width: 255, height: Math.min(250, Math.max(145, 76 + textLines * 20)) };
    case 'group':
      return { width: 620, height: 420 };
    default:
      return { width: 295, height: Math.min(280, Math.max(150, 82 + textLines * 20)) };
  }
}

export function computeGroupBoundsForNodes(
  nodes: CanvasNode[],
): { x: number; y: number; width: number; height: number } | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const h = getNodeVisualHeight(n);
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + h);
  }
  const padX = 44;
  const padTop = 58;
  const padBottom = 42;
  return {
    x: Math.round(minX - padX),
    y: Math.round(minY - padTop),
    width: Math.round(maxX - minX + padX * 2),
    height: Math.round(maxY - minY + padTop + padBottom),
  };
}
