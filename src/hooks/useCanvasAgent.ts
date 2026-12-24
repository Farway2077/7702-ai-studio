import { useCallback, useRef } from 'react';
import { useAgentStore } from '../store/agentStore';
import { useAppPreferencesStore } from '../store/appPreferencesStore';
import { useCanvasStore } from '../store/canvasStore';
import { useUIStore } from '../store/uiStore';
import { useCanvasAI } from './useCanvasAI';
import {
  streamCanvasAgentResponse,
  type AgentHistoryTurn,
} from '../agent/canvasAgent';
import {
  executeAgentToolCalls,
  parseAgentOutput,
  type AgentToolCall,
} from '../agent/canvasTools';
import { isAbortError } from '../utils/async';

/** Strip partial/complete protocol tags while streaming and report live node-building progress. */
function previewStreamingText(raw: string): {
  display: string;
  buildingTools: boolean;
  plannedNodes: number;
  plannedEdges: number;
} {
  const markerIdx = raw.search(/<<<CANVAS_TOOLS|```(?:canvas-tools|canvas_tools|json)|\[\s*\{\s*"tool"/i);
  if (markerIdx >= 0) {
    const tail = raw.slice(markerIdx);
    const plannedNodes = (tail.match(/"tempId"\s*:/g) ?? []).length;
    const plannedEdges = (tail.match(/"from"\s*:/g) ?? []).length;
    return {
      display: raw.slice(0, markerIdx).trim(),
      buildingTools: true,
      plannedNodes,
      plannedEdges,
    };
  }
  return { display: raw, buildingTools: false, plannedNodes: 0, plannedEdges: 0 };
}

export function useCanvasAgent() {
  const {
    addMessage,
    updateMessage,
    appendAction,
    setIsRunning,
    isRunning,
  } = useAgentStore();
  const pushToast = useUIStore((s) => s.pushToast);
  const { runAINode, generateImageOnCanvas, generateVideoOnCanvas } = useCanvasAI();
  const abortRef = useRef<AbortController | null>(null);

  const triggerNodeExecution = useCallback(
    (canvasId: string, nodeId: string) => {
      const node = useCanvasStore
        .getState()
        .canvases.find((c) => c.id === canvasId)
        ?.nodes.find((n) => n.id === nodeId);
      if (!node) return;
      if (node.type === 'ai') {
        void runAINode(canvasId, node.id);
      } else if (node.type === 'ai-image') {
        void generateImageOnCanvas(canvasId, node.id, node.content, [], node.relayId);
      } else if (node.type === 'ai-video') {
        void generateVideoOnCanvas(canvasId, node.id, node.relayId);
      }
    },
    [generateImageOnCanvas, generateVideoOnCanvas, runAINode],
  );

  const stopAgent = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  }, [setIsRunning]);

  const sendAgentInstruction = useCallback(
    async (
      canvasId: string,
      instruction: string,
      options?: { selectedNodeIds?: string[]; modelOverride?: string },
    ) => {
      const trimmed = instruction.trim();
      if (!trimmed) return;
      if (useAgentStore.getState().isRunning) return;

      const existingHistory: AgentHistoryTurn[] = (
        useAgentStore.getState().messagesByCanvas[canvasId] ?? []
      )
        .filter((m) => !m.error && m.content.trim())
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      addMessage(canvasId, { role: 'user', content: trimmed });
      const assistantMsgId = addMessage(canvasId, {
        role: 'assistant',
        content: '',
        isStreaming: true,
        actions: [],
      });

      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);

      try {
        const res = await streamCanvasAgentResponse({
          canvasId,
          instruction: trimmed,
          history: existingHistory,
          selectedNodeIds: options?.selectedNodeIds ?? [],
          modelOverride: options?.modelOverride,
          signal: controller.signal,
          onChunk: (fullText) => {
            const { display, buildingTools, plannedNodes, plannedEdges } = previewStreamingText(fullText);
            const progressHint = buildingTools
              ? plannedNodes > 0
                ? `\n\n_正在编排工作流：已生成 ${plannedNodes} 个节点${plannedEdges > 0 ? `，${plannedEdges} 条连线` : ''}…_`
                : '\n\n_正在编排画布节点与连线…_'
              : '';
            updateMessage(canvasId, assistantMsgId, {
              content: (display + progressHint).trim(),
            });
          },
        });

        let cleanText = res.rawText;
        let toolCalls: AgentToolCall[] = [];
        let hadMalformedProtocol = false;

        if (res.usedLocalFallback && res.localToolCalls) {
          toolCalls = res.localToolCalls;
        } else {
          const parsed = parseAgentOutput(res.rawText);
          toolCalls = parsed.toolCalls;
          hadMalformedProtocol = parsed.hadMalformedProtocol;
          cleanText =
            parsed.cleanText ||
            (parsed.toolCalls.length > 0
              ? '已完成画布工作流编排。'
              : hadMalformedProtocol
                ? '模型返回的编排指令格式不完整，未能自动落盘节点，请重试或换一个对话模型。'
                : res.rawText);
        }

        updateMessage(canvasId, assistantMsgId, {
          content: cleanText,
          usedLocalFallback: res.usedLocalFallback,
        });

        if (toolCalls.length > 0) {
          const appPrefs = useAppPreferencesStore.getState().prefs;
          const records = await executeAgentToolCalls(canvasId, toolCalls, {
            staggerMs: appPrefs.motionLevel === 'none' ? 0 : appPrefs.agentStaggerMs,
            onActionProgress: (rec) => appendAction(canvasId, assistantMsgId, rec),
            onRunNode: appPrefs.agentAllowAutoRun
              ? (nodeId) => triggerNodeExecution(canvasId, nodeId)
              : undefined,
          });
          const okCount = records.filter((r) => r.status === 'done').length;
          if (okCount > 0) {
            pushToast(`Agent 已完成 ${okCount} 项画布编排操作`, 'success', 2000);
          }
        }

        updateMessage(canvasId, assistantMsgId, { isStreaming: false });
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) {
          updateMessage(canvasId, assistantMsgId, {
            isStreaming: false,
            content:
              (useAgentStore
                .getState()
                .messagesByCanvas[canvasId]?.find((m) => m.id === assistantMsgId)?.content || '') +
              '\n\n_（已停止）_',
          });
          return;
        }
        const errMsg = err instanceof Error ? err.message : 'Agent 执行失败';
        updateMessage(canvasId, assistantMsgId, {
          isStreaming: false,
          error: errMsg,
          content: `执行失败：${errMsg}`,
        });
        pushToast(errMsg, 'error');
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsRunning(false);
      }
    },
    [addMessage, appendAction, pushToast, setIsRunning, triggerNodeExecution, updateMessage],
  );

  return {
    isRunning,
    sendAgentInstruction,
    stopAgent,
  };
}
