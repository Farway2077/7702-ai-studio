/**
 * 生产环境服务器 —— 提供 dist/ 静态文件服务 + /proxy 代理。
 *
 * 用法：
 *   npm run build      # 构建前端到 dist/
 *   npm run server     # 启动此服务器（默认端口 3000）
 *
 * 环境变量：
 *   PORT  监听端口（默认 3000）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleProxyRequest, isProxyRequest } from './proxy.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  // 代理请求
  if (isProxyRequest(req)) {
    // Node 原生 IncomingMessage 是流，可作为 async iterable
    await handleProxyRequest(req, res);
    return;
  }

  // 静态文件服务
  let urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/') urlPath = '/index.html';

  // 防止路径穿越
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(DIST_DIR, safePath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // SPA 回退到 index.html
      if (err.code === 'ENOENT' && !path.extname(urlPath)) {
        fs.readFile(path.join(DIST_DIR, 'index.html'), (e2, idx) => {
          if (e2) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          res.setHeader('Content-Type', MIME['.html']);
          res.end(idx);
        });
        return;
      }
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=31536000');
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`\n  7702画布 生产服务器已启动`);
  console.log(`  → http://localhost:${PORT}\n`);
  if (!fs.existsSync(DIST_DIR)) {
    console.warn(`  ⚠ 未找到 dist/ 目录，请先运行 npm run build\n`);
  }
});
