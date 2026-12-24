import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GeneratedImage } from '../../types';
import ImageResultActions from '../image/ImageResultActions';

interface LightboxProps {
  images: GeneratedImage[];
  index: number;
  onClose: () => void;
  onIndexChange?: (next: number) => void;
  filePrefix?: string;
  extraActions?: (image: GeneratedImage) => ReactNode;
}

export default function Lightbox({
  images,
  index,
  onClose,
  onIndexChange,
  filePrefix = 'ai-image',
  extraActions,
}: LightboxProps) {
  const current = images[index];
  const hasMultiple = images.length > 1 && Boolean(onIndexChange);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (hasMultiple && onIndexChange && e.key === 'ArrowLeft') {
        e.preventDefault();
        onIndexChange((index - 1 + images.length) % images.length);
      } else if (hasMultiple && onIndexChange && e.key === 'ArrowRight') {
        e.preventDefault();
        onIndexChange((index + 1) % images.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasMultiple, images.length, index, onClose, onIndexChange]);

  if (!current || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-fade-in"
      style={{ background: 'rgba(6, 8, 16, 0.88)', backdropFilter: 'blur(8px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onClick={onClose}
    >
      <div
        className="absolute top-4 left-4 flex items-center gap-2 z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <ImageResultActions
          url={current.url}
          fileName={`${filePrefix}-${current.id}.png`}
        />
        {extraActions?.(current)}
        {hasMultiple && (
          <span className="h-9 px-3 rounded-[var(--radius-sm)] surface flex items-center text-xs font-medium text-primary">
            {index + 1} / {images.length}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 z-10 w-10 h-10 flex items-center justify-center rounded-[var(--radius-sm)] surface text-primary hover:surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-label="关闭预览"
        title="关闭 (Esc)"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      {hasMultiple && onIndexChange && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange((index - 1 + images.length) % images.length);
            }}
            className="absolute left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 flex items-center justify-center rounded-full surface text-primary hover:surface-hover transition-colors"
            aria-label="上一张"
            title="上一张 (←)"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange((index + 1) % images.length);
            }}
            className="absolute right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 flex items-center justify-center rounded-full surface text-primary hover:surface-hover transition-colors"
            aria-label="下一张"
            title="下一张 (→)"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}

      <img
        src={current.url}
        alt={current.revisedPrompt || '生成的图片'}
        className="max-w-[92vw] max-h-[84vh] rounded-[var(--radius-md)] object-contain animate-scale-in shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      />

      {current.revisedPrompt && (
        <div
          className="absolute bottom-5 left-1/2 -translate-x-1/2 max-w-xl px-4 py-2.5 rounded-[var(--radius-md)] text-xs surface-elevated text-primary leading-relaxed"
          onClick={(e) => e.stopPropagation()}
        >
          {current.revisedPrompt}
        </div>
      )}
    </div>,
    document.body,
  );
}
