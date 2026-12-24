import type {
  DesktopAPI,
  DesktopOpenFileOptions,
  DesktopSaveFileOptions,
} from '../types/desktop';

export function getDesktopAPI(): DesktopAPI | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.desktopAPI;
}

export function isDesktopApp(): boolean {
  return Boolean(getDesktopAPI()?.isDesktop);
}

export async function readDesktopStorage<T>(key: string): Promise<T | null> {
  const api = getDesktopAPI();
  if (!api) return null;
  try {
    return await api.storage.read<T>(key);
  } catch {
    return null;
  }
}

export async function writeDesktopStorage(key: string, value: unknown): Promise<boolean> {
  const api = getDesktopAPI();
  if (!api) return false;
  try {
    await api.storage.write(key, value);
    return true;
  } catch {
    return false;
  }
}

export async function openExternalSafe(url: string): Promise<void> {
  const api = getDesktopAPI();
  if (api) {
    await api.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function notifyDesktop(title: string, body: string): Promise<void> {
  const api = getDesktopAPI();
  if (!api) return;
  try {
    await api.notify({ title, body });
  } catch {
    // Ignore notification failures
  }
}

export async function saveFileWithDialog(
  options: DesktopSaveFileOptions,
): Promise<{ saved: boolean; filePath?: string }> {
  const api = getDesktopAPI();
  if (api) {
    const res = await api.dialog.saveFile(options);
    return { saved: !res.canceled, filePath: res.filePath };
  }

  // Browser fallback download
  const fileName = options.defaultName || 'export.json';
  let blob: Blob;
  if (options.encoding === 'base64') {
    const stripped = options.content.replace(/^data:[^;]+;base64,/i, '');
    const binary = atob(stripped);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const mime = fileName.endsWith('.png') ? 'image/png' : 'application/octet-stream';
    blob = new Blob([bytes], { type: mime });
  } else {
    const mime = fileName.endsWith('.json')
      ? 'application/json;charset=utf-8'
      : 'text/plain;charset=utf-8';
    blob = new Blob([options.content], { type: mime });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true };
}

export async function openFileWithDialog(
  options?: DesktopOpenFileOptions,
): Promise<{ canceled: boolean; name?: string; content?: string }> {
  const api = getDesktopAPI();
  if (api) {
    const res = await api.dialog.openFile(options);
    return { canceled: res.canceled, name: res.name, content: res.content };
  }

  // Browser fallback file picker
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    const exts = options?.filters?.flatMap((f) => f.extensions.map((e) => (e === '*' ? '*' : `.${e}`)));
    if (exts && exts.length > 0 && !exts.includes('*')) {
      input.accept = exts.join(',');
    }
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ canceled: true });
        return;
      }
      const content = await file.text();
      resolve({ canceled: false, name: file.name, content });
    };
    input.click();
  });
}
