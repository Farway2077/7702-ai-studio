import { useCallback, useRef } from 'react';
import { useChatStore } from '../store/chatStore';
import { useSettingsStore } from '../store/settingsStore';
import { getAdapterForModel, toRelayContext } from '../api/adapters';
import type { Message, MessageContent, GeneratedImage } from '../types';

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function useChat() {
  const {
    activeConversationId,
    isGenerating,
    newConversation,
    addMessage,
    updateMessage,
    appendStreamContent,
    setIsGenerating,
  } = useChatStore();

  const { genSettings, getActiveRelay } = useSettingsStore();
  const abortRef = useRef<AbortController | null>(null);

  // 发送文本消息 + 获取 AI 回复
  const sendMessage = useCallback(
    async (text: string, referenceImage?: string) => {
      let convId = activeConversationId;
      if (!convId) {
        convId = newConversation();
      }

      const relay = getActiveRelay();
      if (!relay) {
        // 没有配置中转站，添加一条错误消息
        const errMsg: Message = {
          id: genId(),
          role: 'assistant',
          content: '⚠️ 请先在左侧设置中配置 API 中转站（Base URL + API Key）',
          timestamp: Date.now(),
          error: '未配置中转站',
        };
        addMessage(convId, errMsg);
        return;
      }

      // 构建用户消息内容
      const userContent: MessageContent[] = [{ type: 'text', text }];
      if (referenceImage) {
        userContent.push({
          type: 'image_url',
          image_url: { url: referenceImage, detail: 'auto' },
        });
      }

      const userMsg: Message = {
        id: genId(),
        role: 'user',
        content: referenceImage ? `${text}\n[附带参考图片]` : text,
        rawContent: userContent,
        timestamp: Date.now(),
      };
      addMessage(convId, userMsg);

      // AI 回复占位
      const assistantId = genId();
      const assistantMsg: Message = {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        isStreaming: true,
      };
      addMessage(convId, assistantMsg);

      setIsGenerating(true);

      // 创建 AbortController 用于取消流式请求
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, genSettings.chatModel);

        // 获取当前对话的全部历史（排除当前占位消息和已失败的消息）
        const conv = useChatStore.getState().conversations.find(
          (c) => c.id === convId,
        );
        const history = (conv?.messages || [])
          .filter((m) => m.id !== assistantId && !m.isStreaming && !m.error && m.role !== 'system')
          .map((m) => ({
            role: m.role,
            content: m.rawContent || [{ type: 'text' as const, text: m.content }],
          }));

        // 流式对话
        let fullText = '';
        for await (const chunk of adapter.chatStream(
          ctx,
          genSettings.chatModel,
          history,
          controller.signal,
        )) {
          fullText += chunk;
          appendStreamContent(convId, assistantId, chunk);
        }

        updateMessage(convId, assistantId, {
          content: fullText,
          isStreaming: false,
        });
      } catch (e: unknown) {
        // 被 abort 取消时不当作错误
        if (e instanceof DOMException && e.name === 'AbortError') {
          updateMessage(convId, assistantId, {
            content: (useChatStore.getState().conversations
              .find((c) => c.id === convId)?.messages.find((m) => m.id === assistantId)?.content || '')
              + '\n\n_（已停止生成）_',
            isStreaming: false,
          });
          return;
        }
        const errMsg = e instanceof Error ? e.message : '未知错误';
        updateMessage(convId, assistantId, {
          content: `❌ 请求失败：${errMsg}`,
          isStreaming: false,
          error: errMsg,
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsGenerating(false);
        }
      }
    },
    [
      activeConversationId,
      newConversation,
      addMessage,
      updateMessage,
      appendStreamContent,
      setIsGenerating,
      genSettings,
      getActiveRelay,
    ],
  );

  // 生成图片
  const generateImage = useCallback(
    async (prompt: string, referenceImage?: string) => {
      let convId = activeConversationId;
      if (!convId) {
        convId = newConversation();
      }

      const relay = getActiveRelay();
      if (!relay) {
        const errMsg: Message = {
          id: genId(),
          role: 'assistant',
          content: '⚠️ 请先在左侧设置中配置 API 中转站',
          timestamp: Date.now(),
          error: '未配置中转站',
        };
        addMessage(convId, errMsg);
        return;
      }

      const userMsg: Message = {
        id: genId(),
        role: 'user',
        content: `🎨 生成图片：${prompt}` + (referenceImage ? '\n[附带参考图片]' : ''),
        rawContent: referenceImage
          ? [
              { type: 'text', text: `生成图片：${prompt}` },
              { type: 'image_url', image_url: { url: referenceImage } },
            ]
          : undefined,
        timestamp: Date.now(),
      };
      addMessage(convId, userMsg);

      const assistantId = genId();
      const assistantMsg: Message = {
        id: assistantId,
        role: 'assistant',
        content: '正在生成图片…',
        timestamp: Date.now(),
        isStreaming: true,
      };
      addMessage(convId, assistantMsg);
      setIsGenerating(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const ctx = toRelayContext(relay);
        const adapter = getAdapterForModel(ctx, genSettings.imageModel);
        const images: GeneratedImage[] = await adapter.generateImage(
          ctx,
          {
            prompt,
            model: genSettings.imageModel,
            n: genSettings.imageCount,
            size: genSettings.resolution,
            quality: genSettings.imageQuality,
            style: genSettings.imageStyle,
            response_format: 'b64_json',
            referenceImage,
          },
          controller.signal,
        );

        const summary = images.length > 0
          ? `✅ 已生成 ${images.length} 张图片`
          : '⚠️ 未生成任何图片';

        updateMessage(convId, assistantId, {
          content: summary,
          isStreaming: false,
          images,
        });
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          updateMessage(convId, assistantId, {
            content: '⏹️ 已停止图片生成',
            isStreaming: false,
          });
          return;
        }
        const errMsg = e instanceof Error ? e.message : '未知错误';
        updateMessage(convId, assistantId, {
          content: `❌ 图片生成失败：${errMsg}`,
          isStreaming: false,
          error: errMsg,
        });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsGenerating(false);
        }
      }
    },
    [
      activeConversationId,
      newConversation,
      addMessage,
      updateMessage,
      setIsGenerating,
      genSettings,
      getActiveRelay,
    ],
  );

  const cancelGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
  }, [setIsGenerating]);

  return { sendMessage, generateImage, cancelGeneration, isGenerating };
}
