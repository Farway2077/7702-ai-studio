import { useEffect, useMemo, useRef, useState } from 'react';
import type { Canvas, CanvasNode, CanvasNodeType } from '../../types';
import { getNodeTypeLabel } from './nodeTheme';
import { CANVAS_TEMPLATES } from '../../config/canvasTemplates';
import { isDesktopApp } from '../../utils/desktop';

interface PaletteItem {
  id: string;
  category: 'node' | 'canvas' | 'action' | 'template';
  title: string;
  subtitle: string;
  badge?: string;
  run: () => void;
}

interface CanvasCommandPaletteProps {
  open: boolean;
  canvases: Canvas[];
  activeCanvas: Canvas;
  onClose: () => void;
  onFocusNode: (node: CanvasNode) => void;
  onSwitchCanvas: (canvasId: string) => void;
  onCreateNode: (type: CanvasNodeType) => void;
  onFitView: () => void;
  onTidyAll: () => void;
  onApplyTemplate: (templateId: string) => void;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenDataDir?: () => void;
}

export default function CanvasCommandPalette(props: CanvasCommandPaletteProps) {
  if (!props.open) return null;
  return <CanvasCommandPaletteDialog {...props} />;
}

function CanvasCommandPaletteDialog({
  canvases,
  activeCanvas,
  onClose,
  onFocusNode,
  onSwitchCanvas,
  onCreateNode,
  onFitView,
  onTidyAll,
  onApplyTemplate,
  onExportPng,
  onExportJson,
  onImportJson,
  onToggleTheme,
  onOpenSettings,
  onOpenDataDir,
}: CanvasCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 10);
    return () => clearTimeout(id);
  }, []);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    // 1. Current canvas nodes (for instant fly-to!)
    for (const node of activeCanvas.nodes) {
      const label = node.title || getNodeTypeLabel(node.type);
      const snippet = (node.content || node.aiPrompt || node.url || '').replace(/\s+/g, ' ').slice(0, 68);
      list.push({
        id: `node:${node.id}`,
        category: 'node',
        title: label,
        subtitle: snippet || '定位到此节点',
        badge: getNodeTypeLabel(node.type),
        run: () => onFocusNode(node),
      });
    }

    // 2. Quick Actions
    const actions: Omit<PaletteItem, 'category'>[] = [
      { id: 'act:fit', title: '适应全部内容到视野', subtitle: '弹簧缩放至全览视图 (Ctrl+0)', badge: '视图', run: onFitView },
      { id: 'act:tidy', title: '一键整理全部卡片排版', subtitle: '自动网格对齐所有非分组卡片', badge: '排版', run: onTidyAll },
      { id: 'act:ai', title: '新建 AI 对话节点', subtitle: '支持上游连线上下文与派生分支', badge: '新建', run: () => onCreateNode('ai') },
      { id: 'act:ai-img', title: '新建 AI 生图节点', subtitle: '支持多参考图与提示词连线', badge: '新建', run: () => onCreateNode('ai-image') },
      { id: 'act:ai-vid', title: '新建 AI 视频节点', subtitle: '文生视频 / 图生视频 / 首尾帧', badge: '新建', run: () => onCreateNode('ai-video') },
      { id: 'act:text', title: '新建 Markdown 笔记卡片', subtitle: '双击编辑文本内容', badge: '新建', run: () => onCreateNode('text') },
      { id: 'act:sticky', title: '新建彩色灵感便签', subtitle: '快速记录碎片想法', badge: '新建', run: () => onCreateNode('sticky') },
      { id: 'act:group', title: '新建分组 Frame 容器', subtitle: '框选或拖拽内部卡片协同移动', badge: '新建', run: () => onCreateNode('group') },
      { id: 'act:png', title: '导出高清 PNG 图片', subtitle: '将整个画布渲染为高清图像保存', badge: '导出', run: onExportPng },
      { id: 'act:json', title: '导出画布文件 (.canvas.json)', subtitle: '保存可迁移的完整画布数据', badge: '导出', run: onExportJson },
      { id: 'act:import', title: '导入画布文件 (.json)', subtitle: '从本地打开导出的画布文件', badge: '导入', run: onImportJson },
      { id: 'act:theme', title: '切换亮色 / 暗色主题', subtitle: '即时切换全局视觉风格', badge: '外观', run: onToggleTheme },
      { id: 'act:settings', title: '打开应用总设置 (Ctrl+,)', subtitle: '外观、画布清晰度、原生 Agent、API 服务与数据备份', badge: '设置', run: onOpenSettings },
    ];
    if (isDesktopApp() && onOpenDataDir) {
      actions.push({
        id: 'act:data-dir',
        title: '打开本地数据存储目录',
        subtitle: '在文件管理器中查看桌面端持久化目录',
        badge: '桌面',
        run: onOpenDataDir,
      });
    }
    for (const act of actions) {
      list.push({ ...act, category: 'action' });
    }

    // 3. Templates
    for (const tpl of CANVAS_TEMPLATES) {
      list.push({
        id: `tpl:${tpl.id}`,
        category: 'template',
        title: `模板 · ${tpl.name}`,
        subtitle: tpl.description,
        badge: tpl.badge,
        run: () => onApplyTemplate(tpl.id),
      });
    }

    // 4. Other canvases
    for (const cv of canvases) {
      if (cv.id === activeCanvas.id) continue;
      list.push({
        id: `cv:${cv.id}`,
        category: 'canvas',
        title: cv.title,
        subtitle: `${cv.nodes.length} 个卡片 · 切换到此画布`,
        badge: '画布',
        run: () => onSwitchCanvas(cv.id),
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, 14);
    return list
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          (item.badge && item.badge.toLowerCase().includes(q)),
      )
      .slice(0, 18);
  }, [
    activeCanvas,
    canvases,
    onApplyTemplate,
    onCreateNode,
    onExportJson,
    onExportPng,
    onFitView,
    onFocusNode,
    onImportJson,
    onOpenDataDir,
    onOpenSettings,
    onSwitchCanvas,
    onTidyAll,
    onToggleTheme,
    query,
  ]);

  const clampedIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  const execute = (item?: PaletteItem) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="canvas-ui fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 animate-fade-in"
      style={{ background: 'rgba(6, 8, 18, 0.45)', backdropFilter: 'blur(6px)' }}
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-xl surface-elevated rounded-[18px] overflow-hidden animate-scale-in"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索与命令面板"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-default">
          <svg className="w-4 h-4 text-[var(--accent)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(items[clampedIndex]);
              }
            }}
            placeholder="搜索画布节点并飞跃定位、切换画布、新建卡片或执行命令…"
            className="flex-1 bg-transparent outline-none text-sm text-primary placeholder:text-tertiary"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-semibold text-tertiary rounded border border-default">
            ESC
          </kbd>
        </div>

        <div className="max-h-[54vh] overflow-y-auto p-2 space-y-0.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-tertiary">
              没有找到匹配「{query}」的节点或指令
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[11px] text-left transition-colors ${
                    selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-semibold truncate ${selected ? 'text-[var(--accent)]' : 'text-primary'}`}>
                      {item.title}
                    </div>
                    <div className="text-[11px] text-tertiary truncate mt-0.5">
                      {item.subtitle}
                    </div>
                  </div>
                  {item.badge && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                        item.category === 'node'
                          ? 'bg-[var(--surface-muted)] text-secondary'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-default flex items-center justify-between text-[10px] text-tertiary">
          <span>↑↓ 选择 · Enter 飞跃 / 执行</span>
          <span>Ctrl+K 随时唤出</span>
        </div>
      </div>
    </div>
  );
}
