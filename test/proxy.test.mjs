import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import {
  ProxyRequestError,
  buildProxyTargetUrl,
  handleProxyRequest,
  readRequestBody,
} from '../proxy.mjs';

class MockResponse {
  constructor() {
    this.headers = new Map();
    this.statusCode = 200;
    this.headersSent = false;
    this.chunks = [];
  }

  setHeader(name, value) {
    this.headers.set(name.toLowerCase(), String(value));
  }

  write(chunk) {
    this.headersSent = true;
    this.chunks.push(Buffer.from(chunk));
  }

  end(chunk) {
    if (chunk != null) this.chunks.push(Buffer.from(chunk));
    this.headersSent = true;
  }

  get body() {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

function createRequest({
  url = '/proxy/v1/chat/completions',
  method = 'POST',
  headers = {},
  chunks = [],
} = {}) {
  const req = Readable.from(chunks);
  req.url = url;
  req.method = method;
  req.headers = headers;
  return req;
}

test('buildProxyTargetUrl preserves provider base paths and request queries', () => {
  const result = buildProxyTargetUrl(
    'https://api.example.com/openai/v1/',
    '/proxy/chat/completions?stream=true',
  );

  assert.equal(
    result,
    'https://api.example.com/openai/v1/chat/completions?stream=true',
  );
});

test('buildProxyTargetUrl rejects non-HTTP targets and credentials', () => {
  assert.throws(
    () => buildProxyTargetUrl('file:///etc/passwd', '/proxy/file'),
    (error) => error instanceof ProxyRequestError && error.statusCode === 400,
  );
  assert.throws(
    () => buildProxyTargetUrl('https://user:secret@example.com', '/proxy/v1'),
    /must not include credentials/i,
  );
});

test('buildProxyTargetUrl enforces an optional host allowlist', () => {
  assert.equal(
    buildProxyTargetUrl(
      'https://api.example.com:8443/v1',
      '/proxy/models',
      new Set(['api.example.com:8443']),
    ),
    'https://api.example.com:8443/v1/models',
  );

  assert.throws(
    () => buildProxyTargetUrl(
      'https://untrusted.example/v1',
      '/proxy/models',
      new Set(['api.example.com']),
    ),
    (error) => error instanceof ProxyRequestError && error.statusCode === 403,
  );
});

test('readRequestBody rejects payloads over the configured limit', async () => {
  const req = createRequest({ chunks: [Buffer.alloc(4), Buffer.alloc(4)] });

  await assert.rejects(
    readRequestBody(req, 6),
    (error) => error instanceof ProxyRequestError && error.statusCode === 413,
  );
});

test('OPTIONS advertises PATCH without contacting the upstream', async () => {
  const req = createRequest({ method: 'OPTIONS' });
  const res = new MockResponse();
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return new Response();
  };

  try {
    await handleProxyRequest(req, res);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(fetchCalled, false);
  assert.equal(res.statusCode, 204);
  assert.match(res.headers.get('access-control-allow-methods'), /PATCH/);
});

test('cross-site browser requests are rejected before proxying', async () => {
  const req = createRequest({
    method: 'GET',
    headers: {
      'sec-fetch-site': 'cross-site',
      'x-proxy-target': 'https://api.example.com',
    },
  });
  const res = new MockResponse();
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled = true;
    return new Response();
  };

  try {
    await handleProxyRequest(req, res);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(fetchCalled, false);
  assert.equal(res.statusCode, 403);
});

test('handleProxyRequest strips hop-by-hop headers and streams the response', async () => {
  const req = createRequest({
    url: '/proxy/chat?stream=true',
    headers: {
      'x-proxy-target': 'https://api.example.com/v1',
      authorization: 'Bearer test-token',
      connection: 'keep-alive',
      'proxy-connection': 'keep-alive',
      'content-length': '7',
      origin: 'http://localhost:3000',
    },
    chunks: [Buffer.from('payload')],
  });
  const res = new MockResponse();
  let receivedUrl;
  let receivedInit;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    receivedUrl = url;
    receivedInit = init;
    return new Response('upstream response', {
      status: 201,
      headers: {
        'content-type': 'text/plain',
        'x-frame-options': 'DENY',
      },
    });
  };

  try {
    await handleProxyRequest(req, res, {
      allowedHosts: new Set(['api.example.com']),
      timeoutMs: 5_000,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(receivedUrl, 'https://api.example.com/v1/chat?stream=true');
  assert.equal(receivedInit.headers.authorization, 'Bearer test-token');
  assert.equal(receivedInit.headers.connection, undefined);
  assert.equal(receivedInit.headers['proxy-connection'], undefined);
  assert.equal(receivedInit.headers['content-length'], undefined);
  assert.equal(receivedInit.redirect, 'manual');
  assert.equal(Buffer.from(receivedInit.body).toString('utf8'), 'payload');
  assert.equal(res.statusCode, 201);
  assert.equal(res.headers.has('x-frame-options'), false);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.body, 'upstream response');
});

test('handleProxyRequest maps invalid targets and oversized bodies to client errors', async () => {
  const invalidTargetResponse = new MockResponse();
  await handleProxyRequest(
    createRequest({ headers: { 'x-proxy-target': 'ftp://example.com' } }),
    invalidTargetResponse,
  );
  assert.equal(invalidTargetResponse.statusCode, 400);

  const oversizedResponse = new MockResponse();
  await handleProxyRequest(
    createRequest({
      headers: { 'x-proxy-target': 'https://api.example.com' },
      chunks: [Buffer.alloc(8)],
    }),
    oversizedResponse,
    { allowedHosts: new Set(), maxBodyBytes: 4 },
  );
  assert.equal(oversizedResponse.statusCode, 413);
});

test('handleProxyRequest returns 502 for upstream failures', async () => {
  const req = createRequest({
    method: 'GET',
    headers: { 'x-proxy-target': 'https://api.example.com' },
  });
  const res = new MockResponse();
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  globalThis.fetch = async () => {
    throw new Error('socket closed');
  };
  console.error = () => {};

  try {
    await handleProxyRequest(req, res, { timeoutMs: 5_000 });
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }

  assert.equal(res.statusCode, 502);
  assert.match(res.body, /socket closed/);
});

test('handleProxyRequest returns 504 when the upstream times out', async () => {
  const req = createRequest({
    method: 'GET',
    headers: { 'x-proxy-target': 'https://api.example.com' },
  });
  const res = new MockResponse();
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  globalThis.fetch = async (_url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
  console.error = () => {};

  try {
    await handleProxyRequest(req, res, { allowedHosts: new Set(), timeoutMs: 5 });
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }

  assert.equal(res.statusCode, 504);
  assert.match(res.body, /timed out/i);
});

test('allowlisted proxy requests do not follow or expose upstream redirects', async () => {
  const req = createRequest({
    method: 'GET',
    headers: { 'x-proxy-target': 'https://api.example.com' },
  });
  const res = new MockResponse();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, {
    status: 302,
    headers: { location: 'http://127.0.0.1/private' },
  });

  try {
    await handleProxyRequest(req, res, {
      allowedHosts: new Set(['api.example.com']),
      timeoutMs: 5_000,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(res.statusCode, 502);
  assert.equal(res.headers.has('location'), false);
  assert.match(res.body, /redirects are blocked/i);
});

test('handleProxyRequest strips browser cookies and upstream set-cookie headers', async () => {
  const req = createRequest({
    method: 'GET',
    headers: {
      'x-proxy-target': 'https://api.example.com',
      cookie: 'session=secret-local-cookie',
      authorization: 'Bearer ok',
    },
  });
  const res = new MockResponse();
  let receivedHeaders;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    receivedHeaders = init.headers;
    return new Response('ok', {
      status: 200,
      headers: {
        'content-type': 'text/plain',
        'set-cookie': 'upstream=evil; HttpOnly',
      },
    });
  };

  try {
    await handleProxyRequest(req, res, { allowedHosts: new Set(), timeoutMs: 5_000 });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(receivedHeaders.cookie, undefined);
  assert.equal(receivedHeaders.authorization, 'Bearer ok');
  assert.equal(res.headers.has('set-cookie'), false);
  assert.equal(res.statusCode, 200);
});

test('handleProxyRequest aborts upstream fetch when response closes prematurely', async () => {
  const req = createRequest({
    method: 'GET',
    headers: { 'x-proxy-target': 'https://api.example.com' },
  });
  const closeListeners = new Set();
  const res = new MockResponse();
  res.writableEnded = false;
  res.once = (event, fn) => {
    if (event === 'close') closeListeners.add(fn);
  };
  res.removeListener = (event, fn) => {
    if (event === 'close') closeListeners.delete(fn);
  };
  const originalEnd = res.end.bind(res);
  res.end = (chunk) => {
    res.writableEnded = true;
    originalEnd(chunk);
  };

  let upstreamAborted = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => {
      upstreamAborted = true;
      reject(signal.reason);
    });
    for (const fn of [...closeListeners]) fn();
  });

  try {
    await handleProxyRequest(req, res, { allowedHosts: new Set(), timeoutMs: 5_000 });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(upstreamAborted, true);
});
