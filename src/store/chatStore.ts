import { create } from 'zustand';
import type { Conversation, Message } from '../types';

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  isGenerating: boolean;

  newConversation: () => string;
  deleteConversation: (id: string) => void;
  setActiveConversation: (id: string) => void;

  addMessage: (convId: string, msg: Message) => void;
  updateMessage: (convId: string, msgId: string, updates: Partial<Message>) => void;
  appendStreamContent: (convId: string, msgId: string, chunk: string) => void;

  getActiveConversation: () => Conversation | undefined;
  setIsGenerating: (v: boolean) => void;
}

function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem('ai-chat-conversations');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function stripMessageForStorage(msg: Message): Message {
  const stripped = Object.fromEntries(
    Object.entries(msg).filter(([key]) => key !== 'rawContent'),
  ) as Message;
  return stripped;
}

/** localStorage 序列化配额降级：依次尝试去掉占空间的内容 */
function saveConversations(convs: Conversation[]) {
  const variants: Conversation[][] = [
    convs,
    // 降级 1：移除所有图片（data URL 通常最大）
    convs.map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({ ...stripMessageForStorage(m), images: undefined })),
    })),
    // 降级 2：只保留最近 50 条消息
    convs.map((c) => ({
      ...c,
      messages: c.messages.slice(-50).map((m) => ({ ...stripMessageForStorage(m), images: undefined })),
    })),
  ];

  for (const variant of variants) {
    try {
      localStorage.setItem('ai-chat-conversations', JSON.stringify(variant));
      return;
    } catch {
      // 配额不足，尝试下一级降级
    }
  }
  // 全部失败：静默忽略（至少内存中数据还在）
}

/** 流式期间节流写盘：避免每个 chunk 都触发 localStorage 写入 */
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingConvs: Conversation[] | null = null;

function schedulePersist(convs: Conversation[]) {
  pendingConvs = convs;
  if (persistTimer) return; // 已有定时器在等待
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (pendingConvs) {
      saveConversations(pendingConvs);
      pendingConvs = null;
    }
  }, 800);
}

function persistNow(convs: Conversation[]) {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  pendingConvs = null;
  saveConversations(convs);
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: loadConversations(),
  activeConversationId: null,
  isGenerating: false,

  newConversation: () => {
    const id = genId();
    const conv: Conversation = {
      id,
      title: '新对话',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((s) => {
      const convs = [conv, ...s.conversations];
      persistNow(convs);
      return { conversations: convs, activeConversationId: id };
    });
    return id;
  },

  deleteConversation: (id) => {
    set((s) => {
      const convs = s.conversations.filter((c) => c.id !== id);
      persistNow(convs);
      const nextActive =
        s.activeConversationId === id
          ? convs[0]?.id ?? null
          : s.activeConversationId;
      return { conversations: convs, activeConversationId: nextActive };
    });
  },

  setActiveConversation: (id) => set({ activeConversationId: id }),

  addMessage: (convId, msg) => {
    set((s) => {
      const convs = s.conversations.map((c) => {
        if (c.id !== convId) return c;
        const updated = {
          ...c,
          messages: [...c.messages, msg],
          updatedAt: Date.now(),
          title:
            c.title === '新对话' && msg.role === 'user'
              ? msg.content.slice(0, 30) + (msg.content.length > 30 ? '…' : '')
              : c.title,
        };
        return updated;
      });
      persistNow(convs);
      return { conversations: convs };
    });
  },

  updateMessage: (convId, msgId, updates) => {
    set((s) => {
      const convs = s.conversations.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === msgId ? { ...m, ...updates } : m,
          ),
          updatedAt: Date.now(),
        };
      });
      // 流式结束/图片就绪时立即落盘
      persistNow(convs);
      return { conversations: convs };
    });
  },

  appendStreamContent: (convId, msgId, chunk) => {
    set((s) => {
      const convs = s.conversations.map((c) => {
        if (c.id !== convId) return c;
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === msgId ? { ...m, content: m.content + chunk } : m,
          ),
        };
      });
      // 流式期间节流写盘（800ms 一次），避免每个 chunk 都写 localStorage
      schedulePersist(convs);
      return { conversations: convs };
    });
  },

  getActiveConversation: () => {
    const { conversations, activeConversationId } = get();
    return conversations.find((c) => c.id === activeConversationId);
  },

  setIsGenerating: (v) => set({ isGenerating: v }),
}));
