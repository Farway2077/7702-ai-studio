/**
 * Canvas API 层 — 提供统一的画布图片生成任务调度与生成日志记录
 */
import { getAdapterForModel, toRelayContext } from './adapters';
import type {
  RelayConfig,
  ImageGenParams,
  ImageSize,
  ImageQuality,
  ImageStyle,
  GeneratedImage,
} from '../types';
import { abortError, isAbortError } from '../utils/async';
import { genId } from '../utils/id';

// ==================== 任务状态管理 ====================

export type TaskStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'canceled';

export interface CanvasImageTask {
  task_id: string;
  status: TaskStatus;
  result?: { images: GeneratedImage[] };
  error?: string;
  startedAt: number;
}

interface InternalImageTask extends CanvasImageTask {
  promise: Promise<{ images: GeneratedImage[] }>;
}

const taskStore = new Map<string, InternalImageTask>();

/** 清理超过 10 分钟的已完成任务 */
function pruneTasks(): void {
  const now = Date.now();
  for (const [id, task] of taskStore) {
    if (now - task.startedAt > 600_000 && task.status !== 'pending' && task.status !== 'running') {
      taskStore.delete(id);
    }
  }
}

// ==================== 图片生成任务 ====================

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
 * 创建图片生成任务，直接基于 Promise 结算（不再使用人工 1.8s 轮询延迟）
 */
export async function createCanvasImageTask(
  payload: ImageTaskPayload,
  relay: RelayConfig,
  signal?: AbortSignal,
): Promise<CanvasImageTask> {
  pruneTasks();
  const taskId = genId('task');
  const startedAt = Date.now();

  const task: InternalImageTask = {
    task_id: taskId,
    status: 'pending',
    startedAt,
    promise: Promise.resolve({ images: [] }),
  };

  task.promise = (async () => {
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
      return task.result;
    } catch (e) {
      if (isAbortError(e) || signal?.aborted) {
        task.status = 'canceled';
        task.error = '已停止生成';
        throw abortError(signal);
      }
      task.status = 'failed';
      task.error = e instanceof Error ? e.message : '图片生成失败';
      throw new Error(task.error, { cause: e });
    }
  })();

  // 防止未 await 时产生 unhandled rejection
  task.promise.catch(() => {});
  taskStore.set(taskId, task);

  return {
    task_id: task.task_id,
    status: task.status,
    startedAt: task.startedAt,
  };
}

/** 等待图片任务立即结算（支持 AbortSignal 立即中断） */
export async function waitCanvasImageTaskResult(
  taskId: string,
  signal?: AbortSignal,
): Promise<{ images: GeneratedImage[] }> {
  const task = taskStore.get(taskId);
  if (!task) throw new Error('任务不存在');
  if (signal?.aborted) throw abortError(signal);

  if (!signal) return task.promise;

  return new Promise<{ images: GeneratedImage[] }>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    task.promise.then(
      (res) => {
        signal.removeEventListener('abort', onAbort);
        resolve(res);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

// ==================== 主控函数 ====================

export interface RunGeneratorResult {
  images: GeneratedImage[];
  runMs: number;
  error?: string;
}

export async function runGenerator(
  payload: ImageTaskPayload,
  relay: RelayConfig,
  opts?: { count?: number; onProgress?: (status: TaskStatus) => void; signal?: AbortSignal },
): Promise<RunGeneratorResult> {
  const count = Math.max(1, Math.min(8, opts?.count ?? payload.n ?? 1));
  const startedAt = Date.now();

  try {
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

// ==================== 日志记录 ====================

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
    // 日志仅存元数据与非巨型 data URL，避免撑爆 localStorage 配额
    const compactOutputs = entry.outputs.map((img) => ({
      id: img.id,
      url: img.url.startsWith('data:') ? '[inline-image]' : img.url,
      revisedPrompt: img.revisedPrompt,
    }));
    logs.unshift({ ...entry, outputs: compactOutputs });
    if (logs.length > 50) logs.length = 50;
    localStorage.setItem(LOG_KEY, JSON.stringify(logs));
  } catch {
    // 静默忽略
  }
}

export function clearGenerationLogs(): void {
  try {
    localStorage.removeItem(LOG_KEY);
  } catch {
    // 静默忽略
  }
}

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
