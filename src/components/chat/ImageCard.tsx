import { useState } from 'react';
import type { GeneratedImage } from '../../types';
import ImageResultActions from '../image/ImageResultActions';

export default function ImageCard({ image }: { image: GeneratedImage }) {
  const [preview, setPreview] = useState(false);

  return (
    <>
      <div
        className="relative group rounded-[var(--radius-md)] overflow-hidden transition-transform duration-200 hover:scale-[1.01] surface-strong animate-scale-in"
      >
        <button
          type="button"
          onClick={() => setPreview(true)}
          className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          aria-label="预览生成的图片"
        >
          <img
            src={image.url}
            alt={image.revisedPrompt || '生成的图片'}
            className="w-full h-44 object-cover"
            loading="lazy"
          />
        </button>
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200 p-3"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), transparent)' }}
        >
          <div className="pointer-events-auto">
            <ImageResultActions url={image.url} compact />
          </div>
        </div>
      </div>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(0,0,0,0.85)' }}
          onClick={() => setPreview(false)}
        >
          <img
            src={image.url}
            alt={image.revisedPrompt || '生成的图片'}
            className="max-w-full max-h-[90vh] rounded-[var(--radius-md)] object-contain animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            onClick={() => setPreview(false)}
            className="absolute top-5 right-5 w-10 h-10 flex items-center justify-center rounded-md surface text-primary hover:surface-hover transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <div className="absolute top-5 left-5">
            <ImageResultActions url={image.url} fileName={`ai-image-${image.id}.png`} />
          </div>
          {image.revisedPrompt && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 max-w-lg px-4 py-2.5 rounded-md text-xs surface-elevated text-primary">
              {image.revisedPrompt}
            </div>
          )}
        </div>
      )}
    </>
  );
}
