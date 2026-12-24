import { useCanvasStore } from '../../store/canvasStore';
import { CANVAS_TEMPLATES } from '../../config/canvasTemplates';
import InfiniteCanvas from './InfiniteCanvas';

interface CanvasPanelProps {
  paletteOpen?: boolean;
  onPaletteOpenChange?: (open: boolean) => void;
}

export default function CanvasPanel({
  paletteOpen,
  onPaletteOpenChange,
}: CanvasPanelProps) {
  const { canvases, activeCanvasId, newCanvas, createCanvasFromTemplate } = useCanvasStore();
  const activeCanvas = canvases.find((c) => c.id === activeCanvasId);

  if (!activeCanvas) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center relative overflow-y-auto px-6 py-10 animate-fade-in">
        <div className="relative z-10 text-center max-w-2xl w-full">
          <div
            className="w-14 h-14 mx-auto mb-5 rounded-[18px] flex items-center justify-center text-white"
            style={{
              background: 'var(--accent-gradient)',
              boxShadow: 'var(--shadow-glow)',
            }}
          >
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 5a1 1 0 011-1h5v5H4V5zm10 0h5a1 1 0 011 1v5h-6V5zM4 14h6v6H5a1 1 0 01-1-1v-5zm10 0h6v5a1 1 0 01-1 1h-5v-6z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-primary mb-2 tracking-tight">7702 无限画布</h1>
          <p className="text-sm text-secondary max-w-md mx-auto leading-relaxed mb-6">
            空间化组织笔记、图片、分组与多模态 AI 节点流，支持连线上下文对话、生图与生视频。
          </p>
          <button type="button" onClick={() => newCanvas()} className="btn btn-primary mb-8">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
            </svg>
            新建空白画布
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            {CANVAS_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => createCanvasFromTemplate(tpl.id)}
                className="surface-strong hover:surface-hover rounded-[14px] p-4 transition-all hover:-translate-y-0.5 text-left"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-primary">{tpl.name}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
                    {tpl.badge}
                  </span>
                </div>
                <p className="text-[11px] text-tertiary leading-relaxed">{tpl.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <InfiniteCanvas
        key={activeCanvas.id}
        canvasId={activeCanvas.id}
        paletteOpenExternal={paletteOpen}
        onPaletteOpenChange={onPaletteOpenChange}
      />
    </div>
  );
}
