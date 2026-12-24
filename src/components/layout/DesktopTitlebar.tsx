import { useEffect, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useAgentStore } from '../../store/agentStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useThemeStore } from '../../store/themeStore';
import { useUIStore } from '../../store/uiStore';
import { getDesktopAPI, isDesktopApp } from '../../utils/desktop';

interface DesktopTitlebarProps {
  onOpenPalette?: () => void;
}

export default function DesktopTitlebar({ onOpenPalette }: DesktopTitlebarProps) {
  const {
    appMode,
    sidebarCollapsed,
    enterCanvas,
    enterAgent,
    openSettings,
    toggleSidebar,
    pushToast,
  } = useUIStore();
  const { panelOpen: agentPanelOpen, togglePanel: toggleAgentPanel, isRunning: agentRunning } = useAgentStore();
  const { resolved, toggleTheme } = useThemeStore();
  const activeRelay = useSettingsStore((s) => s.relays.find((r) => r.id === s.activeRelayId));
  const { canvases, activeCanvasId, renameCanvas } = useCanvasStore();

  const activeCanvas = canvases.find((c) => c.id === activeCanvasId);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);

  const desktop = isDesktopApp();
  const isMac = getDesktopAPI()?.platform === 'darwin';

  useEffect(() => {
    const api = getDesktopAPI();
    if (!api) return;
    let active = true;
    void api.window.getState().then((st) => {
      if (active) setIsMaximized(st.isMaximized);
    });
    const unsubscribe = api.window.onStateChange((st) => {
      setIsMaximized(st.isMaximized);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const commitTitle = () => {
    if (activeCanvas && titleDraft.trim()) {
      renameCanvas(activeCanvas.id, titleDraft);
    }
    setEditingTitle(false);
  };

  const handleOpenDataDir = async () => {
    const api = getDesktopAPI();
    if (!api) return;
    const res = await api.storage.openDir();
    if (!res.ok) {
      pushToast(res.error || '无法打开本地目录', 'warning');
    }
  };

  return (
    <header
      className="titlebar-drag shrink-0 h-11 px-2.5 border-b border-default flex items-center justify-between gap-2 select-none relative z-30"
      style={{
        background: 'var(--surface-strong)',
        backdropFilter: 'blur(22px) saturate(1.5)',
      }}
      onDoubleClick={() => {
        if (desktop) void getDesktopAPI()?.window.toggleMaximize();
      }}
    >
      {/* Left: Canvas library toggle + Brand + Minimal 2-mode pill */}
      <div className={`titlebar-no-drag flex items-center gap-1.5 shrink-0 ${isMac ? 'pl-16' : ''}`}>
        {appMode === 'canvas' && (
          <button
            type="button"
            onClick={toggleSidebar}
            className={`w-7 h-7 rounded-[8px] flex items-center justify-center transition-colors ${
              !sidebarCollapsed
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
            }`}
            title={sidebarCollapsed ? '展开画布列表 (Ctrl+B)' : '收起画布列表 (Ctrl+B)'}
            aria-label="切换画布列表"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        )}

        <button
          type="button"
          onClick={enterAgent}
          className="flex items-center gap-2 px-1 rounded-[8px] hover:opacity-90 transition-opacity"
          title="回到 Agent 导航页"
        >
          <div
            className="w-6 h-6 rounded-[7px] flex items-center justify-center text-white shrink-0"
            style={{
              background: 'linear-gradient(135deg, var(--aurora-cyan), var(--aurora-teal), var(--aurora-violet))',
              boxShadow: '0 2px 10px rgba(99,102,241,0.35)',
            }}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 5a1 1 0 011-1h5v5H4V5zm10 0h5a1 1 0 011 1v5h-6V5zM4 14h6v6H5a1 1 0 01-1-1v-5zm10 0h6v5a1 1 0 01-1 1h-5v-6z" />
            </svg>
          </div>
          <span className="text-xs font-bold tracking-tight hidden sm:inline">
            <span className="gradient-text-shimmer">7702</span>
            <span className="font-medium ml-1 text-secondary">Studio</span>
          </span>
        </button>

        <div className="w-px h-4 bg-[var(--border-strong)] mx-0.5" />

        {/* Clean 2-tab switcher: Agent Hub | Infinite Canvas */}
        <div
          className="flex items-center gap-0.5 p-0.5 rounded-[9px]"
          style={{ background: 'var(--surface-muted)' }}
        >
          <button
            type="button"
            onClick={enterAgent}
            className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-all ${
              appMode === 'agent'
                ? 'surface-elevated text-primary shadow-sm'
                : 'text-secondary hover:text-primary'
            }`}
          >
            Agent 导航
          </button>
          <button
            type="button"
            onClick={enterCanvas}
            className={`px-2.5 py-1 rounded-[7px] text-[11px] font-semibold transition-all ${
              appMode === 'canvas'
                ? 'surface-elevated text-primary shadow-sm'
                : 'text-secondary hover:text-primary'
            }`}
          >
            无限画布
          </button>
        </div>
      </div>

      {/* Center: Canvas title + Ctrl+K Search trigger */}
      <div className="titlebar-no-drag flex items-center justify-center gap-2 min-w-0 flex-1 max-w-lg">
        {appMode === 'canvas' && activeCanvas && (
          <>
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                className="input px-2 py-0.5 text-xs font-semibold w-44 text-center"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTitleDraft(activeCanvas.title);
                  setEditingTitle(true);
                }}
                className="flex items-center gap-1.5 px-2 py-1 rounded-[8px] hover:bg-[var(--surface-muted)] transition-colors min-w-0 max-w-[200px]"
                title="点击重命名画布"
              >
                <span className="text-xs font-semibold text-primary truncate">{activeCanvas.title}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--surface-muted)] text-tertiary shrink-0">
                  {activeCanvas.nodes.length}
                </span>
              </button>
            )}

            {onOpenPalette && (
              <button
                type="button"
                onClick={onOpenPalette}
                className="hidden lg:flex items-center gap-2 h-7 px-2.5 rounded-[8px] border border-default bg-[var(--bg-subtle)] hover:border-[var(--border-accent)] text-[11px] text-tertiary hover:text-primary transition-colors"
                title="全局搜索画布节点或执行指令 (Ctrl+K)"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <span>搜索 / 命令</span>
                <kbd className="px-1 rounded text-[9px] font-semibold border border-default">Ctrl+K</kbd>
              </button>
            )}
          </>
        )}
      </div>

      {/* Right: Canvas Agent toggle + Relay status + Theme + Settings + Native controls */}
      <div className="titlebar-no-drag flex items-center gap-1 shrink-0">
        {appMode === 'canvas' && (
          <button
            type="button"
            onClick={toggleAgentPanel}
            className={`h-7 px-2.5 rounded-[8px] flex items-center gap-1.5 text-[11px] font-semibold transition-all ${
              agentPanelOpen
                ? 'text-white shadow-sm'
                : 'border border-default bg-[var(--bg-subtle)] text-secondary hover:text-primary hover:border-[var(--border-accent)]'
            }`}
            style={agentPanelOpen ? { background: 'var(--accent-gradient)' } : undefined}
            title="打开/收起原生 Canvas Agent 面板 (Ctrl+J)"
          >
            <svg className={`w-3.5 h-3.5 ${agentRunning ? 'animate-pulse' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <span>Agent</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => openSettings('api')}
          className="hidden sm:inline-flex chip hover:surface-hover max-w-[135px]"
          title="管理 API 中转站与模型"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: activeRelay ? 'var(--success)' : 'var(--warning)' }}
          />
          <span className="truncate">{activeRelay ? activeRelay.name : '配置 API'}</span>
        </button>

        {desktop && (
          <button
            type="button"
            onClick={() => void handleOpenDataDir()}
            className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
            title="打开本地数据目录"
            aria-label="打开本地数据目录"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
            </svg>
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
          title={resolved === 'dark' ? '切换到亮色主题' : '切换到暗色主题'}
          aria-label="切换主题"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {resolved === 'dark' ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
            )}
          </svg>
        </button>

        <button
          type="button"
          onClick={() => openSettings('general')}
          className="w-7 h-7 rounded-[8px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
          title="应用总设置 (Ctrl+,)"
          aria-label="打开应用设置"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>

        {desktop && !isMac && (
          <>
            <div className="w-px h-4 bg-[var(--border-strong)] mx-1" />
            <button
              type="button"
              onClick={() => void getDesktopAPI()?.window.minimize()}
              className="w-8 h-7 rounded-[7px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
              title="最小化"
              aria-label="最小化窗口"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth={2} d="M6 12h12" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => void getDesktopAPI()?.window.toggleMaximize()}
              className="w-8 h-7 rounded-[7px] flex items-center justify-center text-secondary hover:bg-[var(--surface-muted)] hover:text-primary transition-colors"
              title={isMaximized ? '还原窗口' : '最大化'}
              aria-label={isMaximized ? '还原窗口' : '最大化窗口'}
            >
              {isMaximized ? (
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 8V5h11v11h-3M5 8h11v11H5V8z" />
                </svg>
              ) : (
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="5" y="5" width="14" height="14" rx="1.5" strokeWidth={2} />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={() => void getDesktopAPI()?.window.close()}
              className="w-8 h-7 rounded-[7px] flex items-center justify-center text-secondary hover:bg-[#ef4444] hover:text-white transition-colors"
              title="关闭"
              aria-label="关闭窗口"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </>
        )}
      </div>
    </header>
  );
}
