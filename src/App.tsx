import { useUIStore } from './store/uiStore';
import MainLayout from './components/layout/MainLayout';
import ModeSelect from './components/home/ModeSelect';

export default function App() {
  const appMode = useUIStore((s) => s.appMode);

  if (appMode === 'home') return <ModeSelect />;
  return <MainLayout />;
}