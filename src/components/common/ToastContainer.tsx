import { useUIStore, type ToastType } from '../../store/uiStore';

const TONE_STYLE: Record<ToastType, { dot: string; border: string }> = {
  info: { dot: 'var(--accent)', border: 'var(--border-accent)' },
  success: { dot: 'var(--success)', border: 'rgba(5, 150, 105, 0.35)' },
  warning: { dot: 'var(--warning)', border: 'rgba(217, 119, 6, 0.35)' },
  error: { dot: 'var(--error)', border: 'rgba(220, 38, 38, 0.35)' },
};

export default function ToastContainer() {
  const toasts = useUIStore((s) => s.toasts);
  const dismissToast = useUIStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-14 right-4 z-[90] flex flex-col gap-2 max-w-sm pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const tone = TONE_STYLE[toast.type];
        return (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto surface-elevated rounded-[var(--radius-md)] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-primary animate-scale-in"
            style={{ borderColor: tone.border }}
          >
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: tone.dot }} />
            <span className="flex-1 leading-relaxed break-words">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="icon-btn w-5 h-5 shrink-0"
              aria-label="关闭提示"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
