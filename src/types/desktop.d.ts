export interface DesktopWindowState {
  isMaximized: boolean;
  isFullScreen: boolean;
}

export interface DesktopFileFilter {
  name: string;
  extensions: string[];
}

export interface DesktopSaveFileOptions {
  defaultName?: string;
  filters?: DesktopFileFilter[];
  content: string;
  encoding?: 'utf8' | 'base64';
}

export interface DesktopSaveFileResult {
  canceled: boolean;
  filePath?: string;
}

export interface DesktopOpenFileOptions {
  filters?: DesktopFileFilter[];
  encoding?: 'utf8' | 'base64';
}

export interface DesktopOpenFileResult {
  canceled: boolean;
  filePath?: string;
  name?: string;
  content?: string;
}

export interface DesktopAPI {
  isDesktop: boolean;
  platform: string;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    getState: () => Promise<DesktopWindowState>;
    onStateChange: (callback: (state: DesktopWindowState) => void) => () => void;
  };
  storage: {
    read: <T = unknown>(key: string) => Promise<T | null>;
    write: (key: string, value: unknown) => Promise<{ ok: boolean; bytes: number }>;
    getDir: () => Promise<string>;
    openDir: () => Promise<{ ok: boolean; error?: string; path: string }>;
  };
  dialog: {
    saveFile: (options: DesktopSaveFileOptions) => Promise<DesktopSaveFileResult>;
    openFile: (options?: DesktopOpenFileOptions) => Promise<DesktopOpenFileResult>;
  };
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  notify: (payload: { title: string; body: string }) => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}
