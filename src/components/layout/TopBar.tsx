import { useThemeStore } from '../../store/themeStore';

interface TopBarProps {
  activeTab: 'chat' | 'video';
  onTabChange: (tab: 'chat' | 'video') => void;
  onOpenSettings: () => void;
}

export default function TopBar({ activeTab, onTabChange, onOpenSettings }: TopBarProps) {
  const { resolved, toggleTheme } = useThemeStore();

  return (
    <header
      className="h-14 flex items-center px-4 shrink-0 relative z-20 mx-3 mt-3 rounded-2xl"
      style={{
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(40px) saturate(160%)',
        WebkitBackdropFilter: 'blur(40px) saturate(160%)',
        border: '1px solid var(--glass-border)',
        boxShadow: '0 2px 16px rgba(0,0,0,0.15)',
      }}
    >
      {/* Inner top light reflection */}
      <div
        className="absolute top-0 left-4 right-4 h-px pointer-events-none"
        style={{
          background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.15) 25%, rgba(255,255,255,0.25) 50%, rgba(255,255,255,0.15) 75%, transparent 100%)',
        }}
      />

      {/* ── Brand ── */}
        <div className="flex items-center gap-2.5 mr-5">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center relative animate-neon-pulse"
          style={{
            background: 'linear-gradient(135deg, var(--aurora-cyan), var(--aurora-teal), var(--aurora-violet))',
            boxShadow: '0 0 18px rgba(99,102,241,0.35), inset 0 1px 0 rgba(255,255,255,0.25)',
          }}
        >
          <svg className="w-[20px] h-[20px] text-white relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <span className="text-base font-bold tracking-tight leading-none">
          <span className="gradient-text-shimmer">7702</span>
          <span className="font-light ml-1" style={{ color: 'var(--text-tertiary)' }}>画布</span>
        </span>
      </div>

      {/* ── Tab switcher — glass pill ── */}
      <div
        className="flex gap-0.5 p-1 rounded-xl relative"
        style={{
          background: 'var(--glass-bg-light)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid var(--glass-border)',
        }}
      >
        {/* Sliding active indicator */}
        <div
          className="absolute top-1 bottom-1 rounded-lg transition-all duration-300"
          style={{
            width: 'calc(50% - 4px)',
            left: activeTab === 'chat' ? '4px' : 'calc(50% + 2px)',
            background: 'var(--glass-bg-active)',
            boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
            border: '1px solid var(--glass-border-strong)',
            transitionTimingFunction: 'var(--spring-out)',
          }}
        />
        <button
          onClick={() => onTabChange('chat')}
          className="relative z-10 px-4 py-1.5 text-sm font-medium rounded-lg flex items-center gap-1.5 transition-colors duration-200"
          style={{ color: activeTab === 'chat' ? 'var(--aurora-cyan)' : 'var(--text-tertiary)' }}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
          对话
        </button>
        <button
          onClick={() => onTabChange('video')}
          className="relative z-10 px-4 py-1.5 text-sm font-medium rounded-lg flex items-center gap-1.5 transition-colors duration-200"
          style={{ color: activeTab === 'video' ? 'var(--aurora-violet)' : 'var(--text-tertiary)' }}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
          </svg>
          视频
        </button>
      </div>

      {/* ── Spacer ── */}
      <div className="flex-1" />

      {/* ── Right actions ── */}
      <div className="flex items-center gap-1.5">
        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 relative glow-hover"
          style={{
            background: 'var(--glass-bg-light)',
            border: '1px solid var(--glass-border)',
          }}
          title={resolved === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
        >
          <div className="relative w-[18px] h-[18px]">
            {/* Sun icon */}
            <svg
              className="absolute inset-0 w-[18px] h-[18px] transition-all duration-500"
              style={{
                opacity: resolved === 'dark' ? 0 : 1,
                transform: resolved === 'dark' ? 'rotate(90deg) scale(0.5)' : 'rotate(0deg) scale(1)',
                color: '#f59e0b',
                transitionTimingFunction: 'var(--spring-out)',
              }}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
            {/* Moon icon */}
            <svg
              className="absolute inset-0 w-[18px] h-[18px] transition-all duration-500"
              style={{
                opacity: resolved === 'dark' ? 1 : 0,
                transform: resolved === 'dark' ? 'rotate(0deg) scale(1)' : 'rotate(-90deg) scale(0.5)',
                color: '#22d3ee',
                transitionTimingFunction: 'var(--spring-out)',
              }}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            </svg>
          </div>
        </button>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          className="w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 group glow-hover"
          style={{
            background: 'var(--glass-bg-light)',
            border: '1px solid var(--glass-border)',
          }}
          title="设置"
        >
          <svg
            className="w-[18px] h-[18px] group-hover:rotate-90 transition-all"
            style={{
              color: 'var(--text-secondary)',
              transition: 'transform 0.4s var(--spring-bounce), color 0.2s ease',
            }}
            fill="none" stroke="currentColor" viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>
      </div>
    </header>
  );
}
