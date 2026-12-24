import type { CanvasNode, CanvasNodeColor, CanvasNodeType } from '../../types';
import { NODE_COLOR_SWATCHES } from './nodeTheme';

export type ContextMenuState =
  | { kind: 'canvas'; x: number; y: number; canvasX: number; canvasY: number }
  | { kind: 'node'; x: number; y: number; node: CanvasNode }
  | { kind: 'edge'; x: number; y: number; edgeId: string; currentLabel?: string };

interface CanvasContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onCreateNodeAt: (type: CanvasNodeType, canvasX: number, canvasY: number) => void;
  onSelectAll: () => void;
  onFitView: () => void;
  onTidyAll: () => void;
  onExportPng: () => void;
  onFocusNode: (node: CanvasNode) => void;
  onSpawnConnected: (sourceNode: CanvasNode, targetType: 'ai' | 'ai-image' | 'ai-video') => void;
  onSetNodeColor: (nodeId: string, color: CanvasNodeColor) => void;
  onBringToFront: (nodeId: string) => void;
  onSendToBack: (nodeId: string) => void;
  onToggleLock: (nodeId: string) => void;
  onToggleCollapse: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onRemoveEdge: (edgeId: string) => void;
  onSetEdgeLabel: (edgeId: string, label: string) => void;
}

const QUICK_EDGE_LABELS = ['上下文', '提示词', '参考图', '首帧', '延续', '清除标签'];

export default function CanvasContextMenu({
  menu,
  onClose,
  onCreateNodeAt,
  onSelectAll,
  onFitView,
  onTidyAll,
  onExportPng,
  onFocusNode,
  onSpawnConnected,
  onSetNodeColor,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onToggleCollapse,
  onDuplicateNode,
  onDeleteNode,
  onRemoveEdge,
  onSetEdgeLabel,
}: CanvasContextMenuProps) {
  if (!menu) return null;

  const itemCls =
    'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-xs text-primary hover:bg-[var(--surface-muted)] transition-colors text-left';

  return (
    <div
      className="canvas-context-menu canvas-ui absolute z-40 surface-elevated rounded-[14px] p-1.5 w-52 animate-scale-in"
      style={{ left: menu.x, top: menu.y, boxShadow: 'var(--shadow-lg)' }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.kind === 'canvas' && (
        <div className="space-y-0.5">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary">
            在此处新建节点
          </div>
          {(
            [
              { type: 'text', label: 'Markdown 笔记', shortcut: 'N' },
              { type: 'sticky', label: '彩色灵感便签', shortcut: 'S' },
              { type: 'image', label: '图片卡片', shortcut: 'I' },
              { type: 'link', label: '网页书签', shortcut: 'L' },
              { type: 'group', label: '分组容器 Frame', shortcut: 'F' },
            ] as const
          ).map((entry) => (
            <button
              key={entry.type}
              type="button"
              onClick={() => {
                onCreateNodeAt(entry.type, menu.canvasX, menu.canvasY);
                onClose();
              }}
              className={itemCls}
            >
              <span>{entry.label}</span>
              <span className="text-[10px] text-tertiary">{entry.shortcut}</span>
            </button>
          ))}

          <div className="h-px bg-[var(--border)] my-1" />
          <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-tertiary">
            AI 创作节点
          </div>
          <button
            type="button"
            onClick={() => {
              onCreateNodeAt('ai', menu.canvasX, menu.canvasY);
              onClose();
            }}
            className={itemCls}
          >
            <span className="text-[var(--accent-2)] font-medium">AI 对话与推理</span>
            <span className="text-[10px] text-tertiary">A</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateNodeAt('ai-image', menu.canvasX, menu.canvasY);
              onClose();
            }}
            className={itemCls}
          >
            <span className="text-[var(--accent)] font-medium">AI 生图工作卡</span>
            <span className="text-[10px] text-tertiary">G</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateNodeAt('ai-video', menu.canvasX, menu.canvasY);
              onClose();
            }}
            className={itemCls}
          >
            <span style={{ color: '#f43f5e' }} className="font-medium">AI 视频工作卡</span>
            <span className="text-[10px] text-tertiary">M</span>
          </button>

          <div className="h-px bg-[var(--border)] my-1" />
          <button type="button" onClick={() => { onSelectAll(); onClose(); }} className={itemCls}>
            <span>全选卡片</span>
            <span className="text-[10px] text-tertiary">Ctrl+A</span>
          </button>
          <button type="button" onClick={() => { onFitView(); onClose(); }} className={itemCls}>
            <span>适应全部视图</span>
            <span className="text-[10px] text-tertiary">Ctrl+0</span>
          </button>
          <button type="button" onClick={() => { onTidyAll(); onClose(); }} className={itemCls}>
            <span>自动网格排版</span>
          </button>
          <button type="button" onClick={() => { onExportPng(); onClose(); }} className={itemCls}>
            <span>导出高清 PNG</span>
          </button>
        </div>
      )}

      {menu.kind === 'node' && (
        <div className="space-y-0.5">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary truncate">
            {menu.node.title || '节点操作'}
          </div>

          {menu.node.type !== 'group' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onSpawnConnected(menu.node, 'ai');
                  onClose();
                }}
                className={itemCls}
              >
                <span className="text-[var(--accent-2)] font-medium">连线派生 AI 问答</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSpawnConnected(menu.node, 'ai-image');
                  onClose();
                }}
                className={itemCls}
              >
                <span className="text-[var(--accent)] font-medium">连线生成 AI 图片</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSpawnConnected(menu.node, 'ai-video');
                  onClose();
                }}
                className={itemCls}
              >
                <span style={{ color: '#f43f5e' }} className="font-medium">连线生成 AI 视频</span>
              </button>
              <div className="h-px bg-[var(--border)] my-1" />
            </>
          )}

          {/* Color tags */}
          <div className="px-2 py-1.5 flex items-center justify-between">
            {NODE_COLOR_SWATCHES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onSetNodeColor(menu.node.id, s.id);
                  onClose();
                }}
                className="w-4 h-4 rounded-full hover:scale-125 transition-transform"
                style={{ background: s.dot }}
                title={s.label}
              />
            ))}
          </div>

          <div className="h-px bg-[var(--border)] my-1" />

          <button type="button" onClick={() => { onFocusNode(menu.node); onClose(); }} className={itemCls}>
            <span>聚焦此卡片</span>
          </button>
          {menu.node.type !== 'group' && (
            <button type="button" onClick={() => { onToggleCollapse(menu.node.id); onClose(); }} className={itemCls}>
              <span>{menu.node.collapsed ? '展开卡片' : '折叠卡片'}</span>
            </button>
          )}
          <button type="button" onClick={() => { onToggleLock(menu.node.id); onClose(); }} className={itemCls}>
            <span>{menu.node.locked ? '解锁位置' : '锁定位置'}</span>
          </button>
          {menu.node.type !== 'group' && (
            <>
              <button type="button" onClick={() => { onBringToFront(menu.node.id); onClose(); }} className={itemCls}>
                <span>置于顶层</span>
              </button>
              <button type="button" onClick={() => { onSendToBack(menu.node.id); onClose(); }} className={itemCls}>
                <span>置于底层</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => { onDuplicateNode(menu.node.id); onClose(); }} className={itemCls}>
            <span>克隆卡片</span>
            <span className="text-[10px] text-tertiary">Ctrl+D</span>
          </button>

          <div className="h-px bg-[var(--border)] my-1" />
          <button
            type="button"
            onClick={() => {
              onDeleteNode(menu.node.id);
              onClose();
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-xs text-error hover:bg-[var(--error-soft)] transition-colors text-left"
          >
            <span>删除节点</span>
            <span className="text-[10px]">Del</span>
          </button>
        </div>
      )}

      {menu.kind === 'edge' && (
        <div className="space-y-1">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-tertiary">
            设置连线标签
          </div>
          <div className="flex flex-wrap gap-1 px-1.5 pb-1">
            {QUICK_EDGE_LABELS.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  onSetEdgeLabel(menu.edgeId, label === '清除标签' ? '' : label);
                  onClose();
                }}
                className="px-2 py-1 rounded-[7px] text-[11px] surface-muted hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-secondary transition-colors"
              >
                {label}
              </button>
            ))}
          </div>
          <div className="h-px bg-[var(--border)] my-1" />
          <button
            type="button"
            onClick={() => {
              onRemoveEdge(menu.edgeId);
              onClose();
            }}
            className="w-full px-2.5 py-1.5 rounded-[8px] text-xs text-error hover:bg-[var(--error-soft)] transition-colors text-left"
          >
            断开连线
          </button>
        </div>
      )}
    </div>
  );
}
