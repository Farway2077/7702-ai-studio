import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAdapterForModel, testRelayConnection } from './adapters';
import type { RelayContext } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
});

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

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

describe('chat streaming and auth fixes', () => {
  it('deduplicates /v1 in OpenAI chatStream and flushes trailing buffer chunks', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hello"}}]}\n',
        'data:{"choices":[{"delta":{"content":" world"}}]}',
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const ctx: RelayContext = {
      baseUrl: 'https://relay.example.com/v1',
      apiKey: 'sk-test',
      protocol: 'openai',
    };
    const adapter = getAdapterForModel(ctx, 'gpt-4o');
    const chunks: string[] = [];
    for await (const delta of adapter.chatStream(ctx, 'gpt-4o', [
      { role: 'user', content: [{ type: 'text', text: 'hi' }] },
    ])) {
      chunks.push(delta);
    }

    expect(fetchMock.mock.calls[0][0]).toBe('https://relay.example.com/v1/chat/completions');
    expect(chunks.join('')).toBe('Hello world');
  });

  it('streams Gemini with ?alt=sse, x-goog-api-key only on official host, and ignores imageGenerationEndpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"thinking","thought":true},{"text":"你好"}]}}]}\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"，世界"}]}}]}\n',
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const ctx: RelayContext = {
      baseUrl: 'https://generativelanguage.googleapis.com',
      apiKey: 'AIzaTestKey',
      protocol: 'gemini',
      imageGenerationEndpoint: '/v1beta/models/custom-image:generateContent',
    };
    const adapter = getAdapterForModel(ctx, 'gemini-2.5-flash');
    const chunks: string[] = [];
    for await (const delta of adapter.chatStream(ctx, 'gemini-2.5-flash', [
      { role: 'system', content: [{ type: 'text', text: 'Be helpful' }] },
      { role: 'user', content: [{ type: 'text', text: 'Hi' }] },
    ])) {
      chunks.push(delta);
    }

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse');
    expect(headers['x-goog-api-key']).toBe('AIzaTestKey');
    expect(headers.Authorization).toBeUndefined();
    expect(JSON.parse(String(init.body)).systemInstruction).toEqual({
      parts: [{ text: 'Be helpful' }],
    });
    expect(chunks.join('')).toBe('你好，世界');
  });

  it('reports real HTTP errors in testRelayConnection and infers capabilities on success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              { id: 'gpt-4o' },
              { id: 'dall-e-3' },
              { id: 'sora-2-video' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const ctx: RelayContext = {
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'bad-key',
      protocol: 'openai',
    };

    const fail = await testRelayConnection(ctx);
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.error).toContain('Invalid API key');

    const ok = await testRelayConnection({ ...ctx, apiKey: 'good-key' });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.models).toEqual([
        { id: 'gpt-4o', name: 'gpt-4o', supportsVision: true },
        { id: 'dall-e-3', name: 'dall-e-3', supportsVision: true, supportsImageGen: true },
        { id: 'sora-2-video', name: 'sora-2-video', supportsVideoGen: true },
      ]);
    }
  });
});
