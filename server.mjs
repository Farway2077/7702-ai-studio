/**
 * Production server for the Vite build and the shared /proxy endpoint.
 *
 * Usage:
 *   npm run build
 *   npm run server
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

import { handleProxyRequest, isProxyRequest } from './proxy.mjs';

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const COMPRESS_MIN_BYTES = 1024;
const COMPRESSIBLE_EXTS = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.svg', '.map',
]);

const MODULE_PATH = fileURLToPath(import.meta.url);
const MODULE_DIR = path.dirname(MODULE_PATH);
const DEFAULT_DIST_DIR = path.join(MODULE_DIR, 'dist');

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

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: http: https:",
    "media-src 'self' data: blob: http: https:",
    "connect-src 'self'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function setSecurityHeaders(res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
}

function sendText(res, method, statusCode, message) {
  const body = Buffer.from(message);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Length', String(body.length));
  res.setHeader('Cache-Control', 'no-store');
  res.end(method === 'HEAD' ? undefined : body);
}

function cacheControlFor(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/');
  const isHashedAsset = /^assets\/.+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(normalized);
  return isHashedAsset
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
}

/** Resolve a URL path inside dist and reject decoded traversal attempts. */
export function resolveStaticPath(requestUrl, distDir) {
  const rawPathname = String(requestUrl || '/').split(/[?#]/, 1)[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname).replace(/\\/g, '/');
  } catch {
    const error = new Error('Malformed URL path');
    error.statusCode = 400;
    throw error;
  }

  if (pathname.includes('\0')) {
    const error = new Error('Malformed URL path');
    error.statusCode = 400;
    throw error;
  }

  const segments = pathname.split('/');
  if (segments.includes('..')) {
    const error = new Error('Forbidden');
    error.statusCode = 403;
    throw error;
  }

  const relativePath = pathname.replace(/^\/+/, '') || 'index.html';
  const root = path.resolve(distDir);
  const filePath = path.resolve(root, relativePath);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    const error = new Error('Forbidden');
    error.statusCode = 403;
    throw error;
  }

  return { filePath, pathname, relativePath };
}

async function readStaticFile(requestUrl, distDir) {
  const resolved = resolveStaticPath(requestUrl, distDir);
  try {
    return { ...resolved, data: await fsp.readFile(resolved.filePath) };
  } catch (error) {
    const hasExtension = path.posix.extname(resolved.pathname) !== '';
    if (error?.code !== 'ENOENT' || hasExtension) throw error;

    const fallbackPath = path.join(path.resolve(distDir), 'index.html');
    return {
      filePath: fallbackPath,
      pathname: '/index.html',
      relativePath: 'index.html',
      data: await fsp.readFile(fallbackPath),
    };
  }
}

function selectEncoding(acceptEncodingHeader, ext, byteLength) {
  if (byteLength < COMPRESS_MIN_BYTES || !COMPRESSIBLE_EXTS.has(ext)) return null;
  const accept = String(acceptEncodingHeader || '').toLowerCase();
  if (/\bbr\b/.test(accept)) return 'br';
  if (/\bgzip\b/.test(accept)) return 'gzip';
  return null;
}

function makeEtag(data, encoding) {
  const hash = crypto.createHash('sha256').update(data).digest('base64url').slice(0, 16);
  return encoding ? `W/"${hash}-${encoding}"` : `"${hash}"`;
}

function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  const target = etag.replace(/^W\//, '');
  return String(ifNoneMatch)
    .split(',')
    .some((candidate) => {
      const trimmed = candidate.trim();
      return trimmed === '*' || trimmed.replace(/^W\//, '') === target;
    });
}

async function serveStatic(req, res, distDir) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendText(res, method, 405, 'Method not allowed');
    return;
  }

  let file;
  try {
    file = await readStaticFile(req.url, distDir);
  } catch (error) {
    if (error?.statusCode) {
      sendText(res, method, error.statusCode, error.message);
      return;
    }
    if (error?.code === 'ENOENT' || error?.code === 'EISDIR') {
      sendText(res, method, 404, 'Not found');
      return;
    }
    throw error;
  }

  const ext = path.extname(file.filePath).toLowerCase();
  const encoding = selectEncoding(req.headers?.['accept-encoding'], ext, file.data.length);
  const etag = makeEtag(file.data, encoding);
  const cacheControl = cacheControlFor(file.relativePath);

  if (COMPRESSIBLE_EXTS.has(ext)) {
    res.setHeader('Vary', 'Accept-Encoding');
  }
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);

  if (etagMatches(req.headers?.['if-none-match'], etag)) {
    res.statusCode = 304;
    res.end();
    return;
  }

  let body = file.data;
  if (encoding === 'br') {
    body = await brotliAsync(file.data, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
    });
    res.setHeader('Content-Encoding', 'br');
  } else if (encoding === 'gzip') {
    body = await gzipAsync(file.data, { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', String(body.length));
  res.end(method === 'HEAD' ? undefined : body);
}

/** Create an unbound application server so callers and tests choose the port. */
export function createAppServer({ distDir = DEFAULT_DIST_DIR, proxyHandler = handleProxyRequest } = {}) {
  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    try {
      if (isProxyRequest(req)) {
        await proxyHandler(req, res);
        return;
      }
      await serveStatic(req, res, distDir);
    } catch (error) {
      console.error('[Server]', error instanceof Error ? error.message : error);
      if (!res.headersSent) sendText(res, req.method || 'GET', 500, 'Internal server error');
      else res.end();
    }
  });
}

function envPort(value) {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : 3000;
}

/** Start the CLI production server with loopback-only binding by default. */
export function startServer(options = {}) {
  const localEnvPath = path.join(MODULE_DIR, '.env.local');
  if (typeof process.loadEnvFile === 'function' && fs.existsSync(localEnvPath)) {
    process.loadEnvFile(localEnvPath);
  }

  const distDir = options.distDir ?? DEFAULT_DIST_DIR;
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const port = options.port ?? envPort(process.env.PORT);
  const server = createAppServer({ distDir });
  server.listen(port, host, () => {
    console.log(`\n  7702画布 生产服务器已启动`);
    console.log(`  → http://${host}:${port}\n`);
    if (!fs.existsSync(distDir)) {
      console.warn('  ⚠ 未找到 dist/ 目录，请先运行 npm run build\n');
    }
    const loopbackHosts = new Set(['127.0.0.1', '::1', 'localhost']);
    if (!loopbackHosts.has(host) && !process.env.PROXY_ALLOWED_HOSTS) {
      console.warn('  ⚠ 服务正在非本机地址监听；建议设置 PROXY_ALLOWED_HOSTS 限制代理目标\n');
    }
  });
  return server;
}

const isMainModule = process.argv[1]
  && path.resolve(process.argv[1]).toLowerCase() === MODULE_PATH.toLowerCase();
if (isMainModule) {
  const server = startServer();
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
