import { memo, useEffect, useRef, useState } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { getPresetModels } from '../../api/adapters';
import type { CanvasNode as CanvasNodeType, CanvasAIGenParams } from '../../types';
import CanvasAIGenCard from './CanvasAIGenCard';
import CanvasAINodeCard from './CanvasAINodeCard';
import CanvasAIVideoCard from './CanvasAIVideoCard';
import MarkdownContent from '../common/MarkdownContent';
import Lightbox from '../common/Lightbox';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';
import { sanitizeHttpUrl } from '../../utils/url';
import { openExternalSafe } from '../../utils/desktop';
import { NODE_COLOR_MAP, getNodeTypeLabel } from './nodeTheme';
import { PORT_OFFSET_Y } from '../../utils/canvasGeometry';

interface CanvasNodeProps {
  canvasId: string;
  node: CanvasNodeType;
  isSelected: boolean;
  isConnectionTarget?: boolean;
  isConnecting?: boolean;
  animatePosition?: boolean;
  isBeingDragged?: boolean;
  onSelect: (nodeId: string, additive: boolean) => void;
  onSelectMultiple?: (ids: string[]) => void;
  onDragStart: (nodeId: string, clientX: number, clientY: number) => void;
  onResizeStart: (nodeId: string, clientX: number, clientY: number, width: number, height: number) => void;
  onStartConnection?: (fromNodeId: string, direction: 'input' | 'output', e: React.MouseEvent) => void;
  onEndConnection?: (targetNodeId: string) => void;
  onContextMenu?: (nodeId: string, e: React.MouseEvent) => void;
}

function nodeTypeIcon(type: CanvasNodeType['type']) {
  switch (type) {
    case 'ai-image':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
        </svg>
      );
    case 'ai-video':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      );
    case 'ai':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      );
    case 'image':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      );
    case 'link':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
      );
    case 'sticky':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      );
    case 'group':
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h3l2 2h7a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
        </svg>
      );
    default:
      return (
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
      );
  }
}

const CanvasNode = memo(function CanvasNode({
  canvasId,
  node,
  isSelected,
  isConnectionTarget,
  isConnecting,
  animatePosition,
  isBeingDragged,
  onSelect,
  onSelectMultiple,
  onDragStart,
  onResizeStart,
  onStartConnection,
  onEndConnection,
  onContextMenu,
}: CanvasNodeProps) {
  const { updateNode, removeNode, duplicateNode, toggleCollapseNodes, toggleLockNodes } = useCanvasStore();
  const { getActiveRelay, relays, genSettings } = useSettingsStore();
  const pushToast = useUIStore((s) => s.pushToast);

  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(node.content);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(node.title ?? '');
  const [isHovered, setIsHovered] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const swatch = NODE_COLOR_MAP[node.color ?? (node.type === 'sticky' ? 'amber' : node.type === 'group' ? 'indigo' : 'default')];
  const isBusy =
    node.isStreaming ||
    node.genStatus === 'generating' ||
    node.videoStatus === 'queued' ||
    node.videoStatus === 'in_progress';

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    updateNode(canvasId, node.id, { title: trimmed || undefined }, true);
    setIsEditingTitle(false);
  };

  // ==================== GROUP / FRAME CONTAINER ====================
  if (node.type === 'group') {
    return (
      <div
        data-node-id={node.id}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          if ((e.target as HTMLElement).closest('.node-resize')) return;
          if ((e.target as HTMLElement).closest('.node-action')) return;
          if ((e.target as HTMLElement).tagName === 'INPUT') return;
          const isHeader = Boolean((e.target as HTMLElement).closest('.group-header'));
          if (!isHeader) return;
          e.stopPropagation();
          onSelect(node.id, e.shiftKey);
          if (!node.locked) onDragStart(node.id, e.clientX, e.clientY);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu?.(node.id, e);
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`canvas-node-card canvas-node-enter absolute select-none ${animatePosition ? 'canvas-node-animate-pos' : ''}`}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          height: node.height,
          borderRadius: 18,
          background: swatch.groupBg,
          border: isSelected
            ? `2px solid ${swatch.dot}`
            : `1.5px dashed ${swatch.border}`,
          boxShadow: isSelected ? `0 0 0 4px rgba(99, 102, 241, 0.12)` : 'none',
          zIndex: 0,
          pointerEvents: 'none',
        }}
      >
        <div
          className="group-header flex items-center justify-between gap-2 px-3.5 h-10 cursor-move"
          style={{
            pointerEvents: 'auto',
            borderBottom: `1px solid ${swatch.border}`,
            background: swatch.headerTint,
            borderRadius: '16px 16px 0 0',
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setTitleDraft(node.title || '分组');
            setIsEditingTitle(true);
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: swatch.dot }} />
            {isEditingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') setIsEditingTitle(false);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="input px-1.5 py-0.5 text-xs font-semibold w-52"
              />
            ) : (
              <span className="text-xs font-semibold tracking-tight text-primary truncate">
                {node.title || '分组容器'}
              </span>
            )}
            {node.locked && (
              <span className="text-[10px] text-tertiary" title="已锁定">🔒</span>
            )}
          </div>

          {(isHovered || isSelected) && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleLockNodes(canvasId, [node.id]);
                }}
                className="node-action icon-btn w-6 h-6"
                title={node.locked ? '解锁分组' : '锁定分组'}
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={node.locked ? 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z' : 'M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z'} />
                </svg>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeNode(canvasId, node.id);
                }}
                className="node-action icon-btn w-6 h-6 hover:text-error"
                title="删除分组框（保留内部卡片）"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
        </div>

        {/* Group resize handle */}
        {!node.locked && (
          <div
            className="node-resize absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 opacity-55 hover:opacity-100"
            style={{ pointerEvents: 'auto' }}
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onSelect(node.id, false);
              onResizeStart(node.id, e.clientX, e.clientY, node.width, node.height);
            }}
            title="拖拽调整分组大小"
          >
            <svg className="w-3 h-3" style={{ color: swatch.dot }} viewBox="0 0 10 10" fill="currentColor">
              <path d="M9 1v8H1l8-8z" />
            </svg>
          </div>
        )}
      </div>
    );
  }

  // ==================== REGULAR & AI CARDS ====================
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.node-action')) return;
    if ((e.target as HTMLElement).closest('.connection-port')) return;
    if ((e.target as HTMLElement).closest('.node-head')) return;
    if ((e.target as HTMLElement).closest('.node-resize')) return;
    onSelect(node.id, e.shiftKey);
    const tag = (e.target as HTMLElement).tagName;
    if (
      tag === 'TEXTAREA' ||
      tag === 'INPUT' ||
      tag === 'SELECT' ||
      tag === 'BUTTON' ||
      tag === 'A' ||
      tag === 'VIDEO' ||
      (e.target as HTMLElement).isContentEditable
    ) {
      return;
    }
    e.stopPropagation();
    if (!node.locked) {
      onDragStart(node.id, e.clientX, e.clientY);
    }
  };

  const handleHeadMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.node-action')) return;
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    e.stopPropagation();
    onSelect(node.id, e.shiftKey);
    if (!node.locked) {
      onDragStart(node.id, e.clientX, e.clientY);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (node.type === 'image' || node.type === 'ai-image' || node.type === 'ai' || node.type === 'ai-video') return;
    if (node.collapsed) {
      e.stopPropagation();
      toggleCollapseNodes(canvasId, [node.id]);
      return;
    }
    e.stopPropagation();
    setEditValue(node.type === 'link' ? node.url || node.content : node.content);
    setIsEditing(true);
  };

  const handleSave = () => {
    const trimmed = editValue.trim();
    if (node.type === 'link') {
      const safe = sanitizeHttpUrl(trimmed);
      if (safe) {
        updateNode(canvasId, node.id, { content: safe, url: safe }, true);
      } else if (trimmed) {
        pushToast('链接地址无效，仅支持 http:// 或 https://', 'warning');
      }
    } else if (trimmed) {
      updateNode(canvasId, node.id, { content: trimmed }, true);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && node.type === 'link'))) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === 'Escape') {
      setEditValue(node.content);
      setIsEditing(false);
    }
  };

  const handleCopyContent = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(node.type === 'link' ? node.url || node.content : node.content);
      pushToast('已复制卡片内容', 'success', 1600);
    } catch {
      pushToast('复制失败', 'warning');
    }
  };

  const handlePortMouseDown = (direction: 'input' | 'output') => (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onStartConnection?.(node.id, direction, e);
  };

  const handlePortMouseUp = (e: React.MouseEvent) => {
    if (!isConnectionTarget) return;
    e.stopPropagation();
    onEndConnection?.(node.id);
  };

  const renderBody = () => {
    if (node.collapsed) {
      const preview = node.content || node.aiPrompt || node.url || '';
      return preview ? (
        <p className="text-[11px] text-tertiary truncate">{preview}</p>
      ) : null;
    }

    if (node.type === 'ai-image') {
      const relay = node.relayId ? relays.find((r) => r.id === node.relayId) : getActiveRelay();
      const enabled = getEnabledModels(relay);
      const imageModels = getImageModels(
        enabled.length > 0 ? enabled : getPresetModels(relay?.providerType ?? 'openai'),
        relay?.providerType,
      );
      const defaultModel =
        imageModels.find((model) => model.id === genSettings.imageModel)?.id ??
        imageModels[0]?.id ??
        '';
      const defaultSelection = normalizeImageSelection(
        {
          resolution: genSettings.resolution,
          aspectRatio: genSettings.aspectRatio,
          imageCount: genSettings.imageCount,
          imageQuality: genSettings.imageQuality,
          imageStyle: genSettings.imageStyle,
        },
        defaultModel,
        relay?.providerType,
      );
      const genParams: CanvasAIGenParams = node.genParams ?? {
        model: defaultModel,
        size: defaultSelection.resolution,
        quality: defaultSelection.imageQuality,
        style: defaultSelection.imageStyle,
        n: defaultSelection.imageCount,
      };
      return (
        <CanvasAIGenCard
          canvasId={canvasId}
          nodeId={node.id}
          prompt={node.content}
          genParams={genParams}
          genStatus={node.genStatus}
          generatedImages={node.generatedImages}
          error={node.error}
          connections={node.connections}
          relayId={node.relayId}
        />
      );
    }

    if (node.type === 'ai-video') {
      return <CanvasAIVideoCard canvasId={canvasId} node={node} />;
    }

    if (node.type === 'ai') {
      return (
        <CanvasAINodeCard
          canvasId={canvasId}
          node={node}
          onSelectNodes={onSelectMultiple}
        />
      );
    }

    if (isEditing) {
      return (
        <textarea
          ref={textareaRef}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleSave}
          onMouseDown={(e) => e.stopPropagation()}
          className="w-full h-full bg-transparent outline-none resize-none leading-relaxed"
          style={{ minHeight: 74, color: 'var(--text)', fontSize: 'var(--canvas-font-size, 14px)' }}
        />
      );
    }

    if (node.type === 'image' && node.url) {
      return (
        <div className="relative group/img">
          <img
            src={node.url}
            alt={node.content || '图片'}
            className="w-full h-auto rounded-[10px] object-contain"
            draggable={false}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(true);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="node-action absolute bottom-2 right-2 px-2.5 py-1 rounded-md surface-elevated text-[10px] font-medium text-primary opacity-0 group-hover/img:opacity-100 transition-opacity"
          >
            放大预览
          </button>
        </div>
      );
    }

    if (node.type === 'link' && node.url) {
      const safeHref = sanitizeHttpUrl(node.url);
      if (!safeHref) {
        return <span className="text-[13px] text-tertiary break-all">{node.content || node.url}</span>;
      }
      let hostname: string;
      try {
        hostname = new URL(safeHref).hostname;
      } catch {
        hostname = safeHref;
      }
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void openExternalSafe(safeHref);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="w-full text-left group/link rounded-[9px] p-2.5 border border-default bg-[var(--bg-subtle)] hover:border-[var(--border-accent)] transition-colors"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-secondary mb-1">
            <span className="w-2 h-2 rounded-full bg-[var(--success)] shrink-0" />
            <span className="truncate">{hostname}</span>
            <svg className="w-3 h-3 ml-auto text-tertiary group-hover/link:text-[var(--accent)] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </div>
          <p className="text-[12px] break-all line-clamp-2" style={{ color: 'var(--accent)' }}>
            {safeHref}
          </p>
        </button>
      );
    }

    if (node.type === 'sticky') {
      return (
        <div
          className="whitespace-pre-wrap leading-relaxed break-words text-primary font-normal"
          style={{ fontSize: 'var(--canvas-font-size, 14px)' }}
        >
          {node.content}
        </div>
      );
    }

    return (
      <div
        className="leading-relaxed break-words text-primary"
        style={{ fontSize: 'var(--canvas-font-size, 14px)' }}
      >
        <MarkdownContent content={node.content || '双击编辑文本'} />
      </div>
    );
  };

  const canCopyText = node.type === 'text' || node.type === 'sticky' || node.type === 'ai' || node.type === 'link';
  const showPorts = isHovered || isSelected || isConnecting || isConnectionTarget;
  const computedZ = (node.zIndex ?? 2) + (isBeingDragged ? 500 : isSelected ? 80 : isHovered ? 20 : 0);

  return (
    <>
      <div
        data-node-id={node.id}
        onMouseDown={handleMouseDown}
        onMouseUp={handlePortMouseUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu?.(node.id, e);
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`canvas-node-card canvas-node-enter absolute overflow-visible select-none ${
          animatePosition && !isBeingDragged ? 'canvas-node-animate-pos' : ''
        } ${isBeingDragged ? 'canvas-node-dragging' : ''}`}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          minHeight: node.collapsed ? 44 : node.height,
          borderRadius: 14,
          background: node.type === 'sticky' ? swatch.stickyBg : 'var(--surface-elevated)',
          border: isConnectionTarget
            ? '2px solid var(--accent)'
            : isSelected
              ? `1.5px solid ${node.color && node.color !== 'default' ? swatch.dot : 'var(--accent)'}`
              : `1px solid ${node.color && node.color !== 'default' ? swatch.border : 'var(--border)'}`,
          boxShadow: isBeingDragged
            ? '0 22px 46px -12px rgba(15, 23, 42, 0.34), 0 0 0 2px rgba(99, 102, 241, 0.25)'
            : isConnectionTarget
              ? '0 0 0 4px rgba(99, 102, 241, 0.24), var(--shadow-lg)'
              : isSelected
                ? '0 0 0 3px rgba(99, 102, 241, 0.18), var(--shadow-md)'
                : isHovered
                  ? 'var(--shadow-md)'
                  : 'var(--shadow-sm)',
          cursor: isEditing ? 'text' : node.locked ? 'default' : isBeingDragged ? 'grabbing' : 'grab',
          zIndex: computedZ,
        }}
      >
        {/* Node header */}
        <div
          className="node-head flex items-center justify-between gap-2 px-3 overflow-hidden"
          style={{
            height: 36,
            borderBottom: node.collapsed && !node.content ? 'none' : '1px solid var(--border)',
            background: swatch.headerTint,
            borderRadius: node.collapsed ? '13px' : '13px 13px 0 0',
            cursor: node.locked ? 'default' : 'move',
          }}
          onMouseDown={handleHeadMouseDown}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setTitleDraft(node.title || getNodeTypeLabel(node.type));
            setIsEditingTitle(true);
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
              style={{
                background: 'var(--surface-muted)',
                color:
                  node.color && node.color !== 'default'
                    ? swatch.dot
                    : node.type.startsWith('ai')
                      ? 'var(--accent)'
                      : 'var(--text-tertiary)',
              }}
            >
              {nodeTypeIcon(node.type)}
            </div>
            {isEditingTitle ? (
              <input
                type="text"
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') commitTitle();
                  if (e.key === 'Escape') setIsEditingTitle(false);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="input px-1.5 py-0.5 text-[11px] font-semibold w-36"
              />
            ) : (
              <span
                className="text-[12.5px] font-semibold tracking-normal truncate text-primary"
                title="双击重命名卡片"
              >
                {node.title || getNodeTypeLabel(node.type)}
              </span>
            )}
            {node.locked && (
              <span className="text-[10px] text-tertiary shrink-0" title="已锁定位置">🔒</span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {isBusy && (
              <div className="flex items-center gap-1 mr-1 px-1.5 py-0.5 rounded-full bg-[var(--accent-soft)]">
                <span className="w-1.5 h-1.5 rounded-full animate-pulse bg-[var(--accent)]" />
                <span className="text-[9px] font-semibold text-[var(--accent)]">运行中</span>
              </div>
            )}
            {(isHovered || isSelected) && !isEditing && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapseNodes(canvasId, [node.id]);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="node-action icon-btn w-5 h-5"
                  title={node.collapsed ? '展开卡片' : '折叠卡片'}
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d={node.collapsed ? 'M19 9l-7 7-7-7' : 'M5 15l7-7 7 7'} />
                  </svg>
                </button>
                {canCopyText && (
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="node-action icon-btn w-5 h-5"
                    title="复制内容"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const copyId = duplicateNode(canvasId, node.id);
                    if (copyId) onSelect(copyId, false);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="node-action icon-btn w-5 h-5"
                  title="克隆卡片 (Ctrl+D)"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                </button>
                {!node.locked && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeNode(canvasId, node.id);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="node-action icon-btn w-5 h-5 hover:text-error"
                    title="删除卡片 (Delete)"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Node body */}
        {(!node.collapsed || Boolean(node.content || node.aiPrompt || node.url)) && (
          <div
            className={node.collapsed ? 'px-3 py-1.5' : 'px-3 py-2.5'}
            style={{ cursor: isEditing ? 'text' : node.locked ? 'default' : 'grab' }}
          >
            {renderBody()}
          </div>
        )}

        {/* Universal Left Input Port */}
        <button
          type="button"
          onMouseDown={handlePortMouseDown('input')}
          onMouseUp={handlePortMouseUp}
          className={`connection-port absolute w-4 h-4 rounded-full flex items-center justify-center transition-all duration-150 z-10 shadow-sm ${
            showPorts ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
          } ${isConnectionTarget ? 'scale-125 ring-4 ring-[var(--accent-soft)]' : 'hover:scale-125'}`}
          style={{
            left: -8,
            top: node.collapsed ? 14 : PORT_OFFSET_Y - 8,
            background: 'var(--accent)',
            color: '#fff',
          }}
          title="输入端口：从其他卡片连线至此传入上下文或参考图"
          aria-label="输入连接端口"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-white" />
        </button>

        {/* Universal Right Output Port */}
        <button
          type="button"
          onMouseDown={handlePortMouseDown('output')}
          onMouseUp={handlePortMouseUp}
          className={`connection-port absolute w-4 h-4 rounded-full flex items-center justify-center transition-all duration-150 z-10 shadow-sm ${
            showPorts ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
          } hover:scale-125`}
          style={{
            right: -8,
            top: node.collapsed ? 14 : PORT_OFFSET_Y - 8,
            background: 'var(--accent-2)',
            color: '#fff',
          }}
          title="输出端口：拖拽连线到任意卡片或 AI 节点"
          aria-label="输出连接端口"
        >
          <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.8} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Bottom-right resize handle */}
        {(isHovered || isSelected) && !isEditing && !node.collapsed && !node.locked && (
          <div
            className="node-resize absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-1 opacity-60 hover:opacity-100"
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onResizeStart(node.id, e.clientX, e.clientY, node.width, node.height);
            }}
            title="拖拽调整卡片尺寸"
          >
            <svg className="w-2.5 h-2.5 text-tertiary" viewBox="0 0 10 10" fill="currentColor">
              <path d="M9 1v8H1l8-8z" />
            </svg>
          </div>
        )}
      </div>

      {lightboxOpen && node.type === 'image' && node.url && (
        <Lightbox
          images={[{ id: node.id, url: node.url, revisedPrompt: node.content }]}
          index={0}
          onClose={() => setLightboxOpen(false)}
          filePrefix="canvas-node"
        />
      )}
    </>
  );
});

export default CanvasNode;
