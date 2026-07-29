import { useUIStore } from '../../store/uiStore';
import { useThemeStore } from '../../store/themeStore';
import AmbientBackground from '../effects/AmbientBackground';
import ParticleField from '../effects/ParticleField';
import type { ReactNode } from 'react';

interface ModeCardProps {
  title: string;
  desc: string;
  icon: ReactNode;
  onClick: () => void;
  delay?: number;
}

function ModeCard({ title, desc, icon, onClick, delay = 0 }: ModeCardProps) {
  return (
    <button
      onClick={onClick}
      className="mode-card group relative flex-1 min-w-[280px] max-w-[420px] aspect-[5/6] sm:aspect-[4/5] rounded-[var(--radius-xl)] overflow-hidden text-left animate-fade-in-up surface-strong hover:surface-hover"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="relative h-full flex flex-col items-center justify-center gap-6 p-10">
        <div
          className="w-16 h-16 rounded-[var(--radius-lg)] flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3"
          style={{
            background: 'var(--accent-gradient)',
            color: '#fff',
            boxShadow: 'var(--shadow-glow), inset 0 1px 0 rgba(255,255,255,0.28)',
          }}
        >
          {icon}
        </div>

        <div className="text-center flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight text-primary transition-colors duration-200 group-hover:text-[var(--accent)]">
            {title}
          </h2>
          <p className="text-sm text-secondary leading-relaxed max-w-[16rem]">{desc}</p>
        </div>

        <div
          className="flex items-center gap-1.5 text-xs font-medium text-secondary transition-all duration-200 group-hover:text-[var(--accent)]"
        >
          进入
          <svg className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
        </div>
      </div>
    </button>
  );
}

export default function ModeSelect() {
  const { enterChat, enterCanvas } = useUIStore();
  const { resolved, toggleTheme } = useThemeStore();

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col" style={{ background: 'var(--bg-gradient)' }}>
      <AmbientBackground />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ zIndex: 1, opacity: resolved === 'dark' ? 0.9 : 0.45 }}
      >
        <ParticleField />
      </div>

      {/* top-right controls */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors surface-strong hover:surface-hover"
          title={resolved === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
        >
          <svg className="w-4 h-4 text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {resolved === 'dark' ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
            )}
          </svg>
        </button>
      </div>

      {/* brand */}
      <div className="relative z-10 pt-20 pb-6 flex flex-col items-center animate-fade-in">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center text-white mb-4 relative animate-float"
          style={{
            background: 'linear-gradient(135deg, var(--aurora-cyan), var(--aurora-teal), var(--aurora-violet))',
            boxShadow: '0 0 28px rgba(99,102,241,0.4), inset 0 1px 0 rgba(255,255,255,0.25)',
          }}
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <span className="text-4xl font-extrabold tracking-tight leading-none">
          <span className="gradient-text-shimmer brand-hero">7702</span>
          <span className="font-light ml-2" style={{ color: 'var(--text-tertiary)' }}>画布</span>
        </span>
        <p className="text-sm text-tertiary mt-4">选择一个创作模式开始</p>
      </div>

      {/* mode cards */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-6 pb-20">
        <div className="flex flex-col sm:flex-row items-stretch justify-center gap-5 w-full max-w-4xl">
          <ModeCard
            title="对话模式"
            desc="与 AI 自由对话，支持对话生图和生视频，灵感即问即得。"
            onClick={() => enterChat('image')}
            delay={60}
            icon={
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            }
          />
          <ModeCard
            title="画布模式"
            desc="无限空间自由排布想法、图片、链接与 AI 灵感，构建思维网络。"
            onClick={() => enterCanvas()}
            delay={140}
            icon={
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
              </svg>
            }
          />
        </div>
      </div>
    </div>
  );
}
