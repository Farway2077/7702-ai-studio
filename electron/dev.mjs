import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const devUrl = 'http://127.0.0.1:5173';
const isWin = process.platform === 'win32';

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

const viteProc = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['run', 'dev:desktop-renderer'],
  { cwd: rootDir, stdio: 'inherit', shell: isWin },
);

let electronProc = null;

function shutdown(code = 0) {
  if (electronProc && !electronProc.killed) electronProc.kill();
  if (!viteProc.killed) viteProc.kill();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

viteProc.on('exit', (code) => {
  if (!electronProc) process.exit(code ?? 1);
});

try {
  await waitForServer(devUrl);
  const electronBin = path.join(
    rootDir,
    'node_modules',
    '.bin',
    isWin ? 'electron.cmd' : 'electron',
  );
  electronProc = spawn(electronBin, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: devUrl,
    },
  });
  electronProc.on('exit', (code) => shutdown(code ?? 0));
} catch (error) {
  console.error('[Desktop Dev]', error instanceof Error ? error.message : error);
  shutdown(1);
}
