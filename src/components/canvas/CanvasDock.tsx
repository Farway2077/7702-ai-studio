import { useEffect, useRef, useState } from 'react';
import type {
  CanvasGridMode,
  CanvasNodeType,
  CanvasToolMode,
  CanvasWireStyle,
} from '../../types';
import { CANVAS_TEMPLATES } from '../../config/canvasTemplates';

interface CanvasDockProps {
  toolMode: CanvasToolMode;
  canUndo: boolean;
  canRedo: boolean;
  agentPanelOpen: boolean;
  gridMode: CanvasGridMode;
  snapEnabled: boolean;
  wireStyle: CanvasWireStyle;
  showMinimap: boolean;
  onToolModeChange: (mode: CanvasToolMode) => void;
  onCreateNode: (type: CanvasNodeType) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleAgentPanel: () => void;
  onGridModeChange: (mode: CanvasGridMode) => void;
  onToggleSnap: () => void;
  onWireStyleChange: (style: CanvasWireStyle) => void;
  onToggleMinimap: () => void;
  onApplyTemplate: (templateId: string) => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onOpenPalette: () => void;
}

export default function CanvasDock({
  toolMode,
  canUndo,
  canRedo,
  agentPanelOpen,
  gridMode,
  snapEnabled,
  wireStyle,
  showMinimap,
  onToolModeChange,
  onCreateNode,
  onUndo,
  onRedo,
  onToggleAgentPanel,
  onGridModeChange,
  onToggleSnap,
  onWireStyleChange,
  onToggleMinimap,
  onApplyTemplate,
  onExportPng,
  onExportJson,
  onImportJson,
  onOpenPalette,
}: CanvasDockProps) {
  const [openMenu, setOpenMenu] = useState<'none' | 'templates' | 'settings'>('none');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openMenu]);

  const dockBtn =
    'dock-item relative w-8 h-8 rounded-[10px] flex items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';

  return (
    <div
      ref={menuRef}
      className="canvas-ui absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Templates Popover */}
      {openMenu === 'templates' && (
        <div className="w-80 surface-elevated rounded-[16px] p-2.5 animate-scale-in space-y-1.5">
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
              工作流模板库
            </span>
            <span className="text-[10px] text-tertiary">新建模板画布</span>
          </div>
          {CANVAS_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onApplyTemplate(tpl.id);
                setOpenMenu('none');
              }}
              className="w-full text-left px-3 py-2 rounded-[11px] hover:bg-[var(--surface-muted)] transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary group-hover:text-[var(--accent)]">
                  {tpl.name}
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                  {tpl.badge}
                </span>
              </div>
              <p className="text-[11px] text-tertiary mt-0.5 leading-snug">{tpl.description}</p>
            </button>
          ))}
        </div>
      )}

      {/* View & Export Settings Popover */}
      {openMenu === 'settings' && (
        <div className="w-64 surface-elevated rounded-[16px] p-3 animate-scale-in space-y-3 text-xs">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">
              画布网格
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'dots', label: '点阵' },
                  { id: 'lines', label: '网格线' },
                  { id: 'none', label: '纯净' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onGridModeChange(g.id)}
                  className={`py-1.5 rounded-[8px] font-medium transition-colors ${
                    gridMode === g.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'surface-muted text-secondary hover:text-primary'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5">
              连线样式
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'bezier', label: '贝塞尔' },
                  { id: 'step', label: '折线' },
                  { id: 'straight', label: '直线' },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onWireStyleChange(w.id)}
                  className={`py-1.5 rounded-[8px] font-medium transition-colors ${
                    wireStyle === w.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'surface-muted text-secondary hover:text-primary'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-default pt-2.5">
            <button
              type="button"
              onClick={onToggleSnap}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <span className="text-secondary">智能对齐吸附</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  snapEnabled ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'surface-muted text-tertiary'
                }`}
              >
                {snapEnabled ? '开启' : '关闭'}
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleMinimap}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <span className="text-secondary">显示小地图</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  showMinimap ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'surface-muted text-tertiary'
                }`}
              >
                {showMinimap ? '显示' : '隐藏'}
              </span>
            </button>
          </div>

          <div className="space-y-1 border-t border-default pt-2.5">
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                onExportPng();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] text-primary transition-colors"
            >
              <svg className="w-3.5 h-3.5 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              导出高清 PNG 图片
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                onExportJson();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] text-primary transition-colors"
            >
              <svg className="w-3.5 h-3.5 text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              导出画布文件 (.canvas.json)
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                onImportJson();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] text-primary transition-colors"
            >
              <svg className="w-3.5 h-3.5 text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              导入画布文件 (.json)
            </button>
          </div>
        </div>
      )}

      {/* Main Dock Pill */}
      <div
        className="surface-strong rounded-[15px] px-1.5 py-1 flex items-center gap-0.5"
        style={{ boxShadow: 'var(--shadow-lg)' }}
      >
        {/* Tool Modes: Pan (default left-drag) & Marquee Select */}
        <button
          type="button"
          onClick={() => onToolModeChange('pan')}
          className={`${dockBtn} ${
            toolMode === 'pan'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
          }`}
          title="拖动画布模式 (H · 默认左键直接拖移)"
          aria-label="拖动画布工具"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M7 11.5V6a1.5 1.5 0 013 0v4.5m0 0V5a1.5 1.5 0 013 0v5.5m0 0V6.5a1.5 1.5 0 013 0V12m0-2.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-2a6 6 0 01-5.16-2.94L4.2 13.7a1.5 1.5 0 012.56-1.56L7 12.5" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onToolModeChange('select')}
          className={`${dockBtn} ${
            toolMode === 'select'
              ? 'bg-[var(--accent)] text-white shadow-sm'
              : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
          }`}
          title="拉框多选工具 (V · 拖动模式下按住 Shift+左键也可拉框)"
          aria-label="框选工具"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4l7.07 17 2.51-7.39L21 11.07 4 4z" />
          </svg>
        </button>

        <div className="w-px h-5 bg-[var(--border-strong)] mx-1" />

        {/* Node creators */}
        <button
          type="button"
          onClick={() => onCreateNode('text')}
          className={`${dockBtn} text-primary hover:bg-[var(--surface-muted)]`}
          title="文本笔记卡片 (N)"
          aria-label="添加文本笔记"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('sticky')}
          className={`${dockBtn} hover:bg-[var(--surface-muted)]`}
          style={{ color: '#f59e0b' }}
          title="彩色灵感便签 (S)"
          aria-label="添加便签"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('image')}
          className={`${dockBtn} hover:bg-[var(--surface-muted)]`}
          style={{ color: '#0ea5e9' }}
          title="添加图片卡片 (I / 支持拖拽或粘贴)"
          aria-label="添加图片"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('link')}
          className={`${dockBtn} hover:bg-[var(--surface-muted)]`}
          style={{ color: '#10b981' }}
          title="添加网页书签链接 (L)"
          aria-label="添加链接"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('group')}
          className={`${dockBtn} text-secondary hover:bg-[var(--surface-muted)] hover:text-primary`}
          title="创建分组 Frame 容器 (F)"
          aria-label="创建分组"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h3l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
          </svg>
        </button>

        <div className="w-px h-5 bg-[var(--border-strong)] mx-1" />

        {/* AI Workflow Nodes */}
        <button
          type="button"
          onClick={() => onCreateNode('ai')}
          className={`${dockBtn} hover:bg-[var(--accent-soft)]`}
          style={{ color: '#8b5cf6' }}
          title="新建 AI 对话节点 (A · 支持上游连线上下文)"
          aria-label="新建 AI 对话节点"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('ai-image')}
          className={`${dockBtn} hover:bg-[var(--accent-soft)]`}
          style={{ color: 'var(--accent)' }}
          title="新建 AI 生图节点 (G · 支持多参考图与提示词连线)"
          aria-label="新建 AI 生图节点"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onCreateNode('ai-video')}
          className={`${dockBtn} hover:bg-[var(--accent-soft)]`}
          style={{ color: '#f43f5e' }}
          title="新建 AI 视频节点 (M · 支持文生/图生/首尾帧视频)"
          aria-label="新建 AI 视频节点"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onToggleAgentPanel}
          className={`${dockBtn} ${
            agentPanelOpen
              ? 'text-white shadow-sm'
              : 'text-secondary hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]'
          }`}
          style={agentPanelOpen ? { background: 'var(--accent-gradient)' } : undefined}
          title={agentPanelOpen ? '收起原生 Canvas Agent (Ctrl+J)' : '打开原生 Canvas Agent 编排工作流 (Ctrl+J)'}
          aria-label="切换原生 Canvas Agent"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </button>

        <div className="w-px h-5 bg-[var(--border-strong)] mx-1" />

        {/* Undo / Redo */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className={`${dockBtn} text-secondary hover:bg-[var(--surface-muted)] hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed`}
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a5 5 0 015 5v2M3 10l4-4m-4 4l4 4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          className={`${dockBtn} text-secondary hover:bg-[var(--surface-muted)] hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed`}
          title="重做 (Ctrl+Shift+Z)"
          aria-label="重做"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10H11a5 5 0 00-5 5v2m15-7l-4-4m4 4l-4 4" />
          </svg>
        </button>

        <div className="w-px h-5 bg-[var(--border-strong)] mx-1" />

        {/* Search / Templates / Settings */}
        <button
          type="button"
          onClick={onOpenPalette}
          className={`${dockBtn} text-secondary hover:bg-[var(--surface-muted)] hover:text-primary`}
          title="全局搜索与快捷指令 (Ctrl+K)"
          aria-label="全局搜索"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'templates' ? 'none' : 'templates'))}
          className={`${dockBtn} ${
            openMenu === 'templates'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
          }`}
          title="画布工作流模板"
          aria-label="模板库"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'settings' ? 'none' : 'settings'))}
          className={`${dockBtn} ${
            openMenu === 'settings'
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
          }`}
          title="画布选项与导出 (PNG / JSON)"
          aria-label="画布选项与导出"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
          </svg>
        </button>
      </div>
    </div>
  );
}
