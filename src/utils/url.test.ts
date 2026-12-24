import { describe, expect, it } from 'vitest';
import {
  buildProviderRequest,
  dataUrlToBlob,
  dedupeApiPath,
  sanitizeHttpUrl,
  validateBaseUrl,
} from './url';

describe('API URL path deduplication and routing', () => {
  it('deduplicates overlapping version prefixes such as /v1 and /v1beta', () => {
    expect(dedupeApiPath('https://api.openai.com/v1', '/v1/chat/completions')).toBe('/chat/completions');
    expect(dedupeApiPath('https://api.openai.com/v1/', '/v1/models')).toBe('/models');
    expect(dedupeApiPath('https://generativelanguage.googleapis.com/v1beta', '/v1beta/models')).toBe('/models');
    expect(dedupeApiPath('https://ark.cn-beijing.volces.com/api/v3', '/api/v3/images/generations')).toBe('/images/generations');
  });

  it('keeps path intact when baseUrl has no overlapping version prefix', () => {
    expect(dedupeApiPath('https://api.openai.com', '/v1/chat/completions')).toBe('/v1/chat/completions');
    expect(dedupeApiPath('https://relay.example.com/openai', '/v1/chat/completions')).toBe('/v1/chat/completions');
  });

  it('builds direct URLs in non-browser environments without duplicated /v1', () => {
    const req = buildProviderRequest('https://api.example.com/v1/', '/v1/chat/completions', {
      Authorization: 'Bearer secret',
    });
    expect(req.url).toBe('https://api.example.com/v1/chat/completions');
    expect(req.headers.Authorization).toBe('Bearer secret');
  });
});

describe('URL sanitization and validation', () => {
  it('blocks dangerous non-HTTP schemes like javascript: and data:', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('JAVASCRIPT:void(0)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeHttpUrl('file:///etc/passwd')).toBeNull();
  });

  it('normalizes bare domains and preserves valid http(s) URLs', () => {
    expect(sanitizeHttpUrl('example.com/docs')).toBe('https://example.com/docs');
    expect(sanitizeHttpUrl('https://openai.com/api?a=1')).toBe('https://openai.com/api?a=1');
    expect(sanitizeHttpUrl('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/');
  });

  it('validates relay base URLs consistently with proxy rules', () => {
    expect(validateBaseUrl('https://api.openai.com/v1')).toBeNull();
    expect(validateBaseUrl('ftp://example.com')).toBeTruthy();
    expect(validateBaseUrl('https://user:pass@example.com')).toBeTruthy();
    expect(validateBaseUrl('https://api.openai.com?key=1')).toBeTruthy();
  });

  it('decodes base64 data URLs to Blobs without fetch', async () => {
    const { blob, mime, ext } = dataUrlToBlob('data:image/png;base64,aGVsbG8=');
    expect(mime).toBe('image/png');
    expect(ext).toBe('png');
    expect(await blob.text()).toBe('hello');
  });
});
