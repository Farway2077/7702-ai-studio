import { afterEach, describe, expect, it, vi } from 'vitest';
import { sanitizeLoadedCanvases } from './canvasStore';
import { runGenerator } from '../api/canvasAPI';
import type { RelayConfig } from '../types';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('persisted workspace recovery', () => {
  it('recovers stuck canvas generating nodes on reload', () => {
    const recovered = sanitizeLoadedCanvases([
      {
        id: 'cv-1',
        title: '测试画布',
        view: { x: 0, y: 0, scale: 1 },
        createdAt: 1,
        updatedAt: 1,
        nodes: [
          {
            id: 'n1',
            type: 'ai-image',
            x: 0,
            y: 0,
            width: 300,
            height: 200,
            content: 'sunset',
            genStatus: 'generating',
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: 'n2',
            type: 'ai',
            x: 10,
            y: 10,
            width: 300,
            height: 120,
            content: 'hello',
            isStreaming: true,
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: 'n3',
            type: 'ai-video',
            x: 20,
            y: 20,
            width: 320,
            height: 280,
            content: 'flying drone',
            videoStatus: 'in_progress',
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
    ]);

    expect(recovered[0].nodes[0].genStatus).toBe('idle');
    expect(recovered[0].nodes[1].isStreaming).toBe(false);
    expect(recovered[0].nodes[2].videoStatus).toBe('idle');
  });
});

describe('canvas image generator latency', () => {
  it('resolves immediately when the API responds without artificial polling delay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ b64_json: 'aGVsbG8=' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const relay: RelayConfig = {
      id: 'r1',
      name: 'Test',
      baseUrl: 'https://api.example.com',
      apiKey: 'sk-test',
      providerType: 'openai',
      models: [],
      createdAt: Date.now(),
    };

    const result = await runGenerator(
      { prompt: 'cat', model: 'dall-e-3', size: '1024x1024', n: 1 },
      relay,
    );

    expect(result.error).toBeUndefined();
    expect(result.images).toHaveLength(1);
    expect(result.runMs).toBeLessThan(500);
  });
});
