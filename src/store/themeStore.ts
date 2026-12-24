import { create } from 'zustand';
import { applyAppPreferencesToDom, useAppPreferencesStore } from './appPreferencesStore';

type Theme = 'light' | 'dark' | 'system';

interface ThemeState {
  theme: Theme;
  resolved: 'light' | 'dark';
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

function loadTheme(): Theme {
  try {
    const raw = localStorage.getItem('ai-chat-theme');
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    void 0;
  }
  return 'system';
}

function saveTheme(theme: Theme) {
  try {
    localStorage.setItem('ai-chat-theme', theme);
  } catch {
    // 静默忽略受限存储异常
  }
}

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme === 'system') return getSystemTheme();
  return theme;
}

function applyTheme(resolved: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (resolved === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  applyAppPreferencesToDom(useAppPreferencesStore.getState().prefs, resolved === 'dark');
}

applyTheme(resolveTheme(loadTheme()));

if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const { theme } = useThemeStore.getState();
    if (theme === 'system') {
      const resolved = getSystemTheme();
      useThemeStore.setState({ resolved });
      applyTheme(resolved);
    }
  });
}

export const useThemeStore = create<ThemeState>((set, get) => {
  const initial = loadTheme();
  const resolved = resolveTheme(initial);

  return {
    theme: initial,
    resolved,
    setTheme: (theme: Theme) => {
      const resolved = resolveTheme(theme);
      saveTheme(theme);
      applyTheme(resolved);
      set({ theme, resolved });
    },
    toggleTheme: () => {
      const { resolved } = get();
      const next: 'light' | 'dark' = resolved === 'dark' ? 'light' : 'dark';
      saveTheme(next);
      applyTheme(next);
      set({ theme: next, resolved: next });
    },
  };
});
