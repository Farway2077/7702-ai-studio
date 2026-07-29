import { useRef, useEffect } from 'react';
import { useChatStore } from '../../store/chatStore';
import { useSettingsStore } from '../../store/settingsStore';
import MessageBubble from './MessageBubble';

export default function ChatWindow() {
  const { conversations, activeConversationId } = useChatStore();
  const { getActiveRelay } = useSettingsStore();
  const bottomRef = useRef<HTMLDivElement>(null);
  const conv = conversations.find((c) => c.id === activeConversationId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conv?.messages]);

  if (!conv) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center relative overflow-hidden animate-fade-in">
        <div className="relative z-10 text-center px-6">
          <div className="relative inline-block mb-6">
            <div
              className="w-14 h-14 rounded-[var(--radius-lg)] flex items-center justify-center"
              style={{ background: 'var(--surface-muted)', color: 'var(--accent)' }}
            >
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
          </div>
          <h1 className="text-xl font-semibold mb-2 tracking-tight">
            <span style={{ color: 'var(--text)' }}>欢迎使用 </span>
            <span className="gradient-text-shimmer">7702</span>
            <span className="font-light ml-1" style={{ color: 'var(--text-tertiary)' }}>画布</span>
          </h1>
          <p className="text-sm text-secondary max-w-sm mx-auto leading-relaxed">
            支持多模型对话、图片生成与视频创作。
            <br />
            点击左侧「新对话」开始，或先在设置中配置 API 中转站。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-5 py-3 border-b border-default flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md surface-muted flex items-center justify-center">
            <svg className="w-4 h-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-primary truncate">{conv.title}</p>
            <p className="text-[11px] text-tertiary">{getActiveRelay()?.name || '未配置中转站'}</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="max-w-3xl mx-auto space-y-5">
          {conv.messages.length === 0 && (
            <div className="text-center py-16 animate-fade-in-up">
              <div className="w-12 h-12 mx-auto mb-4 rounded-md surface-muted flex items-center justify-center">
                <svg className="w-6 h-6 text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <p className="text-sm font-medium text-secondary">开始一段新对话</p>
              <p className="text-xs text-tertiary mt-1">在下方输入内容，Enter 发送</p>
            </div>
          )}

          {conv.messages.map((msg, idx) => (
            <div
              key={msg.id}
              className="animate-message-in"
              style={{ animationDelay: `${Math.min(idx * 30, 120)}ms` }}
            >
              <MessageBubble message={msg} />
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>
    </div>
  );
}
