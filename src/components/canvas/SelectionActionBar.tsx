import type { CanvasAlignMode, CanvasNode, CanvasNodeColor } from '../../types';
import { NODE_COLOR_SWATCHES } from './nodeTheme';

interface SelectionActionBarProps {
  selectedNodes: CanvasNode[];
  onSetColor: (color: CanvasNodeColor) => void;
  onAlign: (mode: CanvasAlignMode) => void;
  onWrapGroup: () => void;
  onAskAIFromSelection: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onToggleLock: () => void;
  onToggleCollapse: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export default function SelectionActionBar({
  selectedNodes,
  onSetColor,
  onAlign,
  onWrapGroup,
  onAskAIFromSelection,
  onBringToFront,
  onSendToBack,
  onToggleLock,
  onToggleCollapse,
  onDuplicate,
  onDelete,
}: SelectionActionBarProps) {
  if (selectedNodes.length === 0) return null;

  const nonGroupCount = selectedNodes.filter((n) => n.type !== 'group').length;
  const allLocked = selectedNodes.every((n) => n.locked);
  const allCollapsed = nonGroupCount > 0 && selectedNodes.filter((n) => n.type !== 'group').every((n) => n.collapsed);
  const activeColor = selectedNodes.length === 1 ? selectedNodes[0].color ?? 'default' : undefined;

  const btn =
    'h-7 px-2 rounded-[8px] flex items-center justify-center gap-1 text-[11px] font-medium text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors';

  return (
    <div
      className="canvas-ui absolute top-3.5 left-1/2 -translate-x-1/2 z-20 animate-scale-in max-w-[94%]"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="surface-strong rounded-[14px] px-2.5 py-1.5 flex items-center gap-1 flex-wrap justify-center"
        style={{ boxShadow: 'var(--shadow-lg)' }}
      >
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
          已选 {selectedNodes.length}
        </span>

        {/* Color swatches */}
        <div className="flex items-center gap-1 px-1.5">
          {NODE_COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              onClick={() => onSetColor(swatch.id)}
              className={`w-4 h-4 rounded-full transition-transform hover:scale-125 ${
                activeColor === swatch.id ? 'ring-2 ring-offset-1 ring-[var(--accent)] scale-110' : ''
              }`}
              style={{ background: swatch.dot }}
              title={`颜色标记：${swatch.label}`}
              aria-label={`设为${swatch.label}`}
            />
          ))}
        </div>

        <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />

        {/* Multi-select alignment & layout controls */}
        {nonGroupCount >= 2 && (
          <>
            <button type="button" onClick={() => onAlign('left')} className={btn} title="左对齐">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v16M8 8h10M8 14h6" />
              </svg>
            </button>
            <button type="button" onClick={() => onAlign('center-x')} className={btn} title="水平居中对齐">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16M7 8h10M9 14h6" />
              </svg>
            </button>
            <button type="button" onClick={() => onAlign('top')} className={btn} title="顶对齐">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4h16M8 8v10M14 8v6" />
              </svg>
            </button>
            {nonGroupCount >= 3 && (
              <button type="button" onClick={() => onAlign('distribute-h')} className={btn} title="水平等距分布">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5v14M20 5v14M10 8h4v8h-4z" />
                </svg>
              </button>
            )}
            <button type="button" onClick={() => onAlign('tidy')} className={btn} title="一键自动网格排版">
              <svg className="w-3.5 h-3.5 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
              <span>排版</span>
            </button>
            <button type="button" onClick={onWrapGroup} className={btn} title="将选中卡片打包为分组容器 (Ctrl+G)">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h3l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
              </svg>
              <span>分组</span>
            </button>
            <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />
          </>
        )}

        {/* AI contextual synthesis */}
        {nonGroupCount >= 1 && (
          <button
            type="button"
            onClick={onAskAIFromSelection}
            className="h-7 px-2.5 rounded-[8px] flex items-center gap-1 text-[11px] font-semibold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
            style={{ background: 'var(--accent-gradient)' }}
            title="新建一个 AI 节点并自动接入所选卡片作为上下文"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            连线问 AI
          </button>
        )}

        <button type="button" onClick={onBringToFront} className={btn} title="置于顶层">
          置顶
        </button>
        <button type="button" onClick={onSendToBack} className={btn} title="置于底层">
          置底
        </button>

        {nonGroupCount > 0 && (
          <button type="button" onClick={onToggleCollapse} className={btn} title={allCollapsed ? '展开选中卡片' : '折叠选中卡片'}>
            {allCollapsed ? '展开' : '折叠'}
          </button>
        )}

        <button type="button" onClick={onToggleLock} className={btn} title={allLocked ? '解锁' : '锁定位置'}>
          {allLocked ? '解锁' : '锁定'}
        </button>

        <button type="button" onClick={onDuplicate} className={btn} title="复制 (Ctrl+D)">
          复制
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="h-7 px-2 rounded-[8px] flex items-center justify-center text-[11px] font-medium text-error hover:bg-[var(--error-soft)] transition-colors"
          title="删除选中 (Delete)"
        >
          删除
        </button>
      </div>
    </div>
  );
}
