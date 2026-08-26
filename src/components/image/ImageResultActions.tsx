import { useState } from 'react';

interface ImageResultActionsProps {
  url: string;
  fileName?: string;
  compact?: boolean;
}

export default function ImageResultActions({
  url,
  fileName,
  compact = false,
}: ImageResultActionsProps) {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleOpen = (event: React.MouseEvent) => {
    event.stopPropagation();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = async (event: React.MouseEvent) => {
    event.stopPropagation();
    setIsDownloading(true);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName || 'ai-generated-image.png';
      anchor.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      setIsDownloading(false);
    }
  };

  const buttonClass = compact
    ? 'w-7 h-7 rounded-md'
    : 'h-9 px-3 rounded-[var(--radius-sm)]';

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="图片操作">
      <button
        type="button"
        onClick={handleOpen}
        className={`${buttonClass} surface flex items-center justify-center gap-1.5 text-xs font-medium text-primary hover:surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]`}
        title="在新窗口打开"
        aria-label="在新窗口打开图片"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 3h7m0 0v7m0-7L10 14M5 7v12h12v-5" />
        </svg>
        {!compact && '打开'}
      </button>
      <button
        type="button"
        onClick={handleDownload}
        disabled={isDownloading}
        className={`${buttonClass} surface flex items-center justify-center gap-1.5 text-xs font-medium text-primary hover:surface-hover transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]`}
        title="下载图片"
        aria-label="下载图片"
      >
        <svg className={`w-4 h-4 ${isDownloading ? 'animate-pulse' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
        </svg>
        {!compact && (isDownloading ? '下载中' : '下载')}
      </button>
    </div>
  );
}
