import { useCallback, useRef, useState } from 'react';
import { useCanvasStore } from '../store/canvasStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { getAdapterForModel, toRelayContext } from '../api/adapters';
import { runGenerator, saveGenerationLog, nowMs } from '../api/canvasAPI';
import type { CanvasNode, MessageContent, VideoGenMode } from '../types';
import { genId } from '../utils/id';
import { isAbortError } from '../utils/async';
import { getUpstreamNodes } from '../utils/canvasGeometry';
import { validateVideoGeneration } from '../config/videoGeneration';
import { notifyDesktop } from '../utils/desktop';
import { useAppPreferencesStore } from '../store/appPreferencesStore';

// Module-level registries so multiple nodes across canvas cards can stream/generate independently
const nodeChatAborts = new Map<string, AbortController>();
const nodeImageAborts = new Map<string, AbortController>();
const nodeVideoTimers = new Map<string, ReturnType<typeof setInterval>>();
const nodeVideoAborts = new Map<string, AbortController>();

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

/** Collect upstream text & image inputs wired into any AI node. */
export function collectUpstreamContext(canvasId: string, nodeId: string): {
  textContexts: { title: string; content: string }[];
  imageUrls: string[];
} {
  const canvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
  if (!canvas) return { textContexts: [], imageUrls: [] };
  const upstream = getUpstreamNodes(nodeId, canvas.nodes, canvas.edges);

  const textContexts: { title: string; content: string }[] = [];
  const imageUrls: string[] = [];

  for (const src of upstream) {
    if (src.type === 'image' && src.url) {
      imageUrls.push(src.url);
    } else if (src.type === 'ai-image') {
      if (src.generatedImages?.length) {
        imageUrls.push(src.generatedImages[0].url);
      }
      if (src.content.trim()) {
        textContexts.push({ title: src.title || 'AI 生图提示词', content: src.content.trim() });
      }
    } else if ((src.type === 'text' || src.type === 'sticky' || src.type === 'ai') && src.content.trim()) {
      textContexts.push({ title: src.title || src.type, content: src.content.trim() });
    } else if (src.type === 'link' && (src.url || src.content)) {
      textContexts.push({ title: src.title || '参考链接', content: src.url || src.content });
    }
  }

  return { textContexts, imageUrls };
}

export function useCanvasAI() {
  const { getActiveRelay, genSettings } = useSettingsStore();
  const { updateNode, addNode } = useCanvasStore();
  const { pushToast, openSettings } = useUIStore();

  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const lastChatNodeRef = useRef<{ canvasId: string; nodeId: string } | null>(null);

  /** Run or re-run an existing `ai` canvas node, pulling upstream text + image context. */
  const runAINode = useCallback(
    async (
      canvasId: string,
      nodeId: string,
      promptOverride?: string,
      modelOverride?: string,
      relayIdOverride?: string,
    ): Promise<boolean> => {
      const state = useCanvasStore.getState();
      const canvas = state.canvases.find((c) => c.id === canvasId);
      const node = canvas?.nodes.find((n) => n.id === nodeId);
      if (!node) return false;

      const relay = relayIdOverride || node.relayId
        ? useSettingsStore.getState().relays.find((r) => r.id === (relayIdOverride || node.relayId))
        : getActiveRelay();
      if (!relay) {
        pushToast('请先配置 API 中转站', 'warning');
        openSettings('api');
        return false;
      }

      const model = modelOverride || node.aiModel || genSettings.chatModel;
      if (!model) {
        pushToast('请先选择对话模型', 'warning');
        return false;
      }

      const prompt = (promptOverride ?? node.aiPrompt ?? '').trim();
      const { textContexts, imageUrls } = collectUpstreamContext(canvasId, nodeId);
      if (!prompt && textContexts.length === 0 && imageUrls.length === 0) {
        pushToast('请输入提问内容，或连线其他卡片作为上下文', 'warning');
        return false;
      }

      // Abort any previous stream on this node
      nodeChatAborts.get(nodeId)?.abort();
      const controller = new AbortController();
      nodeChatAborts.set(nodeId, controller);
      lastChatNodeRef.current = { canvasId, nodeId };

      updateNode(
        canvasId,
        nodeId,
        {
          aiPrompt: prompt || node.aiPrompt,
          aiModel: model,
          relayId: relay.id,
          content: '',
          error: undefined,
          isStreaming: true,
        },
        true,
      );
      setIsGenerating(true);

      const contentParts: MessageContent[] = [];
      let composedText = '';
      if (textContexts.length > 0) {
        composedText += '以下是画布中连接到当前节点的参考上下文：\n\n';
        textContexts.forEach((ctxItem, idx) => {
          composedText += `[参考 ${idx + 1} · ${ctxItem.title}]\n${ctxItem.content}\n\n`;
        });
      }
      composedText += prompt || '请基于以上连线上下文进行整理、分析与延伸。';
      contentParts.push({ type: 'text', text: composedText });

      for (const imgUrl of imageUrls.slice(0, 4)) {
        contentParts.push({
          type: 'image_url',
          image_url: { url: imgUrl, detail: 'auto' },
        });
      }

      try {
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, model);
        const messages = [{ role: 'user' as const, content: contentParts }];

        let fullText = '';
        for await (const chunk of adapter.chatStream(ctx, model, messages, controller.signal)) {
          fullText += chunk;
          updateNode(canvasId, nodeId, { content: fullText });
        }

        updateNode(
          canvasId,
          nodeId,
          { content: fullText || '（无回复内容）', isStreaming: false, error: undefined },
          true,
        );
      } catch (e: unknown) {
        if (isAbortError(e) || controller.signal.aborted) {
          const partial =
            useCanvasStore
              .getState()
              .canvases.find((c) => c.id === canvasId)
              ?.nodes.find((n) => n.id === nodeId)?.content || '';
          updateNode(
            canvasId,
            nodeId,
            {
              content: partial ? `${partial}\n\n_（已停止生成）_` : '_（已停止生成）_',
              isStreaming: false,
            },
            true,
          );
          return true;
        }
        const errMsg = e instanceof Error ? e.message : '未知错误';
        updateNode(
          canvasId,
          nodeId,
          { content: `❌ 请求失败：${errMsg}`, isStreaming: false, error: errMsg },
          true,
        );
      } finally {
        if (nodeChatAborts.get(nodeId) === controller) {
          nodeChatAborts.delete(nodeId);
        }
        setIsGenerating(nodeChatAborts.size > 0);
      }
      return true;
    },
    [genSettings.chatModel, getActiveRelay, openSettings, pushToast, updateNode],
  );

  const cancelAINode = useCallback(
    (canvasId?: string, nodeId?: string) => {
      const targetId = nodeId ?? lastChatNodeRef.current?.nodeId;
      const targetCanvasId = canvasId ?? lastChatNodeRef.current?.canvasId;
      if (targetId) {
        nodeChatAborts.get(targetId)?.abort();
        nodeChatAborts.delete(targetId);
        if (targetCanvasId) {
          updateNode(targetCanvasId, targetId, { isStreaming: false }, true);
        }
      }
      setIsGenerating(nodeChatAborts.size > 0);
    },
    [updateNode],
  );

  /** Create a new AI node on the canvas and stream the answer immediately. */
  const generateOnCanvas = useCallback(
    async (canvasId: string, prompt: string, targetX?: number, targetY?: number): Promise<boolean> => {
      const relay = getActiveRelay();
      if (!relay) {
        pushToast('请先配置 API 中转站', 'warning');
        openSettings('api');
        return false;
      }

      if (!genSettings.chatModel) {
        pushToast('请先在设置或对话中选择对话模型', 'warning');
        return false;
      }

      const nodeId = genId('node');
      const node: CanvasNode = {
        id: nodeId,
        type: 'ai',
        title: prompt.slice(0, 24) + (prompt.length > 24 ? '…' : ''),
        aiPrompt: prompt,
        aiModel: genSettings.chatModel,
        relayId: relay.id,
        color: 'violet',
        x: targetX ?? 0,
        y: targetY ?? 0,
        width: 350,
        height: 220,
        content: '',
        isStreaming: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      addNode(canvasId, node);
      return runAINode(canvasId, nodeId, prompt, genSettings.chatModel, relay.id);
    },
    [addNode, genSettings.chatModel, getActiveRelay, openSettings, pushToast, runAINode],
  );

  const generateImageOnCanvas = useCallback(
    async (
      canvasId: string,
      nodeId: string,
      prompt: string,
      referenceImages: string[],
      relayId?: string,
    ) => {
      const relay = relayId
        ? useSettingsStore.getState().relays.find((r) => r.id === relayId)
        : getActiveRelay();
      if (!relay) {
        updateNode(
          canvasId,
          nodeId,
          { genStatus: 'error', error: '请先在设置中配置 API 中转站' },
          true,
        );
        pushToast('请先配置 API 中转站', 'warning');
        openSettings('api');
        return;
      }

      const node = useCanvasStore
        .getState()
        .canvases.find((c) => c.id === canvasId)
        ?.nodes.find((n) => n.id === nodeId);
      const genParams = node?.genParams;
      const model = genParams?.model || genSettings.imageModel;
      if (!model) {
        updateNode(
          canvasId,
          nodeId,
          { genStatus: 'error', error: '请点击上方「参数」选择生图模型' },
          true,
        );
        return;
      }

      // Enrich prompt with upstream text/AI nodes when wired
      const upstream = collectUpstreamContext(canvasId, nodeId);
      const mergedPromptParts: string[] = [];
      if (upstream.textContexts.length > 0) {
        mergedPromptParts.push(upstream.textContexts.map((t) => t.content).join('\n'));
      }
      if (prompt.trim()) {
        mergedPromptParts.push(prompt.trim());
      }
      const effectivePrompt = mergedPromptParts.join('\n\n') || 'Edit the reference images.';
      const effectiveRefImage = referenceImages[0] ?? upstream.imageUrls[0];

      nodeImageAborts.get(nodeId)?.abort();
      const controller = new AbortController();
      nodeImageAborts.set(nodeId, controller);

      updateNode(
        canvasId,
        nodeId,
        { genStatus: 'generating', error: undefined, generatedImages: [] },
        true,
      );
      setIsGeneratingImage(true);

      const startedAt = nowMs();

      try {
        const result = await runGenerator(
          {
            prompt: effectivePrompt,
            model,
            size: genParams?.size || genSettings.resolution,
            n: genParams?.n ?? 1,
            quality: genParams?.quality || genSettings.imageQuality,
            style: genParams?.style || genSettings.imageStyle,
            response_format: 'b64_json',
            referenceImage: effectiveRefImage,
          },
          relay,
          {
            count: genParams?.n ?? 1,
            signal: controller.signal,
          },
        );

        if (result.error) throw new Error(result.error);
        if (!result.images.length) throw new Error('未生成任何图片');

        updateNode(
          canvasId,
          nodeId,
          { genStatus: 'done', generatedImages: result.images, error: undefined },
          true,
        );

        saveGenerationLog({
          id: genId('log'),
          nodeId,
          canvasId,
          prompt: effectivePrompt,
          model,
          status: 'ok',
          outputs: result.images,
          runMs: result.runMs,
          createdAt: Date.now(),
        });

        if (useAppPreferencesStore.getState().prefs.desktopNotifications) {
          void notifyDesktop('7702 画布 · 图片生成完成', `已生成 ${result.images.length} 张图片`);
        }
      } catch (e: unknown) {
        if (isAbortError(e) || controller.signal.aborted) {
          updateNode(canvasId, nodeId, { genStatus: 'idle', error: undefined }, true);
          return;
        }
        const errMsg = e instanceof Error ? e.message : '图片生成失败';
        updateNode(canvasId, nodeId, { genStatus: 'error', error: errMsg }, true);

        saveGenerationLog({
          id: genId('log'),
          nodeId,
          canvasId,
          prompt: effectivePrompt,
          model,
          status: 'failed',
          outputs: [],
          runMs: nowMs() - startedAt,
          error: errMsg,
          createdAt: Date.now(),
        });
      } finally {
        if (nodeImageAborts.get(nodeId) === controller) {
          nodeImageAborts.delete(nodeId);
        }
        setIsGeneratingImage(nodeImageAborts.size > 0);
      }
    },
    [
      genSettings.imageModel,
      genSettings.imageQuality,
      genSettings.imageStyle,
      genSettings.resolution,
      getActiveRelay,
      openSettings,
      pushToast,
      updateNode,
    ],
  );

  const cancelImageGeneration = useCallback(
    (fallbackCanvasId?: string, fallbackNodeId?: string) => {
      if (fallbackNodeId) {
        nodeImageAborts.get(fallbackNodeId)?.abort();
        nodeImageAborts.delete(fallbackNodeId);
        if (fallbackCanvasId) {
          updateNode(fallbackCanvasId, fallbackNodeId, { genStatus: 'idle', error: undefined }, true);
        }
      } else {
        for (const [id, ctrl] of nodeImageAborts.entries()) {
          ctrl.abort();
          nodeImageAborts.delete(id);
        }
      }
      setIsGeneratingImage(nodeImageAborts.size > 0);
    },
    [updateNode],
  );

  const cancelVideoOnCanvas = useCallback(
    (canvasId: string, nodeId: string) => {
      nodeVideoAborts.get(nodeId)?.abort();
      nodeVideoAborts.delete(nodeId);
      const timer = nodeVideoTimers.get(nodeId);
      if (timer) {
        clearInterval(timer);
        nodeVideoTimers.delete(nodeId);
      }
      updateNode(
        canvasId,
        nodeId,
        { videoStatus: 'canceled', error: '已停止本地追踪' },
        true,
      );
    },
    [updateNode],
  );

  const generateVideoOnCanvas = useCallback(
    async (canvasId: string, nodeId: string, relayIdOverride?: string) => {
      const canvas = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
      const node = canvas?.nodes.find((n) => n.id === nodeId);
      if (!node) return;

      const relay = relayIdOverride || node.relayId
        ? useSettingsStore.getState().relays.find((r) => r.id === (relayIdOverride || node.relayId))
        : getActiveRelay();
      if (!relay) {
        updateNode(canvasId, nodeId, { videoStatus: 'failed', error: '请先配置 API 中转站' }, true);
        pushToast('请先配置 API 中转站', 'warning');
        openSettings('api');
        return;
      }

      const vp = node.videoParams;
      const model = vp?.model || genSettings.videoModel;
      const upstream = collectUpstreamContext(canvasId, nodeId);

      // Determine effective mode & inputs from upstream connected images
      let mode: VideoGenMode = vp?.mode || 'text2video';
      if (mode === 'text2video' && upstream.imageUrls.length === 1) {
        mode = 'image2video';
      } else if ((mode === 'text2video' || mode === 'image2video') && upstream.imageUrls.length >= 2) {
        mode = 'keyframes';
      }

      const promptParts: string[] = [];
      if (upstream.textContexts.length > 0) {
        promptParts.push(upstream.textContexts.map((t) => t.content).join('\n'));
      }
      if (node.content.trim()) {
        promptParts.push(node.content.trim());
      }
      const prompt = promptParts.join('\n\n').trim();
      const primaryImage = upstream.imageUrls[0];
      const extraImages = upstream.imageUrls;

      const validationError = validateVideoGeneration({
        mode,
        prompt,
        model,
        image: mode === 'image2video' ? primaryImage : undefined,
        extraImages: mode === 'multiimage' || mode === 'keyframes' ? extraImages : [],
      });

      if (validationError) {
        updateNode(canvasId, nodeId, { videoStatus: 'failed', error: validationError }, true);
        pushToast(validationError, 'warning');
        return;
      }

      cancelVideoOnCanvas(canvasId, nodeId);
      const controller = new AbortController();
      nodeVideoAborts.set(nodeId, controller);

      updateNode(
        canvasId,
        nodeId,
        {
          videoStatus: 'queued',
          videoProgress: 5,
          error: undefined,
          relayId: relay.id,
        },
        true,
      );

      try {
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, model);
        const task = await adapter.generateVideo(
          ctx,
          {
            prompt,
            model,
            mode,
            width: vp?.width ?? 1152,
            height: vp?.height ?? 768,
            num_frames: vp?.num_frames ?? 121,
            frame_rate: vp?.frame_rate ?? 24,
            negative_prompt: vp?.negative_prompt || undefined,
            image: mode === 'image2video' ? primaryImage : undefined,
            extra_images: mode === 'multiimage' || mode === 'keyframes' ? extraImages : undefined,
          },
          controller.signal,
        );

        updateNode(
          canvasId,
          nodeId,
          { videoTaskId: task.id, videoStatus: 'in_progress', videoProgress: 12 },
          true,
        );

        let attempts = 0;
        let consecutiveErrors = 0;
        let polling = false;

        const poll = async () => {
          if (polling || !nodeVideoTimers.has(nodeId)) return;
          polling = true;
          try {
            const sr = await adapter.getVideoResult(ctx, task.id);
            const raw = sr as unknown as Record<string, unknown>;
            const status = String(sr.status || '').toLowerCase();
            const progress = Number(sr.progress) || 0;

            if (['completed', 'succeeded', 'done'].includes(status) || progress >= 100) {
              let videoUrl = findVideoUrl(raw);
              if (!videoUrl) {
                videoUrl = await adapter.getVideoContent(ctx, task.id);
              }
              if (videoUrl) {
                const t = nodeVideoTimers.get(nodeId);
                if (t) clearInterval(t);
                nodeVideoTimers.delete(nodeId);
                nodeVideoAborts.delete(nodeId);
                updateNode(
                  canvasId,
                  nodeId,
                  {
                    videoStatus: 'completed',
                    videoProgress: 100,
                    error: undefined,
                    generatedVideo: {
                      id: task.id,
                      url: videoUrl,
                      prompt,
                      status: 'completed',
                      progress: 100,
                      size: sr.size,
                      seconds: sr.seconds,
                    },
                  },
                  true,
                );
                if (useAppPreferencesStore.getState().prefs.desktopNotifications) {
                  void notifyDesktop('7702 画布 · 视频生成完成', prompt.slice(0, 48));
                }
                return;
              }
            }

            if (['failed', 'error', 'canceled', 'cancelled'].includes(status) || sr.error) {
              const t = nodeVideoTimers.get(nodeId);
              if (t) clearInterval(t);
              nodeVideoTimers.delete(nodeId);
              nodeVideoAborts.delete(nodeId);
              updateNode(
                canvasId,
                nodeId,
                { videoStatus: 'failed', error: String(sr.error || '视频生成失败') },
                true,
              );
              return;
            }

            consecutiveErrors = 0;
            attempts++;
            const displayProgress =
              progress > 0 && progress < 100
                ? progress
                : Math.min(92, 12 + attempts * 4);
            updateNode(
              canvasId,
              nodeId,
              { videoStatus: 'in_progress', videoProgress: displayProgress },
            );

            if (attempts >= 120) {
              const t = nodeVideoTimers.get(nodeId);
              if (t) clearInterval(t);
              nodeVideoTimers.delete(nodeId);
              updateNode(
                canvasId,
                nodeId,
                { videoStatus: 'failed', error: '轮询超时（10分钟），远端任务可能仍在运行' },
                true,
              );
            }
          } catch (err) {
            consecutiveErrors++;
            if (consecutiveErrors >= 5) {
              const t = nodeVideoTimers.get(nodeId);
              if (t) clearInterval(t);
              nodeVideoTimers.delete(nodeId);
              updateNode(
                canvasId,
                nodeId,
                {
                  videoStatus: 'failed',
                  error: err instanceof Error ? err.message : '状态查询失败',
                },
                true,
              );
            }
          } finally {
            polling = false;
          }
        };

        const timer = setInterval(poll, 5000);
        nodeVideoTimers.set(nodeId, timer);
        void poll();
      } catch (e: unknown) {
        if (isAbortError(e) || controller.signal.aborted) {
          updateNode(canvasId, nodeId, { videoStatus: 'idle', error: undefined }, true);
          return;
        }
        const errMsg = e instanceof Error ? e.message : '提交视频生成失败';
        updateNode(canvasId, nodeId, { videoStatus: 'failed', error: errMsg }, true);
      } finally {
        if (nodeVideoAborts.get(nodeId) === controller) {
          nodeVideoAborts.delete(nodeId);
        }
      }
    },
    [cancelVideoOnCanvas, genSettings.videoModel, getActiveRelay, openSettings, pushToast, updateNode],
  );

  return {
    runAINode,
    cancelAINode,
    generateOnCanvas,
    cancelGeneration: cancelAINode,
    isGenerating,
    generateImageOnCanvas,
    cancelImageGeneration,
    isGeneratingImage,
    generateVideoOnCanvas,
    cancelVideoOnCanvas,
  };
}
