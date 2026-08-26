/**
 * Canvas API 层 —— 仿照 D:\Infinite-Canvas 参考项目的 API 调用风格
 *
 * 提供统一的任务创建、轮询、错误处理、日志记录等能力。
 * 内部通过现有 adapter 调用实际 API，对外暴露参考项目风格的接口。
 */
import { getAdapterForModel, toRelayContext } from './adapters';
import type {
  RelayConfig,
  ImageGenParams,
  ImageSize,
  ImageQuality,
  ImageStyle,
  GeneratedImage,
  VideoGenParams,
  VideoTaskResponse,
} from '../types';

// ==================== 错误处理（仿照参考项目）====================

export function apiErrorMessage(data: unknown, fallback = '请求失败'): string {
  if (!data) return fallback;
  if (typeof data === 'string') return data || fallback;

  const record = data as Record<string, unknown>;
  const detail = record.detail ?? record.error ?? record.message;

  if (typeof detail === 'string') return detail || fallback;

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        const loc = Array.isArray(item?.loc)
          ? item.loc.filter((x: unknown) => x !== 'body').join('.')
          : '';
        const msg = item?.msg || item?.message || JSON.stringify(item);
        return loc ? `${loc}: ${msg}` : msg;
      })
      .filter(Boolean);
    return messages.join('\n') || fallback;
  }

  if (detail && typeof detail === 'object') {
    const d = detail as Record<string, unknown>;
    return (d.message as string) || (d.msg as string) || JSON.stringify(detail);
  }

  try {
    return JSON.stringify(data);
  } catch {
    return fallback;
  }
}

export async function responseErrorMessage(response: Response, fallback = '请求失败'): Promise<string> {
  try {
    const data = await response.clone().json();
    return apiErrorMessage(data, fallback);
  } catch {
    try {
      const text = await response.text();
      return text || fallback;
    } catch {
      return fallback;
    }
  }
}

// ==================== 任务状态管理（前端模拟后端任务）====================

export type TaskStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'canceled';

export interface CanvasImageTask {
  task_id: string;
  status: TaskStatus;
  result?: { images: GeneratedImage[] };
  error?: string;
  startedAt: number;
}

const taskStore = new Map<string, CanvasImageTask>();
const activePolls = new Set<string>();

function abortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort);
      resolve();
    }, ms);
    const handleAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal));
    };
    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

function genTaskId(): string {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 清理过期的任务（保留 10 分钟） */
function pruneTasks(): void {
  const now = Date.now();
  for (const [id, task] of taskStore) {
    if (now - task.startedAt > 600_000) {
      taskStore.delete(id);
      activePolls.delete(id);
    }
  }
}

// ==================== 图片生成任务（仿照参考项目 createCanvasImageTask / pollCanvasImageTask）====================

export interface ImageTaskPayload {
  prompt: string;
  model: string;
  size: ImageSize;
  n?: number;
  quality?: ImageQuality;
  style?: ImageStyle;
  response_format?: 'url' | 'b64_json';
  referenceImage?: string;
}

/**
 * 创建图片生成任务（仿照参考项目 createCanvasImageTask）
 * 立即返回 task_id，异步在后台执行生图
 */
export async function createCanvasImageTask(
  payload: ImageTaskPayload,
  relay: RelayConfig,
  signal?: AbortSignal,
): Promise<CanvasImageTask> {
  pruneTasks();
  const taskId = genTaskId();
  const task: CanvasImageTask = {
    task_id: taskId,
    status: 'pending',
    startedAt: Date.now(),
  };
  taskStore.set(taskId, task);

  // 异步执行生图（不阻塞返回）
  (async () => {
    try {
      task.status = 'running';
      const ctx = toRelayContext(relay);
      const adapter = getAdapterForModel(ctx, payload.model);

      const images: GeneratedImage[] = await adapter.generateImage(ctx, {
        prompt: payload.prompt,
        model: payload.model,
        n: payload.n ?? 1,
        size: payload.size as ImageGenParams['size'],
        quality: payload.quality,
        style: payload.style,
        response_format: payload.response_format || 'b64_json',
        referenceImage: payload.referenceImage,
      }, signal);

      task.status = 'succeeded';
      task.result = { images };
    } catch (e) {
      task.status = isAbortError(e) || signal?.aborted ? 'canceled' : 'failed';
      task.error = task.status === 'canceled'
        ? '已停止生成'
        : e instanceof Error ? e.message : '图片生成失败';
    }
  })();

  return { ...task };
}

/**
 * 等待图片任务结果
 */
export async function waitCanvasImageTaskResult(
  taskId: string,
  signal?: AbortSignal,
): Promise<{ images: GeneratedImage[] }> {
  const task = taskStore.get(taskId);
  if (!task) throw new Error('任务不存在');

  while (task.status === 'pending' || task.status === 'running') {
    await sleep(1800, signal);
  }

  if (task.status === 'canceled') throw abortError(signal);
  if (task.status === 'failed') {
    throw new Error(task.error || '图片生成失败');
  }

  return task.result || { images: [] };
}

// ==================== 视频生成任务 ====================

export interface CanvasVideoTask {
  task_id: string;
  status: TaskStatus;
  result?: VideoTaskResponse;
  error?: string;
  startedAt: number;
}

const videoTaskStore = new Map<string, CanvasVideoTask>();
const activeVideoPolls = new Set<string>();

/** 清理过期的视频任务（保留 10 分钟） */
function pruneVideoTasks(): void {
  const now = Date.now();
  for (const [id, task] of videoTaskStore) {
    if (now - task.startedAt > 600_000) {
      videoTaskStore.delete(id);
      activeVideoPolls.delete(id);
    }
  }
}

export async function createCanvasVideoTask(
  payload: VideoGenParams,
  relay: RelayConfig,
): Promise<CanvasVideoTask> {
  pruneVideoTasks();
  const taskId = genTaskId();
  const task: CanvasVideoTask = {
    task_id: taskId,
    status: 'pending',
    startedAt: Date.now(),
  };
  videoTaskStore.set(taskId, task);

  (async () => {
    try {
      task.status = 'running';
      const ctx = toRelayContext(relay);
      const adapter = getAdapterForModel(ctx, payload.model);
      const result = await adapter.generateVideo(ctx, payload);
      task.status = 'succeeded';
      task.result = result;
    } catch (e) {
      task.status = 'failed';
      task.error = e instanceof Error ? e.message : '视频生成失败';
    }
  })();

  return { ...task };
}

// ==================== 主控函数（仿照参考项目 runGenerator）====================

export interface RunGeneratorResult {
  images: GeneratedImage[];
  runMs: number;
  error?: string;
}

/**
 * 运行图片生成器（仿照参考项目 runGenerator）
 *
 * 修复说明：原实现并发 count 个任务、每个任务又请求 n 张图，导致 N×N 重复。
 * 现改为：单次请求生成 count 张图（即把 count 作为 API 的 n 参数）。
 */
export async function runGenerator(
  payload: ImageTaskPayload,
  relay: RelayConfig,
  opts?: { count?: number; onProgress?: (status: TaskStatus) => void; signal?: AbortSignal },
): Promise<RunGeneratorResult> {
  const count = Math.max(1, Math.min(8, opts?.count ?? payload.n ?? 1));
  const startedAt = Date.now();

  try {
    // 单次请求生成 count 张图（合并到 n 参数），避免 N×N 翻倍
    opts?.onProgress?.('pending');
    const task = await createCanvasImageTask(
      { ...payload, n: count },
      relay,
      opts?.signal,
    );
    opts?.onProgress?.('running');
    const result = await waitCanvasImageTaskResult(task.task_id, opts?.signal);

    if (!result.images.length) throw new Error('未生成任何图片');

    opts?.onProgress?.('succeeded');
    return {
      images: result.images,
      runMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (isAbortError(err) || opts?.signal?.aborted) throw abortError(opts?.signal);
    opts?.onProgress?.('failed');
    return {
      images: [],
      runMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : '图片生成失败',
    };
  }
}

// ==================== 日志记录（仿照参考项目）====================

export interface GenerationLogEntry {
  id: string;
  nodeId: string;
  canvasId: string;
  prompt: string;
  model: string;
  status: 'ok' | 'failed';
  outputs: GeneratedImage[];
  runMs: number;
  error?: string;
  createdAt: number;
}

const LOG_KEY = 'ai-chat-canvas-logs';

export function loadGenerationLogs(): GenerationLogEntry[] {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveGenerationLog(entry: GenerationLogEntry): void {
  try {
    const logs = loadGenerationLogs();
    logs.unshift(entry);
    if (logs.length > 100) logs.length = 100;
    localStorage.setItem(LOG_KEY, JSON.stringify(logs));
  } catch {
    // 静默忽略
  }
}

export function clearGenerationLogs(): void {
  localStorage.removeItem(LOG_KEY);
}

// ==================== 工具函数 ====================

export function nowMs(): number {
  return Date.now();
}

export function formatRunDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  if (m > 0) return `${m}m${s % 60}s`;
  return `${s}s`;
}
