import { useState, useMemo } from 'react';
import type { Message, GeneratedImage } from '../../types';
import ImageCard from './ImageCard';

function extractMarkdownImages(text: string): GeneratedImage[] {
  // 支持 data URL、http URL；URL 可含空格（用 %20 或字面空格）；alt 文本可跨行
  const regex = /!\[([^\]]*)\]\((data:image\/[^;]+;base64,[^)]+|https?:\/\/[^\s)]+)\)/g;
  const images: GeneratedImage[] = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    images.push({ id: `md-img-${match.index}`, url: match[2], revisedPrompt: match[1] || undefined });
  }
  return images;
}

export default function MessageBubble({ message }: { message: Message }) {
  const [expanded, setExpanded] = useState(false);
  const isUser = message.role === 'user';
  const isError = !!message.error;

  const markdownImages = useMemo(() => extractMarkdownImages(message.content), [message.content]);
  const allImages = useMemo(() => {
    const apiImages = message.images || [];
    const urls = new Set(apiImages.map((i) => i.url));
    return [...apiImages, ...markdownImages.filter((i) => !urls.has(i.url))];
  }, [message.images, markdownImages]);
  const hasImages = allImages.length > 0;

  const textContent = useMemo(() => {
    if (!hasImages) return message.content;
    return message.content.replace(/!\[([^\]]*)\]\((data:image\/[^;]+;base64,[^)]+|https?:\/\/[^\s)]+)\)/g, '').trim();
  }, [message.content, hasImages]);

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div
        className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
        style={{
          background: isUser
            ? 'var(--accent-gradient)'
            : isError
            ? 'rgba(220, 38, 38, 0.1)'
            : 'linear-gradient(135deg, rgba(99,102,241,0.14), rgba(139,92,246,0.1))',
          color: isUser ? '#fff' : isError ? 'var(--error)' : 'var(--accent)',
          boxShadow: isUser ? '0 2px 10px -2px rgba(99,102,241,0.5)' : undefined,
          border: isUser || isError ? undefined : '1px solid var(--border-accent)',
        }}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          {isUser ? (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          ) : isError ? (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          ) : (
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          )}
        </svg>
      </div>

      <div className={`flex-1 min-w-0 ${isUser ? 'flex flex-col items-end' : ''}`}>
        <div
          className="inline-block max-w-[88%] px-3.5 py-2.5 text-[15px] leading-[1.6] whitespace-pre-wrap rounded-[var(--radius-md)]"
          style={{
            background: isUser
              ? 'var(--accent-gradient)'
              : isError
              ? 'rgba(220, 38, 38, 0.06)'
              : 'var(--surface-strong)',
            border: isUser
              ? 'none'
              : isError
              ? '1px solid rgba(220, 38, 38, 0.16)'
              : '1px solid var(--border)',
            boxShadow: isUser
              ? '0 4px 16px -4px rgba(99,102,241,0.45)'
              : isError
              ? undefined
              : 'var(--shadow-sm)',
            color: isUser ? '#fff' : isError ? 'var(--error)' : 'var(--text)',
            borderRadius: isUser ? '12px 12px 4px 12px' : '12px 12px 12px 4px',
          }}
        >
          {message.isStreaming && !message.content ? (
            <span className="flex gap-1.5 items-center h-5">
              <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: isUser ? 'rgba(255,255,255,0.9)' : 'var(--accent)' }} />
              <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: isUser ? 'rgba(255,255,255,0.7)' : 'var(--accent)' }} />
              <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background: isUser ? 'rgba(255,255,255,0.5)' : 'var(--accent)' }} />
            </span>
          ) : (
            <span className="relative z-10">{textContent || message.content || '(空消息)'}</span>
          )}
          {message.isStreaming && message.content && (
            <span className="inline-block w-[2px] h-[1.1em] ml-1 align-middle rounded-sm cursor-blink" style={{ background: isUser ? '#fff' : 'var(--accent)' }} />
          )}
        </div>

        {hasImages && (
          <div className={`mt-3 ${isUser ? 'text-right' : ''}`}>
            <div className="grid grid-cols-2 gap-2 max-w-[88%]">
              {allImages.map((img) => (
                <ImageCard key={img.id} image={img} />
              ))}
            </div>
            {allImages.some((i) => i.revisedPrompt) && (
              <button
                onClick={() => setExpanded(!expanded)}
                className="text-xs mt-2 font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
              >
                {expanded ? '收起详情' : '查看提示词'}
              </button>
            )}
            {expanded && allImages.map((img, i) =>
              img.revisedPrompt ? (
                <p key={i} className="text-xs mt-2 max-w-[88%] rounded-md px-3 py-2 surface-strong text-secondary">{img.revisedPrompt}</p>
              ) : null
            )}
          </div>
        )}
      </div>
    </div>
  );
}
