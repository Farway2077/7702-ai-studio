import { lazy, Suspense, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import Sidebar from './Sidebar';
import ChatWindow from '../chat/ChatWindow';
import ChatInput from '../chat/ChatInput';
import VideoGenPanel from '../video/VideoGenPanel';
import CanvasPanel from '../canvas/CanvasPanel';
import AmbientBackground from '../effects/AmbientBackground';

const SettingsModal = lazy(() => import('../settings/SettingsModal'));

export default function MainLayout() {
  const { appMode, chatView, setChatView, goHome } = useUIStore();
  const { resolved, toggleTheme } = useThemeStore();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const modeTitle = appMode === 'chat' ? '对话模式' : '画布模式';

  return (
    <div className="flex h-screen relative overflow-hidden" style={{ background: 'var(--bg-gradient)' }}>
      <AmbientBackground />
      <Sidebar />

      <main className="flex-1 flex flex-col min-w-0 relative z-10 p-3 pl-0">
        {/* Top bar */}
        <header
          className="shrink-0 h-11 mb-3 flex items-center gap-2.5 px-3 rounded-[var(--radius-md)] relative animate-fade-in surface-strong"
        >
          <button
            onClick={goHome}
            className="flex items-center gap-1.5 px-2 h-7 rounded-md surface-muted hover:surface-hover transition-colors text-xs font-medium text-secondary"
            title="返回主页"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            主页
          </button>

          <div className="w-px h-4 bg-[var(--border)]" />

          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-primary tracking-tight">{modeTitle}</span>
          </div>

          {/* chat sub-switcher */}
          {appMode === 'chat' && (
            <div
              className="flex gap-0.5 p-0.5 rounded-md relative ml-1"
              style={{ background: 'var(--surface-muted)' }}
            >
              <div
                className="absolute top-0.5 bottom-0.5 rounded surface-strong transition-all duration-200"
                style={{
                  width: 'calc(50% - 2px)',
                  left: chatView === 'image' ? '2px' : 'calc(50% + 1px)',
                  transitionTimingFunction: 'var(--smooth)',
                }}
              />
              <button
                onClick={() => setChatView('image')}
                className="relative z-10 px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-colors duration-200"
                style={{ color: chatView === 'image' ? 'var(--text)' : 'var(--text-tertiary)' }}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                对话生图
              </button>
              <button
                onClick={() => setChatView('video')}
                className="relative z-10 px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-colors duration-200"
                style={{ color: chatView === 'video' ? 'var(--text)' : 'var(--text-tertiary)' }}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                生视频
              </button>
            </div>
          )}

          <div className="flex-1" />

          {/* right controls */}
          <button
            onClick={toggleTheme}
            className="w-8 h-8 rounded-md flex items-center justify-center transition-colors surface-muted hover:surface-hover text-secondary"
            title={resolved === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {resolved === 'dark' ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              )}
            </svg>
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            className="w-8 h-8 rounded-md flex items-center justify-center transition-colors surface-muted hover:surface-hover text-secondary"
            title="设置"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </header>

        <div className="flex-1 flex flex-col min-h-0 surface-strong rounded-[var(--radius-lg)] overflow-hidden">
          {appMode === 'canvas' ? (
            <CanvasPanel />
          ) : chatView === 'video' ? (
            <VideoGenPanel />
          ) : (
            <div className="h-full flex flex-col animate-fade-in">
              <ChatWindow />
              <ChatInput />
            </div>
          )}
        </div>
      </main>

      {settingsOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center" role="status">
              <span className="surface-elevated rounded-[var(--radius-md)] px-4 py-3 text-sm text-secondary">
                正在加载设置…
              </span>
            </div>
          }
        >
          <SettingsModal open onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
