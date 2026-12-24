/**
 * Shared proxy logic used by the Vite development server and server.mjs.
 *
 * Browser requests use /proxy and provide the configured provider base URL in
 * X-Proxy-Target. This module validates the boundary, limits request resources,
 * and preserves streaming upstream responses.
 */

const DEFAULT_MAX_BODY_BYTES = 32 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);

/** Headers tied to one transport connection or supplied by the local proxy. */
const STRIP_REQ_HEADERS = new Set([
  'host',
  'x-proxy-target',
  'cookie',
  'connection',
  'proxy-connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'pragma',
  'cache-control',
  'origin',
  'referer',
  'sec-fetch-mode',
  'sec-fetch-site',
  'access-control-request-method',
  'access-control-request-headers',
]);

/** Upstream response headers that cannot be copied to a decompressed response. */
const STRIP_RES_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'upgrade',
  'x-frame-options',
  'set-cookie',
  'content-length',
  'content-encoding',
  'transfer-encoding',
]);

export class ProxyRequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'ProxyRequestError';
    this.statusCode = statusCode;
  }
}

function positiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Read proxy limits and the optional provider host allowlist from an env map. */
export function getProxyConfig(env = process.env) {
  const maxBodyMb = positiveNumber(env.PROXY_MAX_BODY_MB, DEFAULT_MAX_BODY_BYTES / 1024 / 1024);
  const allowedHosts = new Set(
    String(env.PROXY_ALLOWED_HOSTS || '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );

  return {
    allowedHosts,
    maxBodyBytes: Math.floor(maxBodyMb * 1024 * 1024),
    timeoutMs: Math.floor(positiveNumber(env.PROXY_TIMEOUT_MS, DEFAULT_TIMEOUT_MS)),
  };
}

/** Build a provider URL while preserving a base path such as /openai/v1. */
export function buildProxyTargetUrl(targetBase, requestUrl, allowedHosts = new Set()) {
  let target;
  try {
    target = new URL(String(targetBase));
  } catch {
    throw new ProxyRequestError(400, 'X-Proxy-Target must be a valid URL');
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new ProxyRequestError(400, 'X-Proxy-Target must use HTTP or HTTPS');
  }
  if (target.username || target.password) {
    throw new ProxyRequestError(400, 'X-Proxy-Target must not include credentials');
  }
  if (target.search || target.hash) {
    throw new ProxyRequestError(400, 'X-Proxy-Target must not include a query or fragment');
  }

  if (allowedHosts.size > 0) {
    const hostname = target.hostname.toLowerCase();
    const host = target.host.toLowerCase();
    if (!allowedHosts.has(host) && !allowedHosts.has(hostname)) {
      throw new ProxyRequestError(403, `Proxy target host is not allowed: ${host}`);
    }
  }

  const incoming = new URL(String(requestUrl || '/'), 'http://local.proxy');
  if (incoming.pathname !== '/proxy' && !incoming.pathname.startsWith('/proxy/')) {
    throw new ProxyRequestError(400, 'Invalid proxy request path');
  }

  const suffix = incoming.pathname.slice('/proxy'.length);
  const basePath = target.pathname.replace(/\/+$/, '');
  target.pathname = suffix ? `${basePath}${suffix}` : (basePath || '/');
  target.search = incoming.search;
  target.hash = '';
  return target.toString();
}

function bodyBuffer(body) {
  if (typeof body === 'string') return Buffer.from(body);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof body === 'object' && body !== null) return Buffer.from(JSON.stringify(body));
  return Buffer.alloc(0);
}

/** Read a parsed or streamed request body with an explicit byte ceiling. */
export async function readRequestBody(req, maxBodyBytes) {
  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
    throw new ProxyRequestError(413, `Proxy request body exceeds ${maxBodyBytes} bytes`);
  }

  if (req.body != null) {
    const body = bodyBuffer(req.body);
    if (body.length > maxBodyBytes) {
      throw new ProxyRequestError(413, `Proxy request body exceeds ${maxBodyBytes} bytes`);
    }
    return body;
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buffer = bodyBuffer(chunk);
    totalBytes += buffer.length;
    if (totalBytes > maxBodyBytes) {
      throw new ProxyRequestError(413, `Proxy request body exceeds ${maxBodyBytes} bytes`);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, totalBytes);
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
}

function requestHeaders(headers) {
  const result = {};
  for (const [rawKey, value] of Object.entries(headers || {})) {
    const key = rawKey.toLowerCase();
    if (STRIP_REQ_HEADERS.has(key) || value == null) continue;
    result[key] = Array.isArray(value) ? value.join(', ') : String(value);
  }
  return result;
}

/** Handle one Connect/Node HTTP proxy request. */
export async function handleProxyRequest(req, res, overrides = {}) {
  setCorsHeaders(res);

  if (req.headers?.['sec-fetch-site'] === 'cross-site') {
    res.statusCode = 403;
    res.end('Cross-site proxy requests are not allowed');
    return;
  }

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Max-Age', '86400');
    res.statusCode = 204;
    res.end();
    return;
  }

  const method = String(req.method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    res.end('Method not allowed');
    return;
  }

  const defaults = getProxyConfig();
  const config = {
    ...defaults,
    ...overrides,
    allowedHosts: overrides.allowedHosts ?? defaults.allowedHosts,
  };
  const targetBase = req.headers?.['x-proxy-target'];
  let timeoutId;
  let abortHandler;
  let timedOut = false;
  let clientAborted = false;

  try {
    if (typeof targetBase !== 'string' || !targetBase.trim()) {
      throw new ProxyRequestError(400, 'Missing X-Proxy-Target header');
    }

    const targetUrl = buildProxyTargetUrl(targetBase, req.url, config.allowedHosts);
    const body = method === 'GET' || method === 'HEAD'
      ? Buffer.alloc(0)
      : await readRequestBody(req, config.maxBodyBytes);

    const controller = new AbortController();
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, config.timeoutMs);
    abortHandler = () => {
      if (res.writableEnded) return;
      clientAborted = true;
      controller.abort(new Error('Client aborted request'));
    };
    req.once?.('aborted', abortHandler);
    res.once?.('close', abortHandler);

    const upstream = await fetch(targetUrl, {
      method,
      headers: requestHeaders(req.headers),
      body: body.length > 0 ? body : undefined,
      signal: controller.signal,
      redirect: config.allowedHosts.size > 0 ? 'manual' : 'follow',
    });

    if (
      config.allowedHosts.size > 0
      && upstream.status >= 300
      && upstream.status < 400
      && upstream.headers.has('location')
    ) {
      await upstream.body?.cancel();
      throw new ProxyRequestError(
        502,
        'Upstream redirects are blocked while PROXY_ALLOWED_HOSTS is enabled; use the final provider URL',
      );
    }

    for (const [key, value] of upstream.headers.entries()) {
      if (STRIP_RES_HEADERS.has(key.toLowerCase())) continue;
      res.setHeader(key, value);
    }
    setCorsHeaders(res);
    res.statusCode = upstream.status;

    if (method !== 'HEAD' && upstream.body) {
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (res.destroyed || res.writableEnded) {
            await reader.cancel();
            break;
          }
          const ok = res.write(value);
          if (ok === false && typeof res.once === 'function') {
            await new Promise((resolve) => {
              const onDone = () => {
                res.removeListener?.('drain', onDone);
                res.removeListener?.('close', onDone);
                resolve();
              };
              res.once('drain', onDone);
              res.once('close', onDone);
            });
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
    if (!res.writableEnded) res.end();
  } catch (error) {
    if (clientAborted) {
      if (!res.writableEnded) res.end();
      return;
    }
    const isClientError = error instanceof ProxyRequestError;
    const message = error instanceof Error ? error.message : 'Proxy error';
    if (!isClientError) console.error('[Proxy]', message);

    if (!res.headersSent) {
      res.statusCode = isClientError
        ? error.statusCode
        : (timedOut ? 504 : 502);
      const responseMessage = timedOut ? 'Upstream request timed out' : message;
      res.end(isClientError ? message : `Proxy error: ${responseMessage}`);
    } else if (!res.writableEnded) {
      res.end();
    }
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (abortHandler) {
      req.removeListener?.('aborted', abortHandler);
      res.removeListener?.('close', abortHandler);
    }
  }
}

/** Match only the /proxy endpoint boundary, not paths such as /proxying. */
export function isProxyRequest(req) {
  try {
    const pathname = new URL(String(req.url || '/'), 'http://local.proxy').pathname;
    return pathname === '/proxy' || pathname.startsWith('/proxy/');
  } catch {
    return false;
  }
}
