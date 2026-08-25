import { lazy, Suspense } from 'react';
import { useUIStore } from './store/uiStore';
import ModeSelect from './components/home/ModeSelect';

const MainLayout = lazy(() => import('./components/layout/MainLayout'));

function WorkspaceFallback() {
  return (
    <div
      className="h-screen w-screen flex items-center justify-center text-sm text-secondary"
      style={{ background: 'var(--bg-gradient)' }}
      role="status"
      aria-live="polite"
    >
      正在加载工作区…
    </div>
  );
}

export default function App() {
  const appMode = useUIStore((s) => s.appMode);

  if (appMode === 'home') return <ModeSelect />;
  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <MainLayout />
    </Suspense>
  );
}
