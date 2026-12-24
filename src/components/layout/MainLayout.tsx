import { lazy, Suspense, useEffect, useState } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useAgentStore } from '../../store/agentStore';
import { useAppPreferencesStore } from '../../store/appPreferencesStore';
import DesktopTitlebar from './DesktopTitlebar';
import Sidebar from './Sidebar';
import AmbientBackground from '../effects/AmbientBackground';
import AgentHub from '../agent/AgentHub';

const CanvasPanel = lazy(() => import('../canvas/CanvasPanel'));

function PanelFallback() {
  return (
    <div className="flex-1 flex items-center justify-center text-xs text-tertiary" role="status">
      正在加载工作区…
    </div>
  );
}

export default function MainLayout() {
  const { appMode, toggleSidebar, openSettings } = useUIStore();
  const toggleAgentPanel = useAgentStore((s) => s.togglePanel);
  const ambientAurora = useAppPreferencesStore((s) => s.prefs.ambientAurora);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Global desktop shortcuts: Ctrl+B (Canvas list), Ctrl+J (Agent panel), Ctrl+, (Unified Settings)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key === ',') {
        e.preventDefault();
        openSettings('general');
        return;
      }
      const el = e.target as HTMLElement | null;
      const inInput = Boolean(
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable),
      );
      if (e.key.toLowerCase() === 'b' && !inInput && appMode === 'canvas') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key.toLowerCase() === 'j' && appMode === 'canvas') {
        e.preventDefault();
        toggleAgentPanel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appMode, openSettings, toggleAgentPanel, toggleSidebar]);

  return (
    <div
      className="flex flex-col h-screen w-screen relative overflow-hidden"
      style={{ background: ambientAurora ? 'var(--bg-gradient)' : 'var(--bg)' }}
    >
      {ambientAurora && <AmbientBackground />}
      <DesktopTitlebar
        onOpenPalette={appMode === 'canvas' ? () => setPaletteOpen(true) : undefined}
      />

      <div className="flex-1 flex min-h-0 relative z-10 overflow-hidden">
        {appMode === 'canvas' && <Sidebar />}

        <main className="flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden">
          {appMode === 'canvas' ? (
            <Suspense fallback={<PanelFallback />}>
              <CanvasPanel
                paletteOpen={paletteOpen}
                onPaletteOpenChange={setPaletteOpen}
              />
            </Suspense>
          ) : (
            <AgentHub />
          )}
        </main>
      </div>
    </div>
  );
}
