import type { CanvasNodeColor, CanvasNodeType } from '../../types';

export interface NodeColorSwatch {
  id: CanvasNodeColor;
  label: string;
  dot: string;
  border: string;
  headerTint: string;
  stickyBg: string;
  groupBg: string;
}

export const NODE_COLOR_SWATCHES: NodeColorSwatch[] = [
  {
    id: 'default',
    label: '默认',
    dot: '#94a3b8',
    border: 'var(--border)',
    headerTint: 'transparent',
    stickyBg: 'var(--sticky-default-bg)',
    groupBg: 'rgba(148, 163, 184, 0.06)',
  },
  {
    id: 'indigo',
    label: '靛蓝',
    dot: '#6366f1',
    border: 'rgba(99, 102, 241, 0.45)',
    headerTint: 'rgba(99, 102, 241, 0.08)',
    stickyBg: 'var(--sticky-indigo-bg)',
    groupBg: 'rgba(99, 102, 241, 0.07)',
  },
  {
    id: 'violet',
    label: '紫罗兰',
    dot: '#8b5cf6',
    border: 'rgba(139, 92, 246, 0.45)',
    headerTint: 'rgba(139, 92, 246, 0.08)',
    stickyBg: 'var(--sticky-violet-bg)',
    groupBg: 'rgba(139, 92, 246, 0.07)',
  },
  {
    id: 'sky',
    label: '晴空蓝',
    dot: '#0ea5e9',
    border: 'rgba(14, 165, 233, 0.45)',
    headerTint: 'rgba(14, 165, 233, 0.08)',
    stickyBg: 'var(--sticky-sky-bg)',
    groupBg: 'rgba(14, 165, 233, 0.07)',
  },
  {
    id: 'emerald',
    label: '翡翠绿',
    dot: '#10b981',
    border: 'rgba(16, 185, 129, 0.45)',
    headerTint: 'rgba(16, 185, 129, 0.08)',
    stickyBg: 'var(--sticky-emerald-bg)',
    groupBg: 'rgba(16, 185, 129, 0.07)',
  },
  {
    id: 'amber',
    label: '暖阳金',
    dot: '#f59e0b',
    border: 'rgba(245, 158, 11, 0.5)',
    headerTint: 'rgba(245, 158, 11, 0.1)',
    stickyBg: 'var(--sticky-amber-bg)',
    groupBg: 'rgba(245, 158, 11, 0.07)',
  },
  {
    id: 'rose',
    label: '珊瑚粉',
    dot: '#f43f5e',
    border: 'rgba(244, 63, 94, 0.45)',
    headerTint: 'rgba(244, 63, 94, 0.08)',
    stickyBg: 'var(--sticky-rose-bg)',
    groupBg: 'rgba(244, 63, 94, 0.07)',
  },
];

export const NODE_COLOR_MAP: Record<CanvasNodeColor, NodeColorSwatch> = Object.fromEntries(
  NODE_COLOR_SWATCHES.map((s) => [s.id, s]),
) as Record<CanvasNodeColor, NodeColorSwatch>;

export function getNodeTypeLabel(type: CanvasNodeType): string {
  switch (type) {
    case 'ai-image':
      return 'AI 生图';
    case 'ai-video':
      return 'AI 视频';
    case 'ai':
      return 'AI 问答';
    case 'image':
      return '图片';
    case 'link':
      return '网页链接';
    case 'sticky':
      return '便签';
    case 'group':
      return '分组容器';
    default:
      return '笔记';
  }
}

export function getNodeTypeMinimapColor(type: CanvasNodeType, color?: CanvasNodeColor): string {
  if (color && color !== 'default') {
    return NODE_COLOR_MAP[color].dot;
  }
  switch (type) {
    case 'ai':
      return '#8b5cf6';
    case 'ai-image':
      return '#6366f1';
    case 'ai-video':
      return '#f43f5e';
    case 'image':
      return '#0ea5e9';
    case 'sticky':
      return '#f59e0b';
    case 'link':
      return '#10b981';
    case 'group':
      return 'rgba(99, 102, 241, 0.35)';
    default:
      return '#94a3b8';
  }
}
