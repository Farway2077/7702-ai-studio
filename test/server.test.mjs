import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { createAppServer } from '../server.mjs';

let baseUrl;
let distDir;
let server;

before(async () => {
  distDir = await mkdtemp(path.join(os.tmpdir(), 'ai-studio-server-'));
  await mkdir(path.join(distDir, 'assets'));
  await writeFile(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><body>app shell</body></html>',
  );
  await writeFile(path.join(distDir, 'assets', 'index-AbC123xy.js'), 'console.log("app")');
  await writeFile(path.join(distDir, 'assets', 'bundle-AbC123xy.js'), 'const payload = "x".repeat(4096);\n'.repeat(60));
  await writeFile(path.join(distDir, 'favicon.svg'), '<svg></svg>');

  server = createAppServer({ distDir });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  if (distDir) await rm(distDir, { recursive: true, force: true });
});

test('serves the app shell with security headers and revalidation caching', async () => {
  const response = await fetch(`${baseUrl}/`);

  assert.equal(response.status, 200);
  assert.match(await response.text(), /app shell/);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
});

test('uses immutable caching only for Vite hashed assets', async () => {
  const hashed = await fetch(`${baseUrl}/assets/index-AbC123xy.js`);
  const unhashed = await fetch(`${baseUrl}/favicon.svg`);

  assert.equal(hashed.status, 200);
  assert.equal(hashed.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(unhashed.headers.get('cache-control'), 'no-cache');
});

test('supports HEAD without sending a response body', async () => {
  const response = await fetch(`${baseUrl}/assets/index-AbC123xy.js`, { method: 'HEAD' });

  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('content-length'), String(Buffer.byteLength('console.log("app")')));
});

test('falls back to index.html for SPA routes but not missing assets', async () => {
  const route = await fetch(`${baseUrl}/canvas/workspace`);
  const asset = await fetch(`${baseUrl}/missing.js`);

  assert.equal(route.status, 200);
  assert.match(await route.text(), /app shell/);
  assert.equal(asset.status, 404);
});

test('rejects encoded path traversal outside dist', async () => {
  const statusCode = await new Promise((resolve, reject) => {
    const url = new URL(baseUrl);
    const request = http.request({
      hostname: url.hostname,
      port: url.port,
      path: '/..%2Fsecret.txt',
      method: 'GET',
    }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
    request.end();
  });

  assert.equal(statusCode, 403);
});

test('supports ETag revalidation with 304 Not Modified', async () => {
  const first = await fetch(`${baseUrl}/`);
  assert.equal(first.status, 200);
  const etag = first.headers.get('etag');
  assert.ok(etag);

  const second = await fetch(`${baseUrl}/`, {
    headers: { 'if-none-match': etag },
  });
  assert.equal(second.status, 304);
  assert.equal(await second.text(), '');
});

test('compresses large text assets when client accepts gzip', async () => {
  const response = await fetch(`${baseUrl}/assets/bundle-AbC123xy.js`, {
    headers: { 'accept-encoding': 'gzip' },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('vary'), 'Accept-Encoding');
  assert.equal(response.headers.get('content-encoding'), 'gzip');
  assert.match(await response.text(), /const payload/);
});
