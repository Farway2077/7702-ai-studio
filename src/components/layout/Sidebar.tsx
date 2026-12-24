import { useMemo, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useUIStore } from '../../store/uiStore';
import { CANVAS_TEMPLATES } from '../../config/canvasTemplates';
import { importCanvasFromJson } from '../../utils/canvasExport';
import { getDesktopAPI, isDesktopApp } from '../../utils/desktop';

export default function Sidebar() {
  const {
    canvases,
    activeCanvasId,
    setActiveCanvas,
    newCanvas,
    createCanvasFromTemplate,
    duplicateCanvas,
    importCanvas,
    deleteCanvas,
    renameCanvas,
  } = useCanvasStore();

  const { sidebarCollapsed, setSidebarCollapsed, pushToast } = useUIStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);

  const handleImportCanvas = async () => {
    try {
      const parsed = await importCanvasFromJson();
      if (!parsed) return;
      importCanvas(parsed);
      pushToast(`已导入画布「${parsed.title || '导入画布'}」`, 'success');
    } catch (e) {
      pushToast(e instanceof Error ? e.message : '导入画布失败', 'error');
    }
  };

  const startRename = (id: string, currentTitle: string) => {
    setRenamingId(id);
    setRenameDraft(currentTitle);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) renameCanvas(id, trimmed);
    setRenamingId(null);
  };

  const filteredCanvases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return canvases;
    return canvases.filter((c) => c.title.toLowerCase().includes(q));
  }, [canvases, searchQuery]);

  const desktop = isDesktopApp();

  return (
    <aside
      className={`shrink-0 flex flex-col border-r border-default transition-all duration-250 ease-out overflow-hidden relative z-20 ${
        sidebarCollapsed
          ? 'w-0 opacity-0 border-r-0 pointer-events-none'
          : 'w-[232px] opacity-100'
      }`}
      style={{
        background: 'var(--surface-strong)',
        backdropFilter: 'blur(20px) saturate(1.4)',
      }}
    >
      <div className="w-[232px] h-full flex flex-col p-2.5 gap-2.5">
        {/* New / Templates / Import */}
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => newCanvas()}
              className="btn btn-primary flex-1 py-1.5 text-xs"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              新建画布
            </button>
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              className={`px-2.5 rounded-[10px] border text-xs font-medium transition-colors ${
                showTemplates
                  ? 'border-[var(--border-accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-default text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
              }`}
              title="从预设模板创建"
            >
              模板
            </button>
          </div>

          {showTemplates && (
            <div className="rounded-[12px] p-1.5 border border-default bg-[var(--bg-subtle)] space-y-1 animate-fade-in">
              {CANVAS_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    createCanvasFromTemplate(tpl.id);
                    setShowTemplates(false);
                    pushToast(`已创建「${tpl.name}」`, 'success', 1800);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-[8px] hover:bg-[var(--surface-muted)] transition-colors"
                >
                  <div className="text-[11px] font-semibold text-primary truncate">{tpl.name}</div>
                  <div className="text-[10px] text-tertiary truncate">{tpl.badge}</div>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setShowTemplates(false);
                  void handleImportCanvas();
                }}
                className="w-full text-left px-2 py-1.5 rounded-[8px] text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
              >
                + 导入 .canvas.json 文件
              </button>
            </div>
          )}
        </div>

        {/* Canvas list */}
        <div className="flex-1 min-h-0 flex flex-col rounded-[12px] border border-default bg-[var(--bg-subtle)] overflow-hidden">
          <div className="px-3 py-2 border-b border-default flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-tertiary">
              我的画布
            </span>
            <span className="text-[10px] text-tertiary tabular-nums">{canvases.length}</span>
          </div>

          {canvases.length > 4 && (
            <div className="px-2 pt-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="筛选画布…"
                className="input px-2.5 py-1 text-xs"
              />
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {filteredCanvases.map((cv) => {
              const isActive = activeCanvasId === cv.id;
              const isRenaming = renamingId === cv.id;
              return (
                <div
                  key={cv.id}
                  onClick={() => !isRenaming && setActiveCanvas(cv.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startRename(cv.id, cv.title);
                  }}
                  className={`group flex items-center gap-2 px-2.5 py-2 rounded-[9px] cursor-pointer text-xs transition-all duration-150 ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-primary'
                      : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: isActive ? 'var(--accent)' : 'var(--border-strong)' }}
                  />
                  {isRenaming ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => commitRename(cv.id)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Enter') commitRename(cv.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="input flex-1 min-w-0 px-1.5 py-0.5 text-xs"
                    />
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <div className="truncate font-medium">{cv.title}</div>
                        <div className="text-[10px] text-tertiary">{cv.nodes.length} 个节点</div>
                      </div>
                      <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateCanvas(cv.id);
                            pushToast('已复制画布副本', 'success', 1600);
                          }}
                          className="p-1 rounded hover:text-[var(--accent)]"
                          title="复制画布"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startRename(cv.id, cv.title);
                          }}
                          className="p-1 rounded hover:text-[var(--accent)]"
                          title="重命名"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteCanvas(cv.id);
                          }}
                          className="p-1 rounded hover:text-error"
                          title="删除画布"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
            {filteredCanvases.length === 0 && (
              <div className="text-center py-8 px-3 text-xs text-tertiary">
                {searchQuery ? '无匹配画布' : '暂无画布'}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-tertiary">
          {desktop ? (
            <button
              type="button"
              onClick={() => void getDesktopAPI()?.storage.openDir()}
              className="flex items-center gap-1.5 hover:text-[var(--accent)] transition-colors truncate"
              title="所有画布与高清图片无损保存在本地磁盘"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] shrink-0" />
              <span className="truncate">本地磁盘存储</span>
            </button>
          ) : (
            <span className="text-[10px]">本地存储</span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            className="text-[10px] hover:text-primary transition-colors shrink-0"
            title="收起 (Ctrl+B)"
          >
            收起
          </button>
        </div>
      </div>
    </aside>
  );
}
