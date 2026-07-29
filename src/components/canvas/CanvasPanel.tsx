import { useCanvasStore } from '../../store/canvasStore';
import InfiniteCanvas from './InfiniteCanvas';

export default function CanvasPanel() {
  const { canvases, activeCanvasId, newCanvas } = useCanvasStore();
  const activeCanvas = canvases.find((c) => c.id === activeCanvasId);

  if (!activeCanvas) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center relative overflow-hidden animate-fade-in">
        <div className="relative z-10 text-center px-6">
          <div className="relative inline-block mb-6">
            <div
              className="w-14 h-14 rounded-[var(--radius-lg)] flex items-center justify-center"
              style={{ background: 'var(--surface-muted)', color: 'var(--accent)' }}
            >
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
              </svg>
            </div>
          </div>
          <h1 className="text-xl font-semibold text-primary mb-2 tracking-tight">无限画布</h1>
          <p className="text-sm text-secondary max-w-sm mx-auto leading-relaxed mb-6">
            自由组织想法、图片、链接与 AI 灵感。
            <br />
            点击左侧「新画布」开始创作。
          </p>
          <button
            onClick={newCanvas}
            className="btn btn-primary"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
            </svg>
            创建新画布
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 animate-fade-in">
      <div className="shrink-0 px-5 py-3 border-b border-default flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md surface-muted flex items-center justify-center">
            <svg className="w-4 h-4 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a2 2 0 01-2 2H6a2 2 0 01-2-2V5zM6 10h12M6 14h12M6 18h12" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-primary truncate">{activeCanvas.title}</p>
            <p className="text-[11px] text-tertiary">{activeCanvas.nodes.length} 个卡片</p>
          </div>
        </div>
      </div>

      <InfiniteCanvas canvasId={activeCanvas.id} />
    </div>
  );
}
