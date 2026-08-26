/**
 * API 适配器 — 统一 OpenAI 兼容接口 / Gemini / 火山方舟的调用方式
 *
 * 所有请求通过本地 Vite 代理 (/proxy) 转发，避免浏览器 CORS 限制。
 * 代理通过 X-Proxy-Target 头获取目标 baseUrl，路径去掉 /proxy 前缀后拼接到 baseUrl。
 *
 * 支持的协议：
 * - openai: OpenAI 兼容接口（/v1/chat/completions, /v1/images/generations, /v1/images/edits）
 * - gemini: Google Gemini 接口（/v1beta/models/{model}:generateContent）
 * - apimart: APIMart 异步任务接口（/v1/images/generations → /v1/tasks/{id} 轮询）
 * - volcengine: 火山方舟（OpenAI 兼容 + /api/v3/images/generations）
 *
 * 异步协议：部分中转站的图片生成接口会返回 task_id 而非直接返回图片，
 * 此时自动轮询 /v1/images/tasks/{task_id} 或 /v1/tasks/{task_id} 直到任务完成。
 */
import type {
  ApiAdapter,
  ApiProviderType,
  GeneratedImage,
  ImageQuality,
  ImageSize,
  ImageStyle,
  ModelInfo,
  RelayContext,
  VideoTaskResponse,
} from '../types';
import {
  getGeminiImageConfig,
  getImageModelCapabilities,
  inferImageModelFamily,
} from '../config/imageGeneration';
import {
  PER_MODEL_PROTOCOL_OPTIONS,
  FIXED_PROTOCOL_PROVIDER_IDS,
} from '../types';

// ==================== 代理辅助函数 ====================

/**
 * 判断是否应通过本地 /proxy 前缀转发请求。
 * - 开发模式（vite dev）：vite 中间件提供 /proxy
 * - 生产模式：server.mjs 提供 /proxy；若部署到纯静态主机则需另配反代
 * - 判断依据：开发模式用 import.meta.env.DEV；生产模式也走 /proxy（由 server.mjs 处理）
 */
function shouldUseProxy(): boolean {
  // 开发模式一定有代理；生产模式通过 /proxy 由 server.mjs 处理
  // 仅当部署到无 /proxy 端点的纯静态主机时为 false（此时直接请求目标会受 CORS 限制）
  if (typeof window === 'undefined') return false;
  // vite dev 或通过 server.mjs 部署时，location.pathname 通常为 /，走 /proxy
  // 这里始终返回 true，依赖部署侧提供 /proxy 端点
  return true;
}

function buildUrl(baseUrl: string, apiPath: string): string {
  const base = baseUrl.replace(/\/$/, '');
  const path = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (shouldUseProxy()) {
    return `/proxy${path}`;
  }
  return `${base}${path}`;
}

function proxyHeaders(baseUrl: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (shouldUseProxy()) {
    headers['X-Proxy-Target'] = baseUrl.replace(/\/$/, '');
  }
  return headers;
}

// ==================== 协议判定 ====================

/** 返回某模型实际生效的协议：优先单模型覆盖，否则用平台全局协议 */
export function effectiveProtocol(ctx: RelayContext, model = ''): ApiProviderType {
  const base = ctx.protocol || 'openai';
  const id = (ctx.id || '').toLowerCase();
  if (FIXED_PROTOCOL_PROVIDER_IDS.has(id)) return base;
  const overrides = ctx.modelProtocols;
  if (overrides) {
    const val = overrides[model.trim()];
    if (val && PER_MODEL_PROTOCOL_OPTIONS.includes(val)) return val;
  }
  return base;
}

/** 构造端点 URL：优先使用覆盖端点，否则用默认路径 */
function providerEndpointUrl(
  ctx: RelayContext,
  overrideKey: 'imageGenerationEndpoint' | 'imageEditEndpoint',
  defaultPath: string,
): string {
  const base = ctx.baseUrl.replace(/\/$/, '');
  const override = ctx[overrideKey]?.trim();
  if (override) {
    if (/^https?:\/\//i.test(override)) return override.replace(/\/$/, '');
    return buildUrl(base, override);
  }
  // 智能拼接：如果 baseUrl 已含 /v1 等前缀且默认路径也以同前缀开头，去重
  for (const prefix of ['/api/v3', '/v1beta', '/v1', '/v2']) {
    if (base.endsWith(prefix) && defaultPath.startsWith(`${prefix}/`)) {
      return buildUrl(base, defaultPath.slice(prefix.length));
    }
  }
  return buildUrl(base, defaultPath);
}

// ==================== 异步任务轮询 ====================

/** 从 API 响应中提取 task_id */
function extractTaskId(data: Record<string, unknown>): string | null {
  if (data.task_id) return String(data.task_id);
  if (data.id && String(data.id).startsWith('task')) return String(data.id);
  const nested = data.data;
  if (Array.isArray(nested) && nested.length > 0 && typeof nested[0] === 'object' && nested[0] !== null) {
    return extractTaskId(nested[0] as Record<string, unknown>);
  }
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return extractTaskId(nested as Record<string, unknown>);
  }
  return null;
}

/** 任务成功状态集合 */
const SUCCESS_STATUSES = new Set([
  'success', 'succeed', 'succeeded', 'completed', 'complete', 'done', 'finished', 'ok', 'ready',
]);
/** 任务失败状态集合 */
const FAILURE_STATUSES = new Set([
  'failure', 'failed', 'fail', 'error', 'errored', 'canceled', 'cancelled', 'timeout', 'rejected', 'expired',
]);

interface PollOptions {
  timeout?: number;
  interval?: number;
  initialDelay?: number;
  isApimart?: boolean;
  signal?: AbortSignal;
}

/** 轮询异步图片任务直到完成/失败/超时 */
async function waitForImageTask(
  ctx: RelayContext,
  taskId: string,
  opts: PollOptions = {},
): Promise<Record<string, unknown>> {
  const base = ctx.baseUrl.replace(/\/$/, '');
  const isApimart = opts.isApimart ?? ctx.protocol === 'apimart';

  // 构建轮询 URL：优先使用自定义端点覆盖
  function buildTaskUrl(overridePath?: string): string {
    if (overridePath) {
      // 支持完整 URL 或相对路径
      if (/^https?:\/\//i.test(overridePath)) {
        return overridePath.replace('{task_id}', taskId).replace('{taskId}', taskId);
      }
      const path = overridePath.replace('{task_id}', taskId).replace('{taskId}', taskId);
      return buildUrl(base, path.startsWith('/') ? path : `/${path}`);
    }
    // 默认路径逻辑
    const taskPath = isApimart
      ? (base.endsWith('/v1') ? `/tasks/${taskId}` : `/v1/tasks/${taskId}`)
      : (base.endsWith('/v1') ? `/images/tasks/${taskId}` : `/v1/images/tasks/${taskId}`);
    return buildUrl(base, taskPath);
  }

  // 备用路径：如果主路径失败，尝试另一个常见路径
  function getFallbackPath(): string | undefined {
    if (isApimart) return undefined; // apimart 已经很明确
    // 如果默认是 /v1/images/tasks，备用尝试 /v1/tasks
    return base.endsWith('/v1') ? `/tasks/${taskId}` : `/v1/tasks/${taskId}`;
  }

  const taskUrls = [buildTaskUrl(ctx.imageTaskEndpoint)];
  const fallbackPath = getFallbackPath();
  // 即使自定义了端点，也追加备用路径以便主路径 404 时自动回退
  if (fallbackPath) {
    taskUrls.push(buildUrl(base, fallbackPath));
  }

  const timeout = opts.timeout ?? 1800;
  const interval = opts.interval ?? 2;
  let initialDelay = opts.initialDelay ?? 0;
  const deadline = Date.now() + timeout * 1000;
  let lastPayload: Record<string, unknown> = {};
  let lastError: string | undefined;

  while (Date.now() < deadline) {
    if (initialDelay > 0) {
      await sleep(Math.min(initialDelay, (deadline - Date.now()) / 1000), opts.signal);
      initialDelay = 0;
      if (Date.now() >= deadline) break;
    }

    // 尝试所有 URL（主路径 + 备用路径），带重试
    let success = false;
    for (const taskUrl of taskUrls) {
      let retries = 0;
      const maxRetries = 3;
      while (retries <= maxRetries) {
        try {
          const res = await fetch(taskUrl, {
            headers: proxyHeaders(ctx.baseUrl, { Authorization: `Bearer ${ctx.apiKey}` }),
            signal: opts.signal,
          });
          if (!res.ok) {
            // 404 时尝试备用路径，其他错误直接抛出
            if (res.status === 404 && taskUrl !== taskUrls[taskUrls.length - 1]) {
              lastError = `轮询 404: ${taskUrl}`;
              break; // 尝试下一个 URL
            }
            const err = await res.text();
            throw new Error(`轮询任务状态失败 (${res.status}): ${err}`);
          }
          lastPayload = await res.json();
          success = true;
          break;
        } catch (e) {
          if (opts.signal?.aborted) throw abortError(opts.signal);
          const errMsg = e instanceof Error ? e.message : String(e);
          // 如果是网络错误（Failed to fetch），且还没用完重试次数
          if (retries < maxRetries && (errMsg.includes('fetch') || errMsg.includes('network') || errMsg.includes('Failed'))) {
            retries++;
            await sleep(Math.min(2 ** retries, 10), opts.signal); // 指数退避：1s, 2s, 4s
            continue;
          }
          // 最后一个 URL 且重试用完，抛出错误
          if (taskUrl === taskUrls[taskUrls.length - 1]) {
            throw new Error(`轮询任务失败: ${errMsg} (URL: ${taskUrl})`, { cause: e });
          }
          // 否则尝试下一个 URL
          lastError = errMsg;
          break;
        }
      }
      if (success) break;
    }

    if (!success) {
      throw new Error(`轮询任务失败: ${lastError || '所有路径均不可用'}`);
    }

    const taskData = (lastPayload.data && typeof lastPayload.data === 'object' && !Array.isArray(lastPayload.data))
      ? lastPayload.data as Record<string, unknown>
      : lastPayload;
    const status = String(taskData.status || taskData.task_status || taskData.state || taskData.task_state || '').toLowerCase();
    if (SUCCESS_STATUSES.has(status)) return lastPayload;
    if (FAILURE_STATUSES.has(status)) {
      const errorObj = typeof taskData.error === 'object' && taskData.error !== null ? taskData.error as Record<string, unknown> : {};
      const reason = taskData.fail_reason || taskData.message || errorObj.message || lastPayload.message || '生图任务失败';
      throw new Error(`生图任务失败：${reason}`);
    }
    await sleep(Math.min(interval, (deadline - Date.now()) / 1000), opts.signal);
  }
  const statusInfo = String(lastPayload?.status || lastPayload?.task_status || '未知');
  throw new Error(`生图任务超时（已等待 ${timeout} 秒），task_id=${taskId}，最后状态：${statusInfo}`);
}

function abortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

function sleep(seconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort);
      resolve();
    }, Math.max(0, seconds) * 1000);
    const handleAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

/** 从单个对象中提取图片 URL（支持 b64_json / url / image_url 等字段） */
function extractImageUrlFromItem(item: Record<string, unknown>): string {
  const b64 = item.b64_json;
  if (typeof b64 === 'string' && b64) return `data:image/png;base64,${b64}`;
  for (const key of ['url', 'image_url', 'output_url', 'download_url', 'image', 'file_url', 'uri']) {
    const val = item[key];
    if (typeof val === 'string' && val) return val;
  }
  return '';
}

/** 从数组提取图片（兼容对象数组与纯字符串数组） */
function extractImagesFromArray(arr: unknown[]): GeneratedImage[] {
  const images: GeneratedImage[] = [];
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (item !== null && typeof item === 'object') {
      const url = extractImageUrlFromItem(item as Record<string, unknown>);
      if (url) {
        const obj = item as Record<string, unknown>;
        images.push({
          id: `img-${Date.now()}-${i}`,
          url,
          revisedPrompt: obj.revised_prompt as string | undefined,
        });
      }
    } else if (typeof item === 'string' && item) {
      images.push({ id: `img-${Date.now()}-${i}`, url: item });
    }
  }
  return images;
}

/** 递归搜索对象中可能包含图片的字段 */
function extractImagesFromObject(obj: Record<string, unknown>, depth = 0): GeneratedImage[] {
  if (depth > 5) return [];
  // 常见的图片数据字段名
  const arrayFields = ['data', 'images', 'image_urls', 'output', 'outputs', 'result', 'results', 'items', 'files', 'urls'];
  for (const key of arrayFields) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const imgs = extractImagesFromArray(val);
      if (imgs.length > 0) return imgs;
      // 数组元素可能是嵌套对象，递归进去
      for (const item of val) {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const nested = extractImagesFromObject(item as Record<string, unknown>, depth + 1);
          if (nested.length > 0) return nested;
        }
      }
    } else if (val !== null && typeof val === 'object') {
      const nested = extractImagesFromObject(val as Record<string, unknown>, depth + 1);
      if (nested.length > 0) return nested;
    }
  }
  // 当前对象自身可能就是图片描述
  const directUrl = extractImageUrlFromItem(obj);
  if (directUrl) {
    return [{ id: `img-${Date.now()}-0`, url: directUrl, revisedPrompt: obj.revised_prompt as string | undefined }];
  }
  return [];
}

/** 从响应中提取图片数据（同步或异步轮询结果） */
function extractImageFromResponse(raw: Record<string, unknown>): GeneratedImage[] | null {
  const images = extractImagesFromObject(raw);
  return images.length > 0 ? images : null;
}

// ==================== OpenAI 兼容适配器 ====================
const openaiAdapter: ApiAdapter = {
  providerType: 'openai',

  async *chatStream(ctx, model, messages, signal) {
    const url = buildUrl(ctx.baseUrl, '/v1/chat/completions');
    const res = await fetch(url, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify({ model, messages, stream: true }),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`API 请求失败 (${res.status}): ${err}`);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('无法读取响应流');

    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') return;
          try {
            const json = JSON.parse(data);
            const delta = json.choices?.[0]?.delta?.content;
            if (delta) yield delta;
          } catch { /* skip malformed */ }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },

  async generateImage(ctx, params, signal) {
    if (params.referenceImage) {
      return generateImageWithReference(ctx, {
        model: params.model,
        prompt: params.prompt,
        referenceImage: params.referenceImage,
        n: params.n,
        size: params.size,
        quality: params.quality,
        style: params.style,
        response_format: params.response_format,
      }, signal);
    }

    const genUrl = providerEndpointUrl(ctx, 'imageGenerationEndpoint', '/v1/images/generations');
    const family = inferImageModelFamily(params.model);
    const capabilities = getImageModelCapabilities(params.model, ctx.protocol);
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      n: params.n,
      size: params.size,
    };
    if (family !== 'gpt-image') {
      body.response_format = params.response_format || 'b64_json';
    }
    if (params.quality) body.quality = params.quality;
    if (params.style && capabilities.supportsStyle) body.style = params.style;

    const res = await fetch(genUrl, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`图片生成失败 (${res.status}): ${err}`);
    }

    const raw = await res.json() as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

    // 异步协议：响应未含图片数据，尝试提取 task_id 并轮询
    const taskId = extractTaskId(raw);
    if (taskId) {
      const isApimart = ctx.protocol === 'apimart';
      const taskResult = await waitForImageTask(ctx, taskId, {
        isApimart,
        interval: isApimart ? 5 : 2,
        initialDelay: isApimart ? 10 : 0,
        signal,
      });
      const polledImages = extractImageFromResponse(taskResult);
      if (polledImages && polledImages.length > 0) return polledImages;
      throw new Error('异步生图任务完成但未返回图片数据');
    }

    throw new Error('图片生成接口未返回图片数据');
  },

  async listModels(ctx) {
    const url = buildUrl(ctx.baseUrl, '/v1/models');
    const res = await fetch(url, {
      headers: proxyHeaders(ctx.baseUrl, { Authorization: `Bearer ${ctx.apiKey}` }),
    });
    if (!res.ok) return getPresetModels('openai');
    const json = await res.json();
    return (json.data || []).map((m: { id: string }) => ({ id: m.id, name: m.id }));
  },

  async generateVideo(ctx, params, signal) {
    const url = buildUrl(ctx.baseUrl, '/v1/videos');
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
    };
    if (params.height) body.height = params.height;
    if (params.width) body.width = params.width;
    if (params.num_frames) body.num_frames = params.num_frames;
    if (params.frame_rate) body.frame_rate = params.frame_rate;
    if (params.seed !== undefined) body.seed = params.seed;
    if (params.negative_prompt) body.negative_prompt = params.negative_prompt;

    if (params.mode === 'image2video' && params.image) {
      body.image = params.image;
    }
    if ((params.mode === 'multiimage' || params.mode === 'keyframes') && params.extra_images) {
      body.extra_body = {
        image: params.extra_images,
        ...(params.mode === 'keyframes' ? { mode: 'keyframes' } : {}),
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`视频生成任务创建失败 (${res.status}): ${err}`);
    }

    return (await res.json()) as VideoTaskResponse;
  },

  async getVideoResult(ctx, taskId) {
    const url = buildUrl(ctx.baseUrl, `/v1/videos/${taskId}?_t=${Date.now()}`);
    const res = await fetch(url, {
      headers: proxyHeaders(ctx.baseUrl, {
        Authorization: `Bearer ${ctx.apiKey}`,
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`获取视频结果失败 (${res.status}): ${err}`);
    }
    return (await res.json()) as VideoTaskResponse;
  },

  async getVideoContent(ctx, taskId) {
    const contentUrl = buildUrl(ctx.baseUrl, `/v1/videos/${taskId}`);
    const res = await fetch(contentUrl, {
      headers: proxyHeaders(ctx.baseUrl, { Authorization: `Bearer ${ctx.apiKey}` }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`获取视频内容失败 (${res.status}): ${errText}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await res.json();
      const status = json.status as string | undefined;
      if (status && status !== 'completed' && status !== 'succeeded' && status !== 'done') {
        return null as unknown as string;
      }
      const url = json.url || json.video_url || json.download_url
        || json.data?.url || json.result?.url
        || json.task_result?.videos?.[0]?.url;
      if (url) return url;
      throw new Error('视频内容响应中未找到 URL');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
};

// ==================== Gemini 适配器 ====================
const geminiAdapter: ApiAdapter = {
  providerType: 'gemini',

  async *chatStream(ctx, model, messages, signal) {
    const modelName = model.startsWith('models/') ? model.slice(7) : model;
    const url = providerEndpointUrl(ctx, 'imageGenerationEndpoint', `/v1beta/models/${encodeURIComponent(modelName)}:streamGenerateContent`);

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: Array.isArray(m.content)
        ? m.content.map((c) => {
            if (c.type === 'text') return { text: c.text };
            if (c.type === 'image_url') return { inlineData: { mimeType: 'image/png', data: c.image_url.url.split(',')[1] || '' } };
            return { text: '' };
          })
        : [{ text: '' }],
    }));

    const res = await fetch(url, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify({ contents }),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Gemini API 请求失败 (${res.status}): ${err}`);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('无法读取响应流');
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') return;
          try {
            const json = JSON.parse(data);
            const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
            if (text) yield text;
          } catch { /* skip malformed */ }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },

  async generateImage(ctx, params, signal) {
    const modelName = params.model.startsWith('models/') ? params.model.slice(7) : params.model;
    const endpoint = providerEndpointUrl(ctx, 'imageGenerationEndpoint', `/v1beta/models/${encodeURIComponent(modelName)}:generateContent`);

    const parts: unknown[] = [{ text: params.prompt }];
    if (params.referenceImage) {
      const ref = params.referenceImage;
      if (ref.startsWith('data:image/')) {
        const [header, encoded] = ref.split(';base64,');
        const mimeType = header.replace('data:', '') || 'image/png';
        parts.push({ inlineData: { mimeType, data: encoded } });
      } else if (ref.startsWith('http')) {
        const inlineData = await fetchUrlAsInlineData(ref, signal);
        parts.push({ inlineData });
      }
    }

    const imageConfig = getGeminiImageConfig(params.size);
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          aspectRatio: imageConfig.aspectRatio,
          imageSize: imageConfig.imageSize,
        },
      },
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Gemini 图片生成失败 (${res.status}): ${err}`);
    }

    const raw = await res.json() as Record<string, unknown>;
    return extractGeminiImages(raw);
  },

  async listModels(ctx) {
    const url = buildUrl(ctx.baseUrl, '/v1beta/models');
    try {
      const res = await fetch(url, {
        headers: proxyHeaders(ctx.baseUrl, { Authorization: `Bearer ${ctx.apiKey}` }),
      });
      if (!res.ok) return getPresetModels('gemini');
      const json = await res.json();
      const models = (json.models || []) as Record<string, unknown>[];
      return models
        .filter((m) => String(m.supportedGenerationMethods || '').includes('generateContent'))
        .map((m) => ({ id: String(m.name || '').replace('models/', ''), name: String(m.displayName || m.name || '').replace('models/', '') }));
    } catch {
      return getPresetModels('gemini');
    }
  },

  async generateVideo(ctx, params, signal) {
    return openaiAdapter.generateVideo(ctx, params, signal);
  },
  async getVideoResult(ctx, taskId) {
    return openaiAdapter.getVideoResult(ctx, taskId);
  },
  async getVideoContent(ctx, taskId) {
    return openaiAdapter.getVideoContent(ctx, taskId);
  },
};

/** 将 http(s) URL 的图片下载并转为 Gemini inlineData（base64） */
async function fetchUrlAsInlineData(url: string, signal?: AbortSignal): Promise<{ mimeType: string; data: string }> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`下载参考图失败 (${res.status})`);
  const blob = await res.blob();
  const mimeType = blob.type || 'image/png';
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return { mimeType, data: btoa(binary) };
}

function extractGeminiImages(raw: Record<string, unknown>): GeneratedImage[] {
  const images: GeneratedImage[] = [];
  const candidates = raw.candidates as Record<string, unknown>[] | undefined;
  if (!Array.isArray(candidates)) return images;
  for (const candidate of candidates) {
    const content = candidate.content as Record<string, unknown> | undefined;
    const parts = content?.parts as Record<string, unknown>[] | undefined;
    if (!Array.isArray(parts)) continue;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const inlineData = part.inlineData as Record<string, unknown> | undefined;
      if (inlineData?.data) {
        const mimeType = String(inlineData.mimeType || 'image/png');
        images.push({
          id: `img-${Date.now()}-${images.length}`,
          url: `data:${mimeType};base64,${inlineData.data}`,
        });
      }
      const fileData = part.fileData as Record<string, unknown> | undefined;
      if (fileData?.fileUri) {
        images.push({
          id: `img-${Date.now()}-${images.length}`,
          url: String(fileData.fileUri),
        });
      }
    }
  }
  return images;
}

// ==================== APIMart 适配器（OpenAI 兼容 + 异步任务轮询） ====================
const apimartAdapter: ApiAdapter = {
  providerType: 'apimart',

  async *chatStream(ctx, model, messages, signal) {
    yield* openaiAdapter.chatStream(ctx, model, messages, signal);
  },

  async generateImage(ctx, params, signal) {
    const genUrl = providerEndpointUrl(ctx, 'imageGenerationEndpoint', '/v1/images/generations');
    const family = inferImageModelFamily(params.model);
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      n: params.n,
      size: params.size,
    };
    if (family !== 'gpt-image') {
      body.response_format = params.response_format || 'b64_json';
    }
    if (params.quality) body.quality = params.quality;
    if (params.referenceImage) {
      body.image_urls = [params.referenceImage];
    }

    const res = await fetch(genUrl, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`APIMart 图片生成失败 (${res.status}): ${err}`);
    }

    const raw = await res.json() as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

    // APIMart 异步协议：轮询 /v1/tasks/{task_id}
    const taskId = extractTaskId(raw);
    if (taskId) {
      const taskResult = await waitForImageTask(ctx, taskId, {
        isApimart: true,
        interval: 5,
        initialDelay: 10,
        signal,
      });
      const polledImages = extractImageFromResponse(taskResult);
      if (polledImages && polledImages.length > 0) return polledImages;
      throw new Error('APIMart 异步生图任务完成但未返回图片数据');
    }

    throw new Error('APIMart 图片生成接口未返回图片数据');
  },

  async listModels(ctx) {
    return openaiAdapter.listModels(ctx);
  },
  async generateVideo(ctx, params, signal) {
    return openaiAdapter.generateVideo(ctx, params, signal);
  },
  async getVideoResult(ctx, taskId) {
    return openaiAdapter.getVideoResult(ctx, taskId);
  },
  async getVideoContent(ctx, taskId) {
    return openaiAdapter.getVideoContent(ctx, taskId);
  },
};

// ==================== 火山方舟适配器 ====================
const volcengineAdapter: ApiAdapter = {
  providerType: 'volcengine',

  async *chatStream(ctx, model, messages, signal) {
    yield* openaiAdapter.chatStream(ctx, model, messages, signal);
  },

  async generateImage(ctx, params, signal) {
    if (params.referenceImage) {
      return generateImageWithReference(ctx, {
        model: params.model,
        prompt: params.prompt,
        referenceImage: params.referenceImage,
        n: params.n,
        size: params.size,
        quality: params.quality,
        style: params.style,
        response_format: params.response_format,
      }, signal);
    }
    // 火山方舟图片生成走 /api/v3/images/generations
    const genUrl = providerEndpointUrl(ctx, 'imageGenerationEndpoint', '/api/v3/images/generations');
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      size: params.size,
      response_format: params.response_format || 'url',
    };

    const res = await fetch(genUrl, {
      method: 'POST',
      headers: proxyHeaders(ctx.baseUrl, {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ctx.apiKey}`,
      }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`火山方舟图片生成失败 (${res.status}): ${err}`);
    }

    const raw = await res.json() as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

    // 异步协议：轮询任务
    const taskId = extractTaskId(raw);
    if (taskId) {
      const taskResult = await waitForImageTask(ctx, taskId, { isApimart: false, signal });
      const polledImages = extractImageFromResponse(taskResult);
      if (polledImages && polledImages.length > 0) return polledImages;
      throw new Error('异步生图任务完成但未返回图片数据');
    }

    throw new Error('火山方舟图片生成接口未返回图片数据');
  },

  async generateVideo(ctx, params, signal) {
    return openaiAdapter.generateVideo(ctx, params, signal);
  },
  async getVideoResult(ctx, taskId) {
    return openaiAdapter.getVideoResult(ctx, taskId);
  },
  async getVideoContent(ctx, taskId) {
    return openaiAdapter.getVideoContent(ctx, taskId);
  },
  async listModels(ctx) {
    try {
      return await openaiAdapter.listModels(ctx);
    } catch {
      return getPresetModels('volcengine');
    }
  },
};

// ==================== 预设模型 ====================
function getPresetModels(provider: ApiProviderType): ModelInfo[] {
  if (provider === 'openai') {
    return [
      { id: 'gpt-4o', name: 'GPT-4o', supportsVision: true },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', supportsVision: true },
      { id: 'gpt-4-turbo', name: 'GPT-4 Turbo', supportsVision: true },
      { id: 'dall-e-3', name: 'DALL·E 3', supportsImageGen: true },
      { id: 'gpt-4o-image', name: 'GPT-4o Image', supportsVision: true, supportsImageGen: true },
      { id: 'agnes-video-v2.0', name: 'Agnes Video V2.0', supportsVideoGen: true },
    ];
  }
  if (provider === 'gemini') {
    return [
      { id: 'gemini-3-pro-image-preview', name: 'Gemini 3 Pro Image', supportsVision: true, supportsImageGen: true },
      { id: 'gemini-3.1-flash-image-preview-2k', name: 'Gemini 3.1 Flash Image 2K', supportsVision: true, supportsImageGen: true },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', supportsVision: true },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', supportsVision: true },
    ];
  }
  return [
    { id: 'doubao-pro-32k', name: '豆包 Pro 32K' },
    { id: 'doubao-vision-pro', name: '豆包 Vision Pro', supportsVision: true },
    { id: 'seedance-1.0', name: 'Seedance 1.0', supportsImageGen: true },
    { id: 'agnes-video-v2.0', name: 'Agnes Video V2.0', supportsVideoGen: true },
  ];
}

// ==================== 图生图 ====================

/** 将 data URL 或 http(s) URL 转为 Blob；URL 形式会先 fetch 下载 */
async function toBlob(imageSource: string, signal?: AbortSignal): Promise<{ blob: Blob; filename: string }> {
  if (imageSource.startsWith('data:')) {
    return base64ToBlob(imageSource);
  }
  if (/^https?:\/\//i.test(imageSource)) {
    const res = await fetch(imageSource, { signal });
    if (!res.ok) throw new Error(`下载参考图失败 (${res.status})`);
    const blob = await res.blob();
    const mime = blob.type || 'image/png';
    const ext = mime.split('/')[1]?.split(';')[0] || 'png';
    return { blob, filename: `image.${ext}` };
  }
  throw new Error('不支持的参考图格式（需要 data URL 或 http(s) URL）');
}

function base64ToBlob(base64DataUrl: string): { blob: Blob; filename: string } {
  const parts = base64DataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch?.[1] || 'image/png';
  const ext = mime.split('/')[1] || 'png';
  const b64 = parts[1] || parts[0];
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), filename: `image.${ext}` };
}

async function generateImageWithReference(
  ctx: RelayContext,
  params: {
    model: string;
    prompt: string;
    referenceImage: string;
    n?: number;
    size?: ImageSize;
    quality?: ImageQuality;
    style?: ImageStyle;
    response_format?: string;
  },
  signal?: AbortSignal,
): Promise<GeneratedImage[]> {
  const proto = effectiveProtocol(ctx, params.model);
  if (proto === 'gemini') {
    return geminiAdapter.generateImage(ctx, {
      model: params.model,
      prompt: params.prompt,
      n: params.n || 1,
      size: (params.size || '1024x1024') as ImageSize,
      quality: params.quality,
      style: params.style,
      referenceImage: params.referenceImage,
    }, signal);
  }
  const editsError: Error[] = [];
  try {
    return await generateImageViaEdits(ctx, params, signal);
  } catch (e) {
    if (signal?.aborted) throw abortError(signal);
    editsError.push(e instanceof Error ? e : new Error(String(e)));
    try {
      return await generateImageViaChat(ctx, params, signal);
    } catch (e2) {
      const chatErr = e2 instanceof Error ? e2 : new Error(String(e2));
      throw new Error(
        `图生图失败：edits 接口报「${editsError[0].message}」；chat 接口报「${chatErr.message}」`,
        { cause: e2 },
      );
    }
  }
}

async function generateImageViaEdits(
  ctx: RelayContext,
  params: {
    model: string;
    prompt: string;
    referenceImage: string;
    n?: number;
    size?: ImageSize;
    quality?: ImageQuality;
    style?: ImageStyle;
    response_format?: string;
  },
  signal?: AbortSignal,
): Promise<GeneratedImage[]> {
  const url = providerEndpointUrl(ctx, 'imageEditEndpoint', '/v1/images/edits');
  const { blob, filename } = await toBlob(params.referenceImage, signal);

  const formData = new FormData();
  formData.append('image', blob, filename);
  formData.append('prompt', params.prompt);
  formData.append('model', params.model);
  if (params.n) formData.append('n', String(params.n));
  if (params.size) formData.append('size', params.size);
  if (params.quality) formData.append('quality', params.quality);
  if (params.style && getImageModelCapabilities(params.model, ctx.protocol).supportsStyle) {
    formData.append('style', params.style);
  }
  if (inferImageModelFamily(params.model) !== 'gpt-image') {
    formData.append('response_format', params.response_format || 'b64_json');
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: proxyHeaders(ctx.baseUrl, {
      Authorization: `Bearer ${ctx.apiKey}`,
    }),
    body: formData,
    signal,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`图片编辑失败 (${res.status}): ${err}`);
  }

  const raw = await res.json() as Record<string, unknown>;
  const images = extractImageFromResponse(raw);
  if (images && images.length > 0) return images;

  // 异步协议
  const taskId = extractTaskId(raw);
  if (taskId) {
    const taskResult = await waitForImageTask(ctx, taskId, { signal });
    const polledImages = extractImageFromResponse(taskResult);
    if (polledImages && polledImages.length > 0) return polledImages;
  }

  throw new Error('图片编辑接口未返回图片数据');
}

async function generateImageViaChat(
  ctx: RelayContext,
  params: { model: string; prompt: string; referenceImage: string },
  signal?: AbortSignal,
): Promise<GeneratedImage[]> {
  const url = buildUrl(ctx.baseUrl, '/v1/chat/completions');
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: params.prompt },
        { type: 'image_url', image_url: { url: params.referenceImage } },
      ],
    },
  ];

  const res = await fetch(url, {
    method: 'POST',
    headers: proxyHeaders(ctx.baseUrl, {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ctx.apiKey}`,
    }),
    body: JSON.stringify({ model: params.model, messages }),
    signal,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`图片生成失败 (${res.status}): ${err}`);
  }

  const json = await res.json();
  const message = json.choices?.[0]?.message;
  if (!message) throw new Error('无响应内容');

  return extractImagesFromChatResponse(message);
}

type ChatMessageContent = string | Array<{ type: string; text?: string; image_url?: { url: string } }>;

function extractImagesFromChatResponse(message: { content?: ChatMessageContent }): GeneratedImage[] {
  const images: GeneratedImage[] = [];
  const content = message.content;

  if (Array.isArray(content)) {
    for (let i = 0; i < content.length; i++) {
      const part = content[i];
      if (part.type === 'image_url' && part.image_url?.url) {
        images.push({
          id: `img-${Date.now()}-${i}`,
          url: part.image_url.url,
        });
      }
    }
  } else if (typeof content === 'string') {
    const mdRegex = /!\[.*?\]\((data:image\/[^;]+;base64,[^)]+|https?:\/\/[^)]+)\)/g;
    let match;
    while ((match = mdRegex.exec(content)) !== null) {
      images.push({ id: `img-${Date.now()}-${images.length}`, url: match[1] });
    }
    if (images.length === 0) {
      const b64Regex = /data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/g;
      while ((match = b64Regex.exec(content)) !== null) {
        images.push({ id: `img-${Date.now()}-${images.length}`, url: match[0] });
      }
    }
    if (images.length === 0) {
      const urlRegex = /https?:\/\/[^\s"')]+\.(?:png|jpg|jpeg|webp|gif)/gi;
      while ((match = urlRegex.exec(content)) !== null) {
        images.push({ id: `img-${Date.now()}-${images.length}`, url: match[0] });
      }
    }
  }

  return images;
}

// ==================== 适配器注册表 ====================
const adapters: Record<ApiProviderType, ApiAdapter> = {
  openai: openaiAdapter,
  gemini: geminiAdapter,
  apimart: apimartAdapter,
  volcengine: volcengineAdapter,
};

/** 根据协议获取适配器 */
export function getAdapter(type: ApiProviderType): ApiAdapter {
  return adapters[type] || openaiAdapter;
}

/** 根据中转站上下文 + 模型名获取适配器（考虑单模型协议覆盖） */
export function getAdapterForModel(ctx: RelayContext, model: string): ApiAdapter {
  const proto = effectiveProtocol(ctx, model);
  return getAdapter(proto);
}

/** 将 RelayConfig 转为 RelayContext */
export function toRelayContext(relay: {
  id?: string;
  baseUrl: string;
  apiKey: string;
  providerType: ApiProviderType;
  imageGenerationEndpoint?: string;
  imageEditEndpoint?: string;
  imageTaskEndpoint?: string;
  modelProtocols?: Partial<Record<string, ApiProviderType>>;
}): RelayContext {
  return {
    id: relay.id,
    baseUrl: relay.baseUrl,
    apiKey: relay.apiKey,
    protocol: relay.providerType,
    imageGenerationEndpoint: relay.imageGenerationEndpoint,
    imageEditEndpoint: relay.imageEditEndpoint,
    imageTaskEndpoint: relay.imageTaskEndpoint,
    modelProtocols: relay.modelProtocols,
  };
}

export { getPresetModels };
