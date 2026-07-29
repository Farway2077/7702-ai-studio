interface CanvasToolbarProps {
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddLink: () => void;
  onAddAIGen: () => void;
}

export default function CanvasToolbar({
  scale,
  onZoomIn,
  onZoomOut,
  onFitView,
  onAddText,
  onAddImage,
  onAddLink,
  onAddAIGen,
}: CanvasToolbarProps) {
  const btnClass =
    'w-8 h-8 rounded-[var(--radius-sm)] flex items-center justify-center surface-strong hover:surface-hover transition-colors';

  return (
    <div className="canvas-ui absolute top-3 left-3 z-20 flex flex-col gap-2">
      <div className="surface-strong rounded-[var(--radius-sm)] p-1 flex flex-col gap-1">
        <button onClick={onAddText} className={btnClass} title="添加文本">
          <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
        </button>
        <button onClick={onAddImage} className={btnClass} title="添加图片">
          <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>
        <button onClick={onAddLink} className={btnClass} title="添加链接">
          <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
        </button>
        <button onClick={onAddAIGen} className={btnClass} title="添加 AI 生图卡片" style={{ color: 'var(--accent)' }}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
          </svg>
        </button>
      </div>

      <div className="surface-strong rounded-[var(--radius-sm)] p-1 flex flex-col gap-1">
        <button onClick={onZoomIn} className={btnClass} title="放大">
          <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>
        <button
          onClick={onFitView}
          className="px-2 h-8 rounded-[var(--radius-sm)] surface-strong hover:surface-hover text-[11px] font-medium text-secondary hover:text-primary transition-colors"
          title="适应视图"
        >
          {Math.round(scale * 100)}%
        </button>
        <button onClick={onZoomOut} className={btnClass} title="缩小">
          <svg className="w-4 h-4 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
          </svg>
        </button>
      </div>
    </div>
  );
}
