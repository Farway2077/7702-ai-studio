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
  const abortRef = useRef<AbortController | null>(null);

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
      abortRef.current = controller;

      try {
        const ctx = { ...toRelayContext(relay) };
        const adapter = getAdapterForModel(ctx, genSettings.model);
        const messages = [
          {
            role: 'user' as const,
            content: [{ type: 'text' as const, text: prompt }],
          },
        ];

        let fullText = '';
        for await (const chunk of adapter.chatStream(
          ctx,
          genSettings.model,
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
        abortRef.current = null;
        setIsGenerating(false);
      }
    },
    [getActiveRelay, genSettings.model, addNode, updateNode],
  );

  const cancelGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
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
            model: genParams?.model || genSettings.model,
            size: genParams?.size || genSettings.resolution,
            n: genParams?.n ?? 1,
            quality: genParams?.quality,
            style: genParams?.style,
            response_format: 'b64_json',
            referenceImage,
          },
          relay,
          {
            count: genParams?.n ?? 1,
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
          model: genParams?.model || genSettings.model,
          status: 'ok',
          outputs: result.images,
          runMs: result.runMs,
          createdAt: Date.now(),
        });
      } catch (e: unknown) {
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
          model: genParams?.model || genSettings.model,
          status: 'failed',
          outputs: [],
          runMs: nowMs() - startedAt,
          error: errMsg,
          createdAt: Date.now(),
        });
      } finally {
        setIsGeneratingImage(false);
      }
    },
    [getActiveRelay, genSettings.model, genSettings.resolution, updateNode],
  );

  return {
    generateOnCanvas,
    cancelGeneration,
    isGenerating,
    generateImageOnCanvas,
    isGeneratingImage,
  };
}
