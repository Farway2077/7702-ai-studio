import { useCallback, useRef, useState } from 'react';
import { useCanvasStore } from '../store/canvasStore';
import { useSettingsStore } from '../store/settingsStore';
import { getAdapterForModel, toRelayContext } from '../api/adapters';
import {
  runGenerator,
  saveGenerationLog,
  nowMs,
} from '../api/canvasAPI';
import type { CanvasNode } from '../types';

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function useCanvasAI() {
  const { getActiveRelay, genSettings } = useSettingsStore();
  const { updateNode, addNode } = useCanvasStore();

  const [isGenerating, setIsGenerating] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const chatAbortRef = useRef<AbortController | null>(null);
  const imageAbortRef = useRef<AbortController | null>(null);
  const imageTargetRef = useRef<{ canvasId: string; nodeId: string } | null>(null);

  const generateOnCanvas = useCallback(
    async (canvasId: string, prompt: string, targetX?: number, targetY?: number) => {
      const relay = getActiveRelay();
      if (!relay) {
        const node: CanvasNode = {
          id: genId(),
          type: 'ai',
          x: targetX ?? 0,
          y: targetY ?? 0,
          width: 320,
          height: 120,
          content: '⚠️ 请先在设置中配置 API 中转站（Base URL + API Key）',
          error: '未配置中转站',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        addNode(canvasId, node);
        return;
      }

      const nodeId = genId();
      const node: CanvasNode = {
        id: nodeId,
        type: 'ai',
        x: targetX ?? 0,
        y: targetY ?? 0,
        width: 320,
        height: 120,
        content: '',
        isStreaming: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      addNode(canvasId, node);
      setIsGenerating(true);

      // 创建 AbortController 用于取消
      const controller = new AbortController();
      chatAbortRef.current = controller;

      try {
        const ctx = { ...toRelayContext(relay) };
        const adapter = getAdapterForModel(ctx, genSettings.chatModel);
        const messages = [
          {
            role: 'user' as const,
            content: [{ type: 'text' as const, text: prompt }],
          },
        ];

        let fullText = '';
        for await (const chunk of adapter.chatStream(
          ctx,
          genSettings.chatModel,
          messages,
          controller.signal,
        )) {
          fullText += chunk;
          updateNode(canvasId, nodeId, { content: fullText });
        }

        updateNode(canvasId, nodeId, {
          content: fullText || '（无回复内容）',
          isStreaming: false,
        });
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          updateNode(canvasId, nodeId, {
            content: (useCanvasStore.getState().canvases
              .find((c) => c.id === canvasId)?.nodes.find((n) => n.id === nodeId)?.content || '')
              + '\n\n_（已停止生成）_',
            isStreaming: false,
          });
          return;
        }
        const errMsg = e instanceof Error ? e.message : '未知错误';
        updateNode(canvasId, nodeId, {
          content: `❌ 请求失败：${errMsg}`,
          isStreaming: false,
          error: errMsg,
        });
      } finally {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
          setIsGenerating(false);
        }
      }
    },
    [getActiveRelay, genSettings.chatModel, addNode, updateNode],
  );

  const cancelGeneration = useCallback(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsGenerating(false);
  }, []);

  /**
   * 图片生成（仿照参考项目 runGenerator）
   */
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
        updateNode(canvasId, nodeId, {
          genStatus: 'error',
          error: '未配置中转站',
          content: '⚠️ 请先在设置中配置 API 中转站',
        });
        return;
      }

      updateNode(canvasId, nodeId, {
        genStatus: 'generating',
        error: undefined,
        generatedImages: [],
      });
      setIsGeneratingImage(true);

      const controller = new AbortController();
      imageAbortRef.current = controller;
      imageTargetRef.current = { canvasId, nodeId };

      const node = useCanvasStore
        .getState()
        .canvases.find((c) => c.id === canvasId)
        ?.nodes.find((n) => n.id === nodeId);
      const genParams = node?.genParams;
      const referenceImage = referenceImages[0];
      const startedAt = nowMs();

      try {
        const result = await runGenerator(
          {
            prompt: prompt.trim() || 'Edit the reference images.',
            model: genParams?.model || genSettings.imageModel,
            size: genParams?.size || genSettings.resolution,
            n: genParams?.n ?? 1,
            quality: genParams?.quality || genSettings.imageQuality,
            style: genParams?.style || genSettings.imageStyle,
            response_format: 'b64_json',
            referenceImage,
          },
          relay,
          {
            count: genParams?.n ?? 1,
            signal: controller.signal,
          },
        );

        if (result.error) {
          throw new Error(result.error);
        }

        if (!result.images.length) {
          throw new Error('未生成任何图片');
        }

        updateNode(canvasId, nodeId, {
          genStatus: 'done',
          generatedImages: result.images,
          error: undefined,
        });

        // 记录日志（仿照参考项目 addGenerationLog）
        saveGenerationLog({
          id: genId(),
          nodeId,
          canvasId,
          prompt: prompt.trim(),
          model: genParams?.model || genSettings.imageModel,
          status: 'ok',
          outputs: result.images,
          runMs: result.runMs,
          createdAt: Date.now(),
        });
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          updateNode(canvasId, nodeId, {
            genStatus: 'idle',
            error: undefined,
          });
          return;
        }
        const errMsg = e instanceof Error ? e.message : '图片生成失败';
        updateNode(canvasId, nodeId, {
          genStatus: 'error',
          error: errMsg,
        });

        saveGenerationLog({
          id: genId(),
          nodeId,
          canvasId,
          prompt: prompt.trim(),
          model: genParams?.model || genSettings.imageModel,
          status: 'failed',
          outputs: [],
          runMs: nowMs() - startedAt,
          error: errMsg,
          createdAt: Date.now(),
        });
      } finally {
        if (imageAbortRef.current === controller) {
          imageAbortRef.current = null;
          imageTargetRef.current = null;
          setIsGeneratingImage(false);
        }
      }
    },
    [
      getActiveRelay,
      genSettings.imageModel,
      genSettings.imageQuality,
      genSettings.imageStyle,
      genSettings.resolution,
      updateNode,
    ],
  );

  const cancelImageGeneration = useCallback(() => {
    imageAbortRef.current?.abort();
    const target = imageTargetRef.current;
    if (target) {
      updateNode(target.canvasId, target.nodeId, {
        genStatus: 'idle',
        error: undefined,
      });
    }
    imageAbortRef.current = null;
    imageTargetRef.current = null;
    setIsGeneratingImage(false);
  }, [updateNode]);

  return {
    generateOnCanvas,
    cancelGeneration,
    isGenerating,
    generateImageOnCanvas,
    cancelImageGeneration,
    isGeneratingImage,
  };
}
