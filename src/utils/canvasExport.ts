import type { Canvas, CanvasNodeColor, CanvasWireStyle } from '../types';
import {
  buildWirePath,
  getNodeVisualHeight,
  getNodesBoundingBox,
  PORT_OFFSET_Y,
  resolveCanvasEdges,
} from './canvasGeometry';
import { openFileWithDialog, saveFileWithDialog } from './desktop';

const COLOR_HEX: Record<CanvasNodeColor, { border: string; tint: string }> = {
  default: { border: '#64748b', tint: 'rgba(100,116,139,0.08)' },
  indigo: { border: '#6366f1', tint: 'rgba(99,102,241,0.12)' },
  violet: { border: '#8b5cf6', tint: 'rgba(139,92,246,0.12)' },
  sky: { border: '#0ea5e9', tint: 'rgba(14,165,233,0.12)' },
  emerald: { border: '#10b981', tint: 'rgba(16,185,129,0.12)' },
  amber: { border: '#f59e0b', tint: 'rgba(245,158,11,0.16)' },
  rose: { border: '#f43f5e', tint: 'rgba(244,63,94,0.12)' },
};

function sanitizeFileName(name: string): string {
  return (name || 'canvas').replace(/[<>:"/\\|?*]+/g, '_').slice(0, 60);
}

export async function exportCanvasToJson(canvas: Canvas): Promise<boolean> {
  const payload = {
    schema: '7702-studio-canvas/v2',
    exportedAt: new Date().toISOString(),
    canvas: {
      title: canvas.title,
      view: canvas.view,
      nodes: canvas.nodes,
      edges: resolveCanvasEdges(canvas.nodes, canvas.edges),
    },
  };
  const result = await saveFileWithDialog({
    defaultName: `${sanitizeFileName(canvas.title)}.canvas.json`,
    filters: [{ name: '7702 画布文件', extensions: ['json'] }],
    content: JSON.stringify(payload, null, 2),
    encoding: 'utf8',
  });
  return result.saved;
}

export async function importCanvasFromJson(): Promise<Partial<Canvas> | null> {
  const result = await openFileWithDialog({
    filters: [{ name: '7702 画布文件', extensions: ['json'] }],
    encoding: 'utf8',
  });
  if (result.canceled || !result.content) return null;
  const parsed = JSON.parse(result.content) as Record<string, unknown>;
  const inner = (parsed.canvas && typeof parsed.canvas === 'object'
    ? parsed.canvas
    : parsed) as Partial<Canvas>;
  if (!Array.isArray(inner.nodes)) {
    throw new Error('所选 JSON 文件不包含有效的画布节点数据');
  }
  return inner;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
        if (lines.length >= maxLines) return lines;
      } else {
        line = test;
      }
    }
    lines.push(line);
    if (lines.length >= maxLines) return lines.slice(0, maxLines);
  }
  return lines.slice(0, maxLines);
}

async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Render the infinite canvas cleanly to a high-DPI PNG image and save it. */
export async function exportCanvasToPng(
  canvas: Canvas,
  options: { isDark: boolean; wireStyle?: CanvasWireStyle },
): Promise<boolean> {
  const box = getNodesBoundingBox(canvas.nodes);
  if (!box) {
    throw new Error('画布为空，无法导出图片');
  }

  const padding = 80;
  const worldW = Math.min(6000, Math.ceil(box.width + padding * 2));
  const worldH = Math.min(6000, Math.ceil(box.height + padding * 2));
  const dpr = worldW * worldH > 12_000_000 ? 1 : 2;

  const offscreen = document.createElement('canvas');
  offscreen.width = Math.round(worldW * dpr);
  offscreen.height = Math.round(worldH * dpr);
  const ctx = offscreen.getContext('2d');
  if (!ctx) throw new Error('无法初始化图像渲染上下文');

  ctx.scale(dpr, dpr);
  const offsetX = padding - box.x;
  const offsetY = padding - box.y;

  // Background
  ctx.fillStyle = options.isDark ? '#0b0d16' : '#f4f6fc';
  ctx.fillRect(0, 0, worldW, worldH);

  // Subtle dot grid
  ctx.fillStyle = options.isDark ? 'rgba(148,163,184,0.16)' : 'rgba(99,102,241,0.14)';
  for (let gx = 20; gx < worldW; gx += 28) {
    for (let gy = 20; gy < worldH; gy += 28) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const groups = canvas.nodes.filter((n) => n.type === 'group');
  const cards = canvas.nodes
    .filter((n) => n.type !== 'group')
    .sort((a, b) => (a.zIndex ?? 2) - (b.zIndex ?? 2));

  // 1. Draw groups
  for (const g of groups) {
    const x = g.x + offsetX;
    const y = g.y + offsetY;
    const h = getNodeVisualHeight(g);
    const palette = COLOR_HEX[g.color ?? 'indigo'];
    drawRoundedRect(ctx, x, y, g.width, h, 18);
    ctx.fillStyle = palette.tint;
    ctx.fill();
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.border;
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(g.title || '分组', x + 16, y + 26);
  }

  // 2. Draw wires
  const edges = resolveCanvasEdges(canvas.nodes, canvas.edges);
  const nodeMap = new Map(canvas.nodes.map((n) => [n.id, n]));
  ctx.save();
  ctx.strokeStyle = options.isDark ? '#818cf8' : '#6366f1';
  ctx.lineWidth = 2;
  for (const edge of edges) {
    const src = nodeMap.get(edge.from);
    const dst = nodeMap.get(edge.to);
    if (!src || !dst) continue;
    const x1 = src.x + src.width + offsetX;
    const y1 = src.y + PORT_OFFSET_Y + offsetY;
    const x2 = dst.x + offsetX;
    const y2 = dst.y + PORT_OFFSET_Y + offsetY;
    const { d } = buildWirePath(x1, y1, x2, y2, options.wireStyle ?? 'bezier');
    const path = new Path2D(d);
    ctx.stroke(path);

    // Arrowhead
    ctx.fillStyle = options.isDark ? '#818cf8' : '#6366f1';
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 8, y2 - 4);
    ctx.lineTo(x2 - 8, y2 + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 3. Draw cards
  for (const node of cards) {
    const x = node.x + offsetX;
    const y = node.y + offsetY;
    const h = getNodeVisualHeight(node);
    const palette = COLOR_HEX[node.color ?? 'default'];

    ctx.save();
    ctx.shadowColor = options.isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.12)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, x, y, node.width, h, 14);
    ctx.fillStyle =
      node.type === 'sticky'
        ? (options.isDark ? '#25211a' : '#fffbeb')
        : (options.isDark ? '#15192b' : '#ffffff');
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, x, y, node.width, h, 14);
    ctx.strokeStyle = node.color && node.color !== 'default'
      ? palette.border
      : (options.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)');
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Header
    ctx.fillStyle = options.isDark ? '#cbd5e1' : '#334155';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText((node.title || node.type.toUpperCase()).slice(0, 32), x + 14, y + 23);

    // Divider
    ctx.strokeStyle = options.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)';
    ctx.beginPath();
    ctx.moveTo(x, y + 36);
    ctx.lineTo(x + node.width, y + 36);
    ctx.stroke();

    if (node.collapsed) continue;

    // Image preview if available
    const imgUrl =
      node.type === 'image'
        ? node.url
        : node.type === 'ai-image'
          ? node.generatedImages?.[0]?.url
          : undefined;
    if (imgUrl) {
      const img = await loadImageSafe(imgUrl);
      if (img) {
        const innerX = x + 12;
        const innerY = y + 46;
        const innerW = node.width - 24;
        const innerH = h - 58;
        const ratio = Math.min(innerW / img.width, innerH / img.height);
        const drawW = img.width * ratio;
        const drawH = img.height * ratio;
        ctx.save();
        drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 8);
        ctx.clip();
        ctx.drawImage(
          img,
          innerX + (innerW - drawW) / 2,
          innerY + (innerH - drawH) / 2,
          drawW,
          drawH,
        );
        ctx.restore();
        continue;
      }
    }

    // Text content
    const bodyText = node.content || node.aiPrompt || node.url || '';
    ctx.fillStyle = options.isDark ? '#e2e8f0' : '#1e293b';
    ctx.font = '400 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const maxLines = Math.max(2, Math.floor((h - 56) / 18));
    const lines = wrapTextLines(ctx, bodyText, node.width - 28, maxLines);
    lines.forEach((line, idx) => {
      ctx.fillText(line, x + 14, y + 56 + idx * 18);
    });
  }

  const dataUrl = offscreen.toDataURL('image/png');
  const saved = await saveFileWithDialog({
    defaultName: `${sanitizeFileName(canvas.title)}.png`,
    filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    content: dataUrl,
    encoding: 'base64',
  });
  return saved.saved;
}
