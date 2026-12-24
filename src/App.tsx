import { lazy, Suspense, useEffect } from 'react';
import { useUIStore } from './store/uiStore';
import { useAgentStore } from './store/agentStore';
import { ensureInitialCanvas, hydrateCanvasesFromDesktop } from './store/canvasStore';
import { hydrateAppPreferencesFromDesktop, useAppPreferencesStore } from './store/appPreferencesStore';
import ErrorBoundary from './components/common/ErrorBoundary';
import ToastContainer from './components/common/ToastContainer';

const MainLayout = lazy(() => import('./components/layout/MainLayout'));
const SettingsModal = lazy(() => import('./components/settings/SettingsModal'));

function WorkspaceFallback() {
  return (
    <div
      className="h-screen w-screen flex items-center justify-center text-sm text-secondary"
      style={{ background: 'var(--bg-gradient)' }}
      role="status"
      aria-live="polite"
    >
      正在加载 7702 Studio…
    </div>
  );
}

export default function App() {
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const closeSettings = useUIStore((s) => s.closeSettings);

  useEffect(() => {
    void Promise.all([
      hydrateAppPreferencesFromDesktop(),
      hydrateCanvasesFromDesktop(),
    ]).then(() => {
      ensureInitialCanvas();
      const prefs = useAppPreferencesStore.getState().prefs;
      useAgentStore.getState().setPanelOpen(prefs.openAgentByDefault);
      if (prefs.startPage === 'agent') {
        useUIStore.getState().enterAgent();
      }
    });
  }, []);

  return (
    <ErrorBoundary>
      <Suspense fallback={<WorkspaceFallback />}>
        <MainLayout />
      </Suspense>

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
          <SettingsModal open onClose={closeSettings} />
        </Suspense>
      )}

      <ToastContainer />
    </ErrorBoundary>
  );
}
