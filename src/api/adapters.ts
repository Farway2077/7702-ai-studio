/**
 * API 适配器 — 统一 OpenAI 兼容接口 / Gemini / APIMart / 火山方舟的调用方式
 *
 * 浏览器端所有请求通过本地代理 (/proxy) 转发，避免 CORS 与 CSP 限制。
 * 代理通过 X-Proxy-Target 头获取目标 origin/baseUrl，路径去掉 /proxy 前缀后拼接到目标地址。
 *
 * 支持的协议：
 * - openai: OpenAI 兼容接口（/v1/chat/completions, /v1/images/generations, /v1/images/edits）
 * - gemini: Google Gemini 接口（/v1beta/models/{model}:streamGenerateContent / :generateContent）
 * - apimart: APIMart 异步任务接口（/v1/images/generations → /v1/tasks/{id} 轮询）
 * - volcengine: 火山方舟（OpenAI 兼容 + /api/v3/images/generations）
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
import { abortError, sleepMs } from '../utils/async';
import { buildProviderRequest, dataUrlToBlob, fetchMediaBlob } from '../utils/url';

// ==================== 请求与错误处理辅助 ====================

function formatUpstreamError(prefix: string, status: number, rawBody: string): string {
  const trimmed = rawBody.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const nested = parsed.error as Record<string, unknown> | string | undefined;
      const msg =
        (typeof nested === 'string' ? nested : nested?.message) ||
        parsed.message ||
        parsed.detail;
      if (typeof msg === 'string' && msg.trim()) {
        return `${prefix} (${status}): ${msg.trim()}`;
      }
    } catch {
      // 非 JSON 文本直接截断展示
    }
    const snippet = trimmed.length > 320 ? `${trimmed.slice(0, 320)}…` : trimmed;
    return `${prefix} (${status}): ${snippet}`;
  }
  return `${prefix} (${status})`;
}

function isOfficialGeminiBase(baseUrl: string): boolean {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase();
    return hostname === 'generativelanguage.googleapis.com' || hostname.endsWith('.googleapis.com');
  } catch {
    return false;
  }
}

function geminiAuthHeaders(ctx: RelayContext, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (ctx.apiKey) {
    headers['x-goog-api-key'] = ctx.apiKey;
    if (!isOfficialGeminiBase(ctx.baseUrl)) {
      headers.Authorization = `Bearer ${ctx.apiKey}`;
    }
  }
  return headers;
}

function openaiAuthHeaders(ctx: RelayContext, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (ctx.apiKey) {
    headers.Authorization = `Bearer ${ctx.apiKey}`;
  }
  return headers;
}

function inferModelInfo(id: string, displayName?: string): ModelInfo {
  const lower = id.toLowerCase();
  const family = inferImageModelFamily(id);
  const supportsImageGen =
    family !== 'generic' ||
    /(?:^|[-_/])(flux|ideogram|midjourney|seedream|kolors|recraft|sdxl|stable-diffusion|jimeng|cogview|wanx-?v?\d*[-_]?image|qwen-image)(?:$|[-_./\d])/.test(lower);
  const supportsVideoGen =
    /(?:^|[-_/])(sora|veo|kling|runway|luma|pika|vidu|hailuo|seedance|agnes-video|cogvideo|wan2?\.\d|minimax-video|video-gen)/.test(lower) ||
    lower.includes('-video') ||
    lower.includes('_video');
  const supportsVision =
    supportsImageGen ||
    /(?:gpt-4o|gpt-4\.1|gpt-5|o3|o4|claude-3|claude-4|gemini-|qwen.*vl|glm-4v|vision|pixtral|llava|internvl|doubao-vision|doubao-1\.5-vision)/.test(lower);

  return {
    id,
    name: displayName || id,
    ...(supportsVision ? { supportsVision: true } : {}),
    ...(supportsImageGen ? { supportsImageGen: true } : {}),
    ...(supportsVideoGen ? { supportsVideoGen: true } : {}),
  };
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

/** 构造端点请求（支持自定义端点覆盖，自动去重版本前缀并走 /proxy） */
function providerEndpointRequest(
  ctx: RelayContext,
  overrideKey: 'imageGenerationEndpoint' | 'imageEditEndpoint',
  defaultPath: string,
  extraHeaders?: Record<string, string>,
): { url: string; headers: Record<string, string> } {
  const override = ctx[overrideKey]?.trim();
  return buildProviderRequest(ctx.baseUrl, override || defaultPath, extraHeaders);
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

const SUCCESS_STATUSES = new Set([
  'success', 'succeed', 'succeeded', 'completed', 'complete', 'done', 'finished', 'ok', 'ready',
]);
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
  const isApimart = opts.isApimart ?? ctx.protocol === 'apimart';
  const auth = openaiAuthHeaders(ctx);

  const primaryPath = ctx.imageTaskEndpoint?.trim()
    ? ctx.imageTaskEndpoint.trim().replace('{task_id}', taskId).replace('{taskId}', taskId)
    : isApimart
      ? `/v1/tasks/${taskId}`
      : `/v1/images/tasks/${taskId}`;

  const requests = [buildProviderRequest(ctx.baseUrl, primaryPath, auth)];
  if (!isApimart) {
    const fallbackReq = buildProviderRequest(ctx.baseUrl, `/v1/tasks/${taskId}`, auth);
    if (fallbackReq.url !== requests[0].url) {
      requests.push(fallbackReq);
    }
  }

  const timeout = opts.timeout ?? 1800;
  const interval = opts.interval ?? 2;
  let initialDelay = opts.initialDelay ?? 0;
  const deadline = Date.now() + timeout * 1000;
  let lastPayload: Record<string, unknown> = {};
  let lastError: string | undefined;

  while (Date.now() < deadline) {
    if (initialDelay > 0) {
      await sleepMs(Math.min(initialDelay * 1000, deadline - Date.now()), opts.signal);
      initialDelay = 0;
      if (Date.now() >= deadline) break;
    }

    let success = false;
    for (let i = 0; i < requests.length; i++) {
      const targetReq = requests[i];
      const isLast = i === requests.length - 1;
      let retries = 0;
      const maxRetries = 3;
      while (retries <= maxRetries) {
        try {
          const res = await fetch(targetReq.url, {
            headers: targetReq.headers,
            signal: opts.signal,
          });
          if (!res.ok) {
            if (res.status === 404 && !isLast) {
              lastError = `轮询 404: ${targetReq.url}`;
              break;
            }
            const err = await res.text();
            throw new Error(formatUpstreamError('轮询任务状态失败', res.status, err));
          }
          lastPayload = (await res.json()) as Record<string, unknown>;
          success = true;
          break;
        } catch (e) {
          if (opts.signal?.aborted) throw abortError(opts.signal);
          const errMsg = e instanceof Error ? e.message : String(e);
          if (retries < maxRetries && (errMsg.includes('fetch') || errMsg.includes('network') || errMsg.includes('Failed'))) {
            retries++;
            await sleepMs(Math.min(2 ** retries, 10) * 1000, opts.signal);
            continue;
          }
          if (isLast) {
            throw new Error(`轮询任务失败: ${errMsg}`, { cause: e });
          }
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
    await sleepMs(Math.min(interval * 1000, deadline - Date.now()), opts.signal);
  }
  const statusInfo = String(lastPayload?.status || lastPayload?.task_status || '未知');
  throw new Error(`生图任务超时（已等待 ${timeout} 秒），task_id=${taskId}，最后状态：${statusInfo}`);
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

function extractImagesFromObject(obj: Record<string, unknown>, depth = 0): GeneratedImage[] {
  if (depth > 5) return [];
  const arrayFields = ['data', 'images', 'image_urls', 'output', 'outputs', 'result', 'results', 'items', 'files', 'urls'];
  for (const key of arrayFields) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const imgs = extractImagesFromArray(val);
      if (imgs.length > 0) return imgs;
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
  const directUrl = extractImageUrlFromItem(obj);
  if (directUrl) {
    return [{ id: `img-${Date.now()}-0`, url: directUrl, revisedPrompt: obj.revised_prompt as string | undefined }];
  }
  return [];
}

function extractImageFromResponse(raw: Record<string, unknown>): GeneratedImage[] | null {
  const images = extractImagesFromObject(raw);
  return images.length > 0 ? images : null;
}

// ==================== SSE 流解析辅助 ====================

function extractSseData(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith('data:')) return null;
  return trimmed.slice(5).trim();
}

function extractGeminiCandidateText(json: Record<string, unknown>): string {
  const candidates = json.candidates as Array<Record<string, unknown>> | undefined;
  const content = candidates?.[0]?.content as Record<string, unknown> | undefined;
  const parts = content?.parts as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(parts)) return '';
  let out = '';
  for (const part of parts) {
    if (part.thought === true) continue;
    if (typeof part.text === 'string' && part.text) {
      out += part.text;
    }
  }
  return out;
}

// ==================== OpenAI 兼容适配器 ====================
const openaiAdapter: ApiAdapter = {
  providerType: 'openai',

  async *chatStream(ctx, model, messages, signal) {
    const req = buildProviderRequest(
      ctx.baseUrl,
      '/v1/chat/completions',
      openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );
    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify({ model, messages, stream: true }),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('API 请求失败', res.status, err));
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
      const json = (await res.json()) as Record<string, unknown>;
      const choices = json.choices as Array<{ message?: { content?: string } }> | undefined;
      const content = choices?.[0]?.message?.content;
      if (typeof content === 'string' && content) {
        yield content;
        return;
      }
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('无法读取响应流');

    const decoder = new TextDecoder();
    let buffer = '';

    const parseLine = (line: string): { done: boolean; delta?: string } => {
      const data = extractSseData(line);
      if (data === null) return { done: false };
      if (data === '[DONE]') return { done: true };
      try {
        const json = JSON.parse(data) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = json.choices?.[0]?.delta?.content;
        return { done: false, delta: delta || undefined };
      } catch {
        return { done: false };
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const parsed = parseLine(line);
          if (parsed.done) return;
          if (parsed.delta) yield parsed.delta;
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split('\n')) {
          const parsed = parseLine(line);
          if (parsed.done) return;
          if (parsed.delta) yield parsed.delta;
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

    const req = providerEndpointRequest(
      ctx,
      'imageGenerationEndpoint',
      '/v1/images/generations',
      openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );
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

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('图片生成失败', res.status, err));
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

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
    const req = buildProviderRequest(ctx.baseUrl, '/v1/models', openaiAuthHeaders(ctx));
    const res = await fetch(req.url, { headers: req.headers });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('拉取模型列表失败', res.status, err));
    }
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data || [])
      .filter((m) => m && typeof m.id === 'string' && m.id.trim())
      .map((m) => inferModelInfo(m.id.trim()));
  },

  async generateVideo(ctx, params, signal) {
    const req = buildProviderRequest(
      ctx.baseUrl,
      '/v1/videos',
      openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );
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

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('视频生成任务创建失败', res.status, err));
    }

    return (await res.json()) as VideoTaskResponse;
  },

  async getVideoResult(ctx, taskId) {
    const req = buildProviderRequest(
      ctx.baseUrl,
      `/v1/videos/${encodeURIComponent(taskId)}?_t=${Date.now()}`,
      openaiAuthHeaders(ctx, {
        'Cache-Control': 'no-cache, no-store',
        Pragma: 'no-cache',
      }),
    );
    const res = await fetch(req.url, { headers: req.headers });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('获取视频结果失败', res.status, err));
    }
    return (await res.json()) as VideoTaskResponse;
  },

  async getVideoContent(ctx, taskId) {
    const req = buildProviderRequest(
      ctx.baseUrl,
      `/v1/videos/${encodeURIComponent(taskId)}`,
      openaiAuthHeaders(ctx),
    );
    const res = await fetch(req.url, { headers: req.headers });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(formatUpstreamError('获取视频内容失败', res.status, errText));
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as Record<string, unknown>;
      const status = json.status as string | undefined;
      if (status && status !== 'completed' && status !== 'succeeded' && status !== 'done') {
        return '';
      }
      const dataObj = json.data as { url?: string } | undefined;
      const resultObj = json.result as { url?: string } | undefined;
      const taskResult = json.task_result as { videos?: Array<{ url?: string }> } | undefined;
      const url =
        (json.url as string | undefined) ||
        (json.video_url as string | undefined) ||
        (json.download_url as string | undefined) ||
        dataObj?.url ||
        resultObj?.url ||
        taskResult?.videos?.[0]?.url;
      if (url) return url;
      throw new Error('视频内容响应中未找到 URL');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
};

// ==================== Gemini 适配器 ====================

async function buildGeminiPartFromImageUrl(url: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  if (url.startsWith('data:')) {
    const commaIdx = url.indexOf(',');
    const header = commaIdx >= 0 ? url.slice(0, commaIdx) : '';
    const data = commaIdx >= 0 ? url.slice(commaIdx + 1) : '';
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const mimeType = mimeMatch?.[1] || 'image/png';
    return { inlineData: { mimeType, data } };
  }
  if (/^https?:\/\//i.test(url)) {
    const inlineData = await fetchUrlAsInlineData(url, signal);
    return { inlineData };
  }
  return { text: '' };
}

const geminiAdapter: ApiAdapter = {
  providerType: 'gemini',

  async *chatStream(ctx, model, messages, signal) {
    const modelName = model.startsWith('models/') ? model.slice(7) : model;
    const req = buildProviderRequest(
      ctx.baseUrl,
      `/v1beta/models/${encodeURIComponent(modelName)}:streamGenerateContent?alt=sse`,
      geminiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );

    const systemTexts: string[] = [];
    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [];

    for (const m of messages) {
      if (m.role === 'system') {
        const text = Array.isArray(m.content)
          ? m.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n')
          : '';
        if (text) systemTexts.push(text);
        continue;
      }

      const parts: Array<Record<string, unknown>> = [];
      if (Array.isArray(m.content)) {
        for (const c of m.content) {
          if (c.type === 'text') {
            parts.push({ text: c.text });
          } else if (c.type === 'image_url' && c.image_url?.url) {
            parts.push(await buildGeminiPartFromImageUrl(c.image_url.url, signal));
          }
        }
      }
      if (parts.length === 0) parts.push({ text: '' });
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }

    const payload: Record<string, unknown> = { contents };
    if (systemTexts.length > 0) {
      payload.systemInstruction = { parts: [{ text: systemTexts.join('\n\n') }] };
    }

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('Gemini API 请求失败', res.status, err));
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
      const raw = (await res.json()) as Record<string, unknown> | Array<Record<string, unknown>>;
      const items = Array.isArray(raw) ? raw : [raw];
      for (const item of items) {
        const text = extractGeminiCandidateText(item);
        if (text) yield text;
      }
      return;
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('无法读取响应流');
    const decoder = new TextDecoder();
    let buffer = '';

    const parseLine = (line: string): { done: boolean; text?: string } => {
      const data = extractSseData(line);
      if (data === null) return { done: false };
      if (data === '[DONE]') return { done: true };
      try {
        const json = JSON.parse(data) as Record<string, unknown>;
        const text = extractGeminiCandidateText(json);
        return { done: false, text: text || undefined };
      } catch {
        return { done: false };
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const parsed = parseLine(line);
          if (parsed.done) return;
          if (parsed.text) yield parsed.text;
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const line of buffer.split('\n')) {
          const parsed = parseLine(line);
          if (parsed.done) return;
          if (parsed.text) yield parsed.text;
        }
      }
    } finally {
      reader.releaseLock();
    }
  },

  async generateImage(ctx, params, signal) {
    const modelName = params.model.startsWith('models/') ? params.model.slice(7) : params.model;
    const override = ctx.imageGenerationEndpoint?.trim();
    const resolvedOverride = override
      ? override.replace('{model}', encodeURIComponent(modelName))
      : undefined;
    const req = buildProviderRequest(
      ctx.baseUrl,
      resolvedOverride || `/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
      geminiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );

    const parts: unknown[] = [{ text: params.prompt }];
    if (params.referenceImage) {
      parts.push(await buildGeminiPartFromImageUrl(params.referenceImage, signal));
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

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('Gemini 图片生成失败', res.status, err));
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const images = extractGeminiImages(raw);
    if (images.length === 0) {
      const textHint = extractGeminiCandidateText(raw);
      throw new Error(textHint ? `模型未返回图片：${textHint.slice(0, 160)}` : 'Gemini 未返回图片数据');
    }
    return images;
  },

  async listModels(ctx) {
    const req = buildProviderRequest(ctx.baseUrl, '/v1beta/models', geminiAuthHeaders(ctx));
    const res = await fetch(req.url, { headers: req.headers });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('拉取 Gemini 模型列表失败', res.status, err));
    }
    const json = (await res.json()) as { models?: Array<Record<string, unknown>> };
    const models = json.models || [];
    return models
      .filter((m) => String(m.supportedGenerationMethods || '').includes('generateContent'))
      .map((m) => {
        const id = String(m.name || '').replace(/^models\//, '');
        const displayName = String(m.displayName || id).replace(/^models\//, '');
        return inferModelInfo(id, displayName);
      });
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

/** 将 http(s) URL 的图片通过代理下载并转为 Gemini inlineData（base64） */
async function fetchUrlAsInlineData(url: string, signal?: AbortSignal): Promise<{ mimeType: string; data: string }> {
  const blob = await fetchMediaBlob(url, signal);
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
    for (const part of parts) {
      const inlineData = (part.inlineData ?? part.inline_data) as Record<string, unknown> | undefined;
      if (inlineData?.data) {
        const mimeType = String(inlineData.mimeType || inlineData.mime_type || 'image/png');
        images.push({
          id: `img-${Date.now()}-${images.length}`,
          url: `data:${mimeType};base64,${inlineData.data}`,
        });
      }
      const fileData = (part.fileData ?? part.file_data) as Record<string, unknown> | undefined;
      const fileUri = fileData?.fileUri ?? fileData?.file_uri;
      if (fileUri) {
        images.push({
          id: `img-${Date.now()}-${images.length}`,
          url: String(fileUri),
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
    const req = providerEndpointRequest(
      ctx,
      'imageGenerationEndpoint',
      '/v1/images/generations',
      openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );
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
    if (params.referenceImage) {
      body.image_urls = [params.referenceImage];
    }

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('APIMart 图片生成失败', res.status, err));
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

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
    const req = providerEndpointRequest(
      ctx,
      'imageGenerationEndpoint',
      '/api/v3/images/generations',
      openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
    );
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      size: params.size,
      response_format: params.response_format || 'url',
    };

    const res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(formatUpstreamError('火山方舟图片生成失败', res.status, err));
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const images = extractImageFromResponse(raw);
    if (images && images.length > 0) return images;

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
    return openaiAdapter.listModels(ctx);
  },
};

// ==================== 预设模型 ====================
function getPresetModels(provider: ApiProviderType): ModelInfo[] {
  if (provider === 'openai' || provider === 'apimart') {
    return [
      { id: 'gpt-4o', name: 'GPT-4o', supportsVision: true },
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini', supportsVision: true },
      { id: 'gpt-4-turbo', name: 'GPT-4 Turbo', supportsVision: true },
      { id: 'dall-e-3', name: 'DALL·E 3', supportsImageGen: true },
      { id: 'gpt-image-1', name: 'GPT Image 1', supportsVision: true, supportsImageGen: true },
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

async function toBlob(imageSource: string, signal?: AbortSignal): Promise<{ blob: Blob; filename: string }> {
  if (imageSource.startsWith('data:')) {
    const { blob, ext } = dataUrlToBlob(imageSource);
    return { blob, filename: `image.${ext}` };
  }
  if (/^https?:\/\//i.test(imageSource) || imageSource.startsWith('blob:')) {
    const blob = await fetchMediaBlob(imageSource, signal);
    const mime = blob.type || 'image/png';
    const ext = mime.split('/')[1]?.split(';')[0] || 'png';
    return { blob, filename: `image.${ext}` };
  }
  throw new Error('不支持的参考图格式（需要 data URL 或 http(s) URL）');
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
  const req = providerEndpointRequest(
    ctx,
    'imageEditEndpoint',
    '/v1/images/edits',
    openaiAuthHeaders(ctx),
  );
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

  const res = await fetch(req.url, {
    method: 'POST',
    headers: req.headers,
    body: formData,
    signal,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(formatUpstreamError('图片编辑失败', res.status, err));
  }

  const raw = (await res.json()) as Record<string, unknown>;
  const images = extractImageFromResponse(raw);
  if (images && images.length > 0) return images;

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
  const req = buildProviderRequest(
    ctx.baseUrl,
    '/v1/chat/completions',
    openaiAuthHeaders(ctx, { 'Content-Type': 'application/json' }),
  );
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: params.prompt },
        { type: 'image_url', image_url: { url: params.referenceImage } },
      ],
    },
  ];

  const res = await fetch(req.url, {
    method: 'POST',
    headers: req.headers,
    body: JSON.stringify({ model: params.model, messages }),
    signal,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(formatUpstreamError('图片生成失败', res.status, err));
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: ChatMessageContent } }>;
  };
  const message = json.choices?.[0]?.message;
  if (!message) throw new Error('无响应内容');

  const images = extractImagesFromChatResponse(message);
  if (images.length === 0) throw new Error('对话响应中未包含图片');
  return images;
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

// ==================== 连接测试 ====================

export async function testRelayConnection(ctx: RelayContext): Promise<
  | { ok: true; models: ModelInfo[]; latencyMs: number }
  | { ok: false; error: string; latencyMs: number }
> {
  const startedAt = Date.now();
  try {
    const adapter = getAdapter(ctx.protocol);
    const models = await adapter.listModels(ctx);
    return { ok: true, models, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '连接测试失败',
      latencyMs: Date.now() - startedAt,
    };
  }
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
