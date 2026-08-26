import { useCallback, useEffect, useRef } from 'react';
import { useVideoStore } from '../store/videoStore';
import { useSettingsStore } from '../store/settingsStore';
import { getAdapterForModel, toRelayContext } from '../api/adapters';
import type { VideoGenParams, RelayContext } from '../types';

const POLL_INTERVAL = 5000;
const MAX_POLL_ATTEMPTS = 120;

/** 每个任务独立的轮询控制器 */
interface PollController {
  intervalId: ReturnType<typeof setInterval> | null;
  running: boolean; // 防止 check 重叠
}

/** Try every common field name to find the video URL */
function findVideoUrl(result: Record<string, unknown>): string | undefined {
  if (typeof result.video_url === 'string' && result.video_url) return result.video_url;
  if (typeof result.url === 'string' && result.url) return result.url;
  if (typeof result.download_url === 'string' && result.download_url) return result.download_url;
  const tr = result.task_result as { videos?: { url: string }[] } | undefined;
  if (tr?.videos?.[0]?.url) return tr.videos[0].url;
  const res = result.result as { url?: string } | undefined;
  if (res?.url) return res.url;
  const out = result.output as { url?: string; video_url?: string } | undefined;
  if (out?.url) return out.url;
  if (out?.video_url) return out.video_url;
  return undefined;
}

export function useVideoGen() {
  const { tasks, addTask, updateTask, setIsGenerating } = useVideoStore();
  const { getActiveRelay, genSettings } = useSettingsStore();
  // 每个任务独立维护 timer，避免多任务互相覆盖
  const pollControllersRef = useRef<Map<string, PollController>>(new Map());
  const consecutiveErrorsRef = useRef<Map<string, number>>(new Map());
  const submitAbortRef = useRef<AbortController | null>(null);
  const restoredPollingRef = useRef(false);

  const stopPolling = useCallback((taskId?: string) => {
    const stop = (id: string) => {
      const ctrl = pollControllersRef.current.get(id);
      if (ctrl?.intervalId) {
        clearInterval(ctrl.intervalId);
      }
      pollControllersRef.current.delete(id);
      consecutiveErrorsRef.current.delete(id);
    };
    if (taskId) {
      stop(taskId);
    } else {
      for (const id of pollControllersRef.current.keys()) stop(id);
    }
    // 没有任何活跃轮询时才关闭全局 isGenerating
    if (pollControllersRef.current.size === 0) {
      setIsGenerating(false);
    }
  }, [setIsGenerating]);

  const pollTask = useCallback(
    async (taskId: string, ctx: RelayContext, model: string) => {
      let attempts = 0;
      consecutiveErrorsRef.current.set(taskId, 0);

      const ctrl: PollController = { intervalId: null, running: false };
      pollControllersRef.current.set(taskId, ctrl);

      const check = async () => {
        // 串行化：上一次 check 未完成则跳过本次，避免重叠竞态
        if (ctrl.running) return;
        ctrl.running = true;
        try {
          const adapter = getAdapterForModel(ctx, model);

          // 单次请求获取状态 + 内容（修复 #11：不再分两策略打同一端点）
          let statusResult: Record<string, unknown> | null = null;
          try {
            const sr = await adapter.getVideoResult(ctx, taskId);
            statusResult = sr as unknown as Record<string, unknown>;

            const progress = (sr.progress as number) ?? 0;
            const status = sr.status as string;

            if (['completed', 'succeeded', 'done'].includes(status) || progress >= 100) {
              let videoUrl = findVideoUrl(statusResult);
              if (!videoUrl) {
                videoUrl = await adapter.getVideoContent(ctx, taskId);
              }
              if (videoUrl) {
                updateTask(taskId, {
                  status: 'completed', progress: 100,
                  video: { id: taskId, url: videoUrl, prompt: '', status: 'completed', progress: 100, size: sr.size, seconds: sr.seconds },
                });
                stopPolling(taskId);
                return;
              }
            }

            if (['failed', 'error', 'canceled', 'cancelled'].includes(status) || sr.error) {
              updateTask(taskId, { status: 'failed', progress: 100, error: (sr.error as string) || '视频生成失败' });
              stopPolling(taskId);
              return;
            }
            consecutiveErrorsRef.current.set(taskId, 0);
          } catch (e: unknown) {
            const errMsg = e instanceof Error ? e.message : '状态查询失败';
            const errors = (consecutiveErrorsRef.current.get(taskId) ?? 0) + 1;
            consecutiveErrorsRef.current.set(taskId, errors);
            attempts++;
            if (errors >= 5) {
              updateTask(taskId, {
                status: 'failed',
                error: `连续 5 次查询失败：${errMsg}`,
              });
              stopPolling(taskId);
            } else {
              updateTask(taskId, { error: `状态查询失败，正在重试（${errors}/5）` });
            }
            return;
          }

          // ── 更新 UI 进度 ──
          const apiProgress = (statusResult?.progress as number) ?? 0;
          let displayProgress: number;
          let displayStatus: string;

          if (apiProgress > 0 && apiProgress < 100) {
            displayProgress = apiProgress;
            displayStatus = 'in_progress';
          } else if (attempts >= 12) {
            // 探测阶段
            displayProgress = Math.min(90, 30 + Math.floor(((attempts - 12) / 12) * 60));
            displayStatus = 'in_progress';
          } else {
            displayProgress = Math.floor((attempts / 12) * 30);
            displayStatus = attempts < 6 ? 'queued' : 'in_progress';
          }

          updateTask(taskId, {
            status: displayStatus,
            progress: displayProgress,
            ...(attempts > 2 ? { error: undefined } : {}),
          });

          attempts++;
          if (attempts >= MAX_POLL_ATTEMPTS) {
            stopPolling(taskId);
            updateTask(taskId, {
              status: 'failed',
              error: '轮询超时（10分钟），远端任务可能仍在运行',
            });
          }
        } catch (e: unknown) {
          const errMsg = e instanceof Error ? e.message : '未知错误';
          updateTask(taskId, { error: errMsg });

          const errs = (consecutiveErrorsRef.current.get(taskId) ?? 0) + 1;
          consecutiveErrorsRef.current.set(taskId, errs);
          if (errs >= 5) {
            stopPolling(taskId);
            updateTask(taskId, { error: `连续请求失败: ${errMsg}` });
          }
        } finally {
          ctrl.running = false;
        }
      };

      // 立即执行第一次，然后定时
      check();
      ctrl.intervalId = setInterval(check, POLL_INTERVAL);
    },
    [updateTask, stopPolling],
  );

  const generateVideo = useCallback(
    async (params: VideoGenParams) => {
      const relay = getActiveRelay();
      if (!relay) throw new Error('请先在左侧设置中配置 API 中转站');

      setIsGenerating(true);
      const controller = new AbortController();
      submitAbortRef.current = controller;
      try {
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, params.model);
        const result = await adapter.generateVideo(ctx, params, controller.signal);
        addTask(result.id, params.prompt, params.mode, params.model);
        pollTask(result.id, ctx, params.model);
        return result.id;
      } catch (e: unknown) {
        setIsGenerating(false);
        if (e instanceof DOMException && e.name === 'AbortError') return null;
        throw e;
      } finally {
        if (submitAbortRef.current === controller) submitAbortRef.current = null;
      }
    },
    [getActiveRelay, setIsGenerating, addTask, pollTask],
  );

  const cancelPolling = useCallback(() => {
    submitAbortRef.current?.abort();
    submitAbortRef.current = null;
    const taskIds = [...pollControllersRef.current.keys()];
    stopPolling();
    for (const taskId of taskIds) {
      updateTask(taskId, {
        status: 'canceled',
        error: '已停止本地追踪；远端任务可能仍在运行',
      });
    }
  }, [stopPolling, updateTask]);

  useEffect(() => {
    if (restoredPollingRef.current) return;
    const relay = getActiveRelay();
    if (!relay) return;
    restoredPollingRef.current = true;
    const resumable = tasks.filter(
      (task) => ['queued', 'in_progress'].includes(String(task.status)) &&
        Date.now() - task.createdAt < 24 * 60 * 60 * 1000,
    );
    if (resumable.length === 0) return;
    const ctx = toRelayContext(relay);
    setIsGenerating(true);
    for (const task of resumable) {
      const model = task.model || genSettings.videoModel;
      if (model) pollTask(task.taskId, ctx, model);
      else updateTask(task.taskId, { status: 'failed', error: '缺少原任务模型，无法恢复追踪' });
    }
  }, [genSettings.videoModel, getActiveRelay, pollTask, setIsGenerating, tasks, updateTask]);

  return { generateVideo, cancelPolling };
}
