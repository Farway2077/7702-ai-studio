import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAdapterForModel } from './adapters';
import type { RelayContext } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('image adapter request mapping', () => {
  it('omits unsupported GPT Image response format and style fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ b64_json: 'aGVsbG8=' }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const ctx: RelayContext = {
      baseUrl: 'https://api.example.com',
      apiKey: 'test-key',
      protocol: 'openai',
    };
    const adapter = getAdapterForModel(ctx, 'gpt-image-2');

    await adapter.generateImage(ctx, {
      prompt: 'A calm lake',
      model: 'gpt-image-2',
      n: 2,
      size: '1536x1024',
      quality: 'high',
      style: 'vivid',
      response_format: 'b64_json',
    });

    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({
      model: 'gpt-image-2',
      prompt: 'A calm lake',
      n: 2,
      size: '1536x1024',
      quality: 'high',
    });
  });

  it('maps Gemini dimensions into imageConfig', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ inlineData: { mimeType: 'image/png', data: 'aGVsbG8=' } }],
        },
      }],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const ctx: RelayContext = {
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: 'test-key',
      protocol: 'gemini',
    };
    const adapter = getAdapterForModel(ctx, 'gemini-3.1-flash-image');

    await adapter.generateImage(ctx, {
      prompt: 'A calm lake',
      model: 'gemini-3.1-flash-image',
      n: 1,
      size: '2752x1536',
    });

    const request = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.generationConfig.imageConfig).toEqual({
      aspectRatio: '16:9',
      imageSize: '2K',
    });
  });
});
