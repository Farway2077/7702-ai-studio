import { useState } from 'react';
import type { GeneratedImage } from '../../types';

export default function ImageCard({ image }: { image: GeneratedImage }) {
  const [preview, setPreview] = useState(false);

  return (
    <>
      <div
        className="relative group cursor-pointer rounded-[var(--radius-md)] overflow-hidden transition-transform duration-200 hover:scale-[1.01] surface-strong animate-scale-in"
        onClick={() => setPreview(true)}
      >
        <img
          src={image.url}
          alt={image.revisedPrompt || '生成的图片'}
          className="w-full h-44 object-cover"
          loading="lazy"
        />
        <div className="absolute inset-0 flex items-end justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-3"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), transparent)' }}
        >
          <div className="w-8 h-8 rounded-md surface flex items-center justify-center">
            <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
            </svg>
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
