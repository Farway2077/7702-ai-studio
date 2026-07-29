import { useState, type ReactNode } from 'react';
import { useChatStore } from '../../store/chatStore';
import { useCanvasStore } from '../../store/canvasStore';
import { useUIStore, type AppMode } from '../../store/uiStore';

export default function Sidebar() {
  const {
    conversations,
    activeConversationId,
    setActiveConversation,
    newConversation,
    deleteConversation,
  } = useChatStore();

  const {
    canvases,
    activeCanvasId,
    setActiveCanvas,
    newCanvas,
    deleteCanvas,
    renameCanvas,
  } = useCanvasStore();

  const { appMode, enterChat, enterCanvas } = useUIStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  const switchMode = (mode: AppMode) => {
    if (mode === 'chat') enterChat();
    else enterCanvas();
    setMobileOpen(false);
  };

  const handleNewChat = () => {
    newConversation();
    if (appMode !== 'chat') enterChat();
  };

  const handleNewCanvas = () => {
    newCanvas();
    if (appMode !== 'canvas') enterCanvas();
  };

  const handleSelectConversation = (id: string) => {
    setActiveConversation(id);
    if (appMode !== 'chat') enterChat();
    setMobileOpen(false);
  };

  const handleSelectCanvas = (id: string) => {
    setActiveCanvas(id);
    if (appMode !== 'canvas') enterCanvas();
    setMobileOpen(false);
  };

  const modeBtn = (mode: AppMode, label: string, icon: ReactNode) => {
    const isActive = appMode === mode;
    return (
      <button
        onClick={() => switchMode(mode)}
        className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-md text-sm font-medium transition-colors duration-150 ${
          isActive
            ? 'surface-muted text-primary'
            : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
        }`}
      >
        <span style={{ color: isActive ? 'var(--accent)' : 'var(--text-tertiary)' }}>{icon}</span>
        {label}
      </button>
    );
  };

  return (
    <>
       <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="lg:hidden fixed top-3 left-3 z-50 p-2.5 surface-strong rounded-lg"
        aria-label="切换侧边栏"
      >
        <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mobileOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
        </svg>
      </button>

      <aside
        className={`${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 fixed lg:relative inset-y-0 left-0 z-40 w-[260px] flex flex-col p-3 gap-3 transition-transform duration-300 lg:duration-0`}
      >
        {/* Brand */}
        <div className="surface-strong rounded-[var(--radius-md)] p-3">
          <div className="flex items-center gap-2.5 px-1">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center text-white relative"
              style={{
                background: 'linear-gradient(135deg, var(--aurora-cyan), var(--aurora-teal), var(--aurora-violet))',
                boxShadow: '0 0 14px rgba(99,102,241,0.3), inset 0 1px 0 rgba(255,255,255,0.2)',
              }}
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
            <div className="flex flex-col">
              <span className="text-base font-bold tracking-tight leading-none">
                <span className="gradient-text-shimmer">7702</span>
                <span className="font-light ml-1" style={{ color: 'var(--text-tertiary)' }}>画布</span>
              </span>
              <span className="text-[10px] text-tertiary mt-1">多模型创作工作台</span>
            </div>
          </div>
        </div>

        {/* Mode switcher + contextual new button */}
        <div className="surface-strong rounded-[var(--radius-md)] p-2 flex flex-col gap-1">
          <div className="px-1 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-tertiary">
            切换模式
          </div>
          {modeBtn('chat', '对话模式', (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          ))}
          {modeBtn('canvas', '画布模式', (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
            </svg>
          ))}

          <div className="h-px bg-[var(--border)] my-1" />

          {appMode === 'chat' ? (
            <button onClick={handleNewChat} className="btn btn-primary w-full justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              新对话
            </button>
          ) : (
            <button onClick={handleNewCanvas} className="btn btn-primary w-full justify-center">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              新画布
            </button>
          )}
        </div>

        {/* History / Canvas list */}
        <div className="flex-1 min-h-0 flex flex-col surface-strong rounded-[var(--radius-md)] overflow-hidden">
          <div className="px-3 py-2.5 border-b border-default flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
              {appMode === 'chat' ? '对话历史' : '画布历史'}
            </span>
            <span className="text-[11px] text-tertiary">
              {appMode === 'chat' ? conversations.length : canvases.length}
            </span>
          </div>

          {appMode === 'chat' ? (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.map((conv) => {
                const isActive = activeConversationId === conv.id;
                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`group flex items-center gap-2.5 px-3 py-2 rounded-md cursor-pointer text-sm transition-colors duration-150 ${
                      isActive
                        ? 'surface-muted text-primary'
                        : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
                    }`}
                  >
                    <svg className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--accent)]' : 'text-tertiary'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                    <span className="flex-1 truncate font-medium">{conv.title}</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteConversation(conv.id); }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded transition-colors hover:text-error"
                      title="删除对话"
                    >
                      <svg className="w-3.5 h-3.5 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                );
              })}
              {conversations.length === 0 && (
                <div className="text-center py-10 px-4">
                  <div className="w-10 h-10 mx-auto mb-3 rounded-md surface-muted flex items-center justify-center">
                    <svg className="w-5 h-5 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  </div>
                  <p className="text-xs text-tertiary">暂无对话</p>
                  <p className="text-[10px] text-tertiary mt-1">点击上方开始新对话</p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {canvases.map((cv) => {
                const isActive = activeCanvasId === cv.id;
                return (
                  <div
                    key={cv.id}
                    onClick={() => handleSelectCanvas(cv.id)}
                    className={`group flex items-center gap-2.5 px-3 py-2 rounded-md cursor-pointer text-sm transition-colors duration-150 ${
                      isActive
                        ? 'surface-muted text-primary'
                        : 'text-secondary hover:bg-[var(--surface-muted)] hover:text-primary'
                    }`}
                  >
                    <svg className={`w-4 h-4 shrink-0 ${isActive ? 'text-[var(--accent)]' : 'text-tertiary'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
                    </svg>
                    <span className="flex-1 truncate font-medium">{cv.title}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = window.prompt('重命名画布', cv.title);
                        if (next !== null) renameCanvas(cv.id, next);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded transition-colors hover:text-[var(--accent)]"
                      title="重命名"
                    >
                      <svg className="w-3.5 h-3.5 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteCanvas(cv.id); }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded transition-colors hover:text-error"
                      title="删除画布"
                    >
                      <svg className="w-3.5 h-3.5 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                );
              })}
              {canvases.length === 0 && (
                <div className="text-center py-10 px-4">
                  <div className="w-10 h-10 mx-auto mb-3 rounded-md surface-muted flex items-center justify-center">
                    <svg className="w-5 h-5 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
                    </svg>
                  </div>
                  <p className="text-xs text-tertiary">暂无画布</p>
                  <p className="text-[10px] text-tertiary mt-1">点击上方创建新画布</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer links */}
        <div className="flex items-center justify-between gap-2 px-1">
          <a
            href="https://youmind.com/zh-CN/gpt-image-2-prompts"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-[11px] text-tertiary hover:text-[var(--accent)] transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
            提示词推荐
          </a>
          <a
            href="https://space.bilibili.com/359683502"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-[11px] text-tertiary hover:text-[#00A1D6] transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96H6.667c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96h-2.666c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373z" />
            </svg>
            Farway2077
          </a>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-30 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.3)' }}
          onClick={() => setMobileOpen(false)}
        />
      )}
    </>
  );
}