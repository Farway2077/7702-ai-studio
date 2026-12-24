import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  shell,
} from 'electron';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_STORAGE_KEY = /^[a-zA-Z0-9_-]{1,64}$/;
const DEFAULT_BOUNDS = { width: 1440, height: 920 };

let mainWindow = null;
let localServer = null;

function getDataDir() {
  return path.join(app.getPath('userData'), 'studio-data');
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

async function ensureDataDir() {
  const dir = getDataDir();
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

function sanitizeStorageKey(key) {
  if (typeof key !== 'string' || !ALLOWED_STORAGE_KEY.test(key)) {
    throw new Error('Invalid storage key');
  }
  return key;
}

function isSafeExternalUrl(raw) {
  try {
    const parsed = new URL(String(raw));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    const width = Math.max(980, Number(parsed.width) || DEFAULT_BOUNDS.width);
    const height = Math.max(660, Number(parsed.height) || DEFAULT_BOUNDS.height);
    const state = {
      width,
      height,
      isMaximized: Boolean(parsed.isMaximized),
    };

    if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      const displays = screen.getAllDisplays();
      const visibleOnDisplay = displays.some((display) => {
        const b = display.workArea;
        return (
          parsed.x + width > b.x + 80 &&
          parsed.x < b.x + b.width - 80 &&
          parsed.y + height > b.y + 80 &&
          parsed.y < b.y + b.height - 80
        );
      });
      if (visibleOnDisplay) {
        state.x = Math.round(parsed.x);
        state.y = Math.round(parsed.y);
      }
    }
    return state;
  } catch {
    return { ...DEFAULT_BOUNDS, isMaximized: false };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        isMaximized,
      }),
      'utf8',
    );
  } catch {
    // Ignore window state persistence errors
  }
}

function emitWindowState(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('window:state-changed', {
    isMaximized: win.isMaximized(),
    isFullScreen: win.isFullScreen(),
  });
}

async function startEmbeddedServer() {
  const appPath = app.getAppPath();
  const distDir = path.join(appPath, 'dist');
  const server = createAppServer({ distDir });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind embedded local server');
  }
  localServer = server;
  return `http://127.0.0.1:${address.port}`;
}

function resolveAppIcon() {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'public', 'favicon.svg'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const img = nativeImage.createFromPath(candidate);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function registerIpcHandlers() {
  ipcMain.handle('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    win?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
    return win.isMaximized();
  });

  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    win?.close();
  });

  ipcMain.handle('window:get-state', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    return {
      isMaximized: Boolean(win?.isMaximized()),
      isFullScreen: Boolean(win?.isFullScreen()),
    };
  });

  ipcMain.handle('storage:read', async (_event, key) => {
    const safeKey = sanitizeStorageKey(key);
    const filePath = path.join(getDataDir(), `${safeKey}.json`);
    try {
      const content = await fsp.readFile(filePath, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw error;
    }
  });

  ipcMain.handle('storage:write', async (_event, key, value) => {
    const safeKey = sanitizeStorageKey(key);
    const dir = await ensureDataDir();
    const targetPath = path.join(dir, `${safeKey}.json`);
    const tmpPath = path.join(dir, `.${safeKey}.${process.pid}.${Date.now()}.tmp`);
    const payload = JSON.stringify(value);
    await fsp.writeFile(tmpPath, payload, 'utf8');
    try {
      await fsp.rename(tmpPath, targetPath);
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY')) {
        await fsp.writeFile(targetPath, payload, 'utf8');
        await fsp.unlink(tmpPath).catch(() => {});
      } else {
        await fsp.unlink(tmpPath).catch(() => {});
        throw err;
      }
    }
    return { ok: true, bytes: Buffer.byteLength(payload, 'utf8') };
  });

  ipcMain.handle('storage:get-dir', async () => {
    return ensureDataDir();
  });

  ipcMain.handle('storage:open-dir', async () => {
    const dir = await ensureDataDir();
    const err = await shell.openPath(dir);
    return { ok: !err, error: err || undefined, path: dir };
  });

  ipcMain.handle('dialog:save-file', async (event, options = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const {
      defaultName = 'canvas-export.json',
      filters = [{ name: 'All Files', extensions: ['*'] }],
      content = '',
      encoding = 'utf8',
    } = options;

    const result = await dialog.showSaveDialog(win || undefined, {
      defaultPath: defaultName,
      filters,
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    if (encoding === 'base64') {
      const stripped = String(content).replace(/^data:[^;]+;base64,/i, '');
      await fsp.writeFile(result.filePath, Buffer.from(stripped, 'base64'));
    } else {
      await fsp.writeFile(result.filePath, String(content), 'utf8');
    }
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('dialog:open-file', async (event, options = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const {
      filters = [{ name: 'Canvas Files', extensions: ['json'] }],
      encoding = 'utf8',
    } = options;

    const result = await dialog.showOpenDialog(win || undefined, {
      properties: ['openFile'],
      filters,
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    const name = path.basename(filePath);
    if (encoding === 'base64') {
      const buf = await fsp.readFile(filePath);
      return { canceled: false, filePath, name, content: buf.toString('base64') };
    }
    const content = await fsp.readFile(filePath, 'utf8');
    return { canceled: false, filePath, name, content };
  });

  ipcMain.handle('shell:open-external', async (_event, url) => {
    if (!isSafeExternalUrl(url)) {
      throw new Error('Only http:// and https:// URLs can be opened externally');
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('desktop:notify', (_event, { title, body } = {}) => {
    if (!Notification.isSupported()) return { ok: false };
    const notification = new Notification({
      title: String(title || '7702 Studio'),
      body: String(body || ''),
    });
    notification.show();
    return { ok: true };
  });
}

async function createMainWindow() {
  const state = loadWindowState();
  const isMac = process.platform === 'darwin';
  const icon = resolveAppIcon();

  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 980,
    minHeight: 660,
    show: false,
    frame: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#0b0d16',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow = win;

  win.once('ready-to-show', () => {
    if (process.env.ELECTRON_SMOKE_TEST === '1') return;
    if (state.isMaximized) {
      win.maximize();
    }
    win.show();
    emitWindowState(win);
  });

  let saveTimer = null;
  const scheduleBoundsSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(win), 250);
  };

  win.on('resize', scheduleBoundsSave);
  win.on('move', scheduleBoundsSave);
  win.on('maximize', () => {
    emitWindowState(win);
    saveWindowState(win);
  });
  win.on('unmaximize', () => {
    emitWindowState(win);
    saveWindowState(win);
  });
  win.on('enter-full-screen', () => emitWindowState(win));
  win.on('leave-full-screen', () => emitWindowState(win));
  win.on('close', () => saveWindowState(win));
  win.on('closed', () => {
    mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const targetUrl = devUrl || (await startEmbeddedServer());
  const allowedOrigin = new URL(targetUrl).origin;

  win.webContents.on('will-navigate', (event, url) => {
    try {
      if (new URL(url).origin !== allowedOrigin) {
        event.preventDefault();
        if (isSafeExternalUrl(url)) {
          shell.openExternal(url);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  const smokeErrors = [];
  if (process.env.ELECTRON_SMOKE_TEST === '1') {
    win.webContents.on('console-message', (event, level, message) => {
      const lvl = typeof level === 'number' ? level : event?.level;
      const msg = typeof message === 'string' ? message : event?.message;
      if (lvl === 'error' || (typeof lvl === 'number' && lvl >= 3)) {
        smokeErrors.push(String(msg || 'console error'));
      }
    });
  }

  await win.loadURL(targetUrl);

  if (process.env.ELECTRON_SMOKE_TEST === '1') {
    await new Promise((r) => setTimeout(r, 1500));
    const report = await win.webContents.executeJavaScript(`(() => {
      const root = document.getElementById('root');
      const nodes = document.querySelectorAll('.canvas-node').length;
      return {
        title: document.title,
        hasDesktopAPI: Boolean(window.desktopAPI && window.desktopAPI.isDesktop),
        rootHtmlLen: root ? root.innerHTML.length : 0,
        canvasNodeCount: nodes,
        hasDock: Boolean(document.querySelector('.dock-item')),
      };
    })()`);
    if (process.env.ELECTRON_SMOKE_SHOT) {
      const img = await win.webContents.capturePage();
      await fsp.writeFile(process.env.ELECTRON_SMOKE_SHOT, img.toPNG());
    }
    if (process.env.ELECTRON_SMOKE_REPORT) {
      await fsp.writeFile(
        process.env.ELECTRON_SMOKE_REPORT,
        JSON.stringify({ ...report, errors: smokeErrors }, null, 2),
        'utf8',
      );
    }
    console.log('ELECTRON_SMOKE_REPORT:', JSON.stringify({ ...report, errors: smokeErrors }));
    app.exit(report.hasDesktopAPI && report.canvasNodeCount > 0 && smokeErrors.length === 0 ? 0 : 1);
    return;
  }

  if (devUrl && process.env.ELECTRON_OPEN_DEVTOOLS === '1') {
    win.webContents.openDevTools({ mode: 'detach' });
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    registerIpcHandlers();
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
  });
}
