import { useState, useRef, useEffect } from 'react';
import { useCanvasAI } from '../../hooks/useCanvasAI';
import type { CanvasView } from '../../types';

interface CanvasInputProps {
  canvasId: string;
  view: CanvasView;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export default function CanvasInput({ canvasId, view, containerRef }: CanvasInputProps) {
  const [text, setText] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { generateOnCanvas, cancelGeneration, isGenerating } = useCanvasAI();

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
    }
  }, [text]);

  const handleSend = () => {
    if (!text.trim() || isGenerating) return;
    const rect = containerRef.current?.getBoundingClientRect();
    const targetX = rect ? (rect.width / 2 - view.x) / view.scale - 160 : 0;
    const targetY = rect ? (rect.height / 2 - view.y) / view.scale - 60 : 0;
    generateOnCanvas(canvasId, text.trim(), targetX, targetY);
    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="canvas-ui absolute bottom-4 right-4 z-20 w-80">
      <div
        className={`surface-elevated rounded-[var(--radius-xl)] p-2 transition-all duration-300 ${
          isFocused ? 'border-[var(--border-accent)]' : ''
        }`}
        style={{
          boxShadow: isFocused
            ? '0 0 0 3px rgba(99, 102, 241, 0.1), 0 12px 40px rgba(0,0,0,0.08)'
            : '0 2px 8px rgba(0,0,0,0.04)',
        }}
      >
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder="对 AI 提问，Enter 发送…"
          rows={1}
          disabled={isGenerating}
          className="w-full bg-transparent border-none outline-none resize-none text-sm text-primary placeholder:text-tertiary px-2 py-1.5 disabled:opacity-50"
        />
        <div className="flex items-center justify-between px-2 pb-1">
          <span className="text-[10px] text-tertiary">
            {isGenerating ? 'AI 思考中…' : 'Shift + Enter 换行'}
          </span>
          {isGenerating ? (
            <button
              onClick={cancelGeneration}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0"
              style={{ background: 'var(--error)' }}
              title="停止生成"
            >
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                <rect x="7" y="7" width="10" height="10" rx="1.5" />
              </svg>
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!text.trim()}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white transition-all hover:scale-105 active:scale-95 shrink-0 disabled:opacity-40"
              style={{
                background: text.trim()
                  ? 'linear-gradient(135deg, var(--accent), var(--accent-hover))'
                  : 'var(--surface-muted)',
              }}
              title="发送"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
