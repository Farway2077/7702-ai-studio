/**
 * 共享代理逻辑 —— 供 vite dev server 和生产 server.mjs 复用。
 *
 * 转发 /proxy 开头的请求到 X-Proxy-Target 指定的 baseUrl，
 * 自动处理 CORS 预检、压缩响应头修复、流式转发。
 */

/** 浏览器特征头，不应转发到上游（避免 403） */
const STRIP_REQ_HEADERS = new Set([
  'host', 'x-proxy-target', 'connection',
  'pragma', 'cache-control',
  'origin', 'referer',
  'sec-fetch-mode', 'sec-fetch-site',
  'access-control-request-method',
  'access-control-request-headers',
]);

/** 上游响应中不应原样写回客户端的头 */
const STRIP_RES_HEADERS = new Set([
  'x-frame-options',
  'content-length',
  // Node fetch 已自动解压，若把 content-encoding 写回会导致浏览器二次解压损坏
  'content-encoding',
  'transfer-encoding',
]);

/**
 * 处理单个代理请求。兼容 Connect 中间件签名和原生 http 签名。
 * @param {any} req - 请求对象（需有 url, method, headers, 异步迭代器 body）
 * @param {any} res - 响应对象（需有 setHeader, statusCode, write, end）
 */
export async function handleProxyRequest(req, res) {
  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.statusCode = 204;
    res.end();
    return;
  }

  const targetBase = req.headers['x-proxy-target'];
  if (!targetBase) {
    res.statusCode = 400;
    res.end('Missing X-Proxy-Target header');
    return;
  }

  const proxyPath = req.url.replace('/proxy', '');
  const targetUrl = `${String(targetBase).replace(/\/$/, '')}${proxyPath}`;

  try {
    // 读取请求体：优先用已解析的 req.body（body-parser 等），否则从 req 流本身读取
    const chunks = [];
    if (req.body != null) {
      if (typeof req.body === 'string') {
        chunks.push(Buffer.from(req.body));
      } else if (Buffer.isBuffer(req.body)) {
        chunks.push(req.body);
      } else if (typeof req.body === 'object') {
        // body-parser 已解析为对象，需重新序列化
        chunks.push(Buffer.from(JSON.stringify(req.body)));
      }
    } else {
      // req 本身是可读流（Node IncomingMessage / vite dev 中间件）
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
    }
    const body = Buffer.concat(chunks);

    const headers = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (STRIP_REQ_HEADERS.has(key)) continue;
      if (typeof value === 'string') headers[key] = value;
    }

    const upstream = await fetch(targetUrl, {
      method: req.method || 'GET',
      headers,
      body: body.length > 0 ? body : undefined,
    });

    for (const [key, value] of upstream.headers.entries()) {
      if (STRIP_RES_HEADERS.has(key.toLowerCase())) continue;
      res.setHeader(key, value);
    }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    res.statusCode = upstream.status;

    if (upstream.body) {
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Proxy error';
    console.error('[Proxy]', message);
    if (!res.headersSent) {
      res.statusCode = 502;
      res.end(`Proxy error: ${message}`);
    } else {
      res.end();
    }
  }
}

/** 判断请求是否是代理请求 */
export function isProxyRequest(req) {
  return (req.url || '').startsWith('/proxy');
}
