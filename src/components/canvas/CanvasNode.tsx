import { useState, useRef, useEffect } from 'react';
import { useCanvasStore } from '../../store/canvasStore';
import { useSettingsStore } from '../../store/settingsStore';
import { getEnabledModels } from '../../store/settingsStore';
import type { CanvasNode as CanvasNodeType, CanvasAIGenParams } from '../../types';
import CanvasAIGenCard from './CanvasAIGenCard';
import { getImageModels, normalizeImageSelection } from '../../config/imageGeneration';

interface CanvasNodeProps {
  canvasId: string;
  node: CanvasNodeType;
  scale: number;
  onDragStart: (nodeId: string, offsetX: number, offsetY: number) => void;
  onStartConnection?: (fromNodeId: string, e: React.MouseEvent) => void;
  onEndConnection?: (targetNodeId: string) => void;
  isConnectionTarget?: boolean;
}

function nodeTypeIcon(type: CanvasNodeType['type']) {
  switch (type) {
    case 'ai-image':
      return (
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 3l.9 2.1L8 6l-2.1.9L5 9l-.9-2.1L2 6l2.1-.9L5 3zM19 13l.9 2.1L22 16l-2.1.9L19 19l-.9-2.1L16 16l2.1-.9L19 13z" />
        </svg>
      );
    case 'ai':
      return (
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      );
    case 'image':
      return (
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      );
    case 'link':
      return (
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
      );
    default:
      return (
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
      );
  }
}

function nodeTypeLabel(type: CanvasNodeType['type']) {
  switch (type) {
    case 'ai-image': return 'AI 生图';
    case 'ai': return 'AI 对话';
    case 'image': return '图片';
    case 'link': return '链接';
    default: return '文本';
  }
}

export default function CanvasNode({
  canvasId,
  node,
  scale,
  onDragStart,
  onStartConnection,
  onEndConnection,
  isConnectionTarget,
}: CanvasNodeProps) {
  const { updateNode, removeNode } = useCanvasStore();
  const { getActiveRelay, relays, genSettings } = useSettingsStore();
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(node.content);
  const [isHovered, setIsHovered] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.node-action')) return;
    if ((e.target as HTMLElement).closest('.connection-port')) return;
    if ((e.target as HTMLElement).closest('.node-head')) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || (e.target as HTMLElement).isContentEditable) return;
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const offsetX = (e.clientX - rect.left) / scale;
    const offsetY = (e.clientY - rect.top) / scale;
    onDragStart(node.id, offsetX, offsetY);
  };

  const handleHeadMouseDown = (e: React.MouseEvent) => {
    // 头部拖拽也触发节点移动
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).closest('.canvas-node-card')?.getBoundingClientRect();
    if (!rect) return;
    const offsetX = (e.clientX - rect.left) / scale;
    const offsetY = (e.clientY - rect.top) / scale;
    onDragStart(node.id, offsetX, offsetY);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (node.type === 'image' || node.type === 'ai-image') return;
    e.stopPropagation();
    setEditValue(node.content);
    setIsEditing(true);
  };

  const handleSave = () => {
    updateNode(canvasId, node.id, { content: editValue.trim() });
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === 'Escape') {
      setEditValue(node.content);
      setIsEditing(false);
    }
  };

  const handleDelete = () => {
    removeNode(canvasId, node.id);
  };

  const handlePortMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onStartConnection?.(node.id, e);
  };

  const handlePortMouseUp = (e: React.MouseEvent) => {
    if (!isConnectionTarget) return;
    e.stopPropagation();
    onEndConnection?.(node.id);
  };

  const renderContent = () => {
    if (node.type === 'ai-image') {
      const relay = node.relayId ? relays.find((r) => r.id === node.relayId) : getActiveRelay();
      const imageModels = getImageModels(getEnabledModels(relay), relay?.providerType);
      const defaultModel = imageModels.find((model) => model.id === genSettings.imageModel)?.id ?? imageModels[0]?.id ?? 'dall-e-3';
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
        <div className="ai-gen-card">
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
        </div>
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
          className="w-full h-full bg-transparent outline-none resize-none text-[13px] leading-relaxed"
          style={{ minHeight: 60, color: 'var(--text)' }}
        />
      );
    }

    if (node.type === 'image' && node.url) {
      return (
        <img
          src={node.url}
          alt={node.content || '图片'}
          className="w-full h-auto rounded-[14px] object-contain"
          draggable={false}
        />
      );
    }

    if (node.type === 'link' && node.url) {
      return (
        <a
          href={node.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[13px] hover:underline break-all line-clamp-3"
          style={{ color: 'var(--accent)' }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {node.content || node.url}
        </a>
      );
    }

    return (
      <div className="text-[13px] whitespace-pre-wrap leading-relaxed break-words" style={{ color: 'var(--text)' }}>
        {node.content}
        {node.isStreaming && (
          <span className="inline-block w-1.5 h-4 ml-0.5 align-middle animate-pulse" style={{ background: 'var(--accent)' }} />
        )}
      </div>
    );
  };

  const showConnectionPort = node.type === 'ai-image';

  return (
    <div
      onMouseDown={handleMouseDown}
      onMouseUp={handlePortMouseUp}
      onDoubleClick={handleDoubleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="canvas-node-card absolute overflow-visible select-none"
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        minHeight: node.height,
        borderRadius: 12,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        boxShadow: isHovered
          ? '0 4px 16px rgba(0,0,0,0.06)'
          : 'none',
        cursor: isEditing ? 'text' : 'grab',
        outline: isConnectionTarget ? '2px solid var(--accent)' : undefined,
        outlineOffset: 2,
        transition: 'box-shadow 0.15s ease',
        zIndex: isHovered ? 3 : 2,
      }}
    >
      {/* Node head — 仿照参考项目 .node-head */}
      <div
        className="node-head flex items-center justify-between gap-2.5 px-3 overflow-hidden cursor-move"
        style={{
          height: 36,
          borderBottom: '1px solid var(--border)',
          borderRadius: '11px 11px 0 0',
        }}
        onMouseDown={handleHeadMouseDown}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-4 h-4 rounded flex items-center justify-center shrink-0"
            style={{ background: 'var(--surface-muted)', color: 'var(--text-tertiary)' }}
          >
            {nodeTypeIcon(node.type)}
          </div>
          <span
            className="text-[10px] font-semibold uppercase tracking-wider truncate"
            style={{ color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}
          >
            {node.title || nodeTypeLabel(node.type)}
          </span>
        </div>
        {node.genStatus === 'generating' && (
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--accent)' }} />
            <span className="text-[9px] font-semibold tracking-wider uppercase" style={{ color: 'var(--text-tertiary)' }}>运行中</span>
          </div>
        )}
      </div>

      {/* Node body — 仿照参考项目 .node-body */}
      <div className="px-3 py-3" style={{ cursor: isEditing ? 'text' : 'grab' }}>
        {renderContent()}
      </div>

      {/* Connection port — 输入端口在左侧 */}
      {showConnectionPort && (
        <button
          onMouseDown={handlePortMouseDown}
          className="connection-port absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full flex items-center justify-center hover:scale-125 transition-transform z-10"
          style={{
            left: -8,
            background: 'var(--accent)',
            color: '#fff',
          }}
          title="拖拽到图片卡片以建立参考图连接"
        >
          <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
          </svg>
        </button>
      )}

      {/* Delete button */}
      {isHovered && !isEditing && (
        <button
          onClick={handleDelete}
          onMouseDown={(e) => e.stopPropagation()}
          className="node-action absolute -top-2 -right-2 w-5 h-5 rounded-full flex items-center justify-center hover:scale-110 transition-transform"
          style={{ background: 'var(--error)', color: '#fff' }}
          title="删除"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
