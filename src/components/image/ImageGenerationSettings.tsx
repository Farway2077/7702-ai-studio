import { useEffect, useMemo } from 'react';
import type {
  ApiProviderType,
  ImageQuality,
  ImageSize,
  ImageStyle,
  ModelInfo,
} from '../../types';
import {
  formatImagePreset,
  getImageModelCapabilities,
  normalizeImageSelection,
} from '../../config/imageGeneration';

export interface ImageGenerationValue {
  model: string;
  size: ImageSize;
  quality: ImageQuality;
  style: ImageStyle;
  n: number;
}

interface ImageGenerationSettingsProps {
  models: ModelInfo[];
  protocol: ApiProviderType;
  value: ImageGenerationValue;
  onChange: (value: ImageGenerationValue) => void;
  compact?: boolean;
  stopPointerPropagation?: boolean;
}

function sameValue(a: ImageGenerationValue, b: ImageGenerationValue): boolean {
  return a.model === b.model && a.size === b.size && a.quality === b.quality &&
    a.style === b.style && a.n === b.n;
}

export default function ImageGenerationSettings({
  models,
  protocol,
  value,
  onChange,
  compact = false,
  stopPointerPropagation = false,
}: ImageGenerationSettingsProps) {
  const capabilities = useMemo(
    () => getImageModelCapabilities(value.model, protocol),
    [value.model, protocol],
  );
  const normalized = useMemo(() => {
    const selection = normalizeImageSelection(
      {
        resolution: value.size,
        aspectRatio:
          capabilities.presets.find((preset) => preset.value === value.size)?.aspectRatio ?? '1:1',
        imageCount: value.n,
        imageQuality: value.quality,
        imageStyle: value.style,
      },
      value.model,
      protocol,
    );
    return {
      model: value.model,
      size: selection.resolution,
      quality: selection.imageQuality,
      style: selection.imageStyle,
      n: selection.imageCount,
    };
  }, [capabilities.presets, protocol, value]);

  useEffect(() => {
    if (!sameValue(value, normalized)) onChange(normalized);
  }, [normalized, onChange, value]);

  const activePreset = capabilities.presets.find(
    (preset) => preset.value === normalized.size,
  ) ?? capabilities.presets[0];
  const presetsForRatio = capabilities.presets.filter(
    (preset) => preset.aspectRatio === activePreset.aspectRatio,
  );
  const labelClass = compact
    ? 'block text-[9px] font-semibold uppercase tracking-wider mb-1'
    : 'block text-[10px] font-semibold uppercase tracking-wider text-tertiary mb-1.5';
  const selectClass = compact
    ? 'w-full px-2.5 py-1.5 text-[11px] font-medium outline-none select'
    : 'select w-full px-2.5 py-2 text-xs';

  const emit = (updates: Partial<ImageGenerationValue>) => {
    onChange({ ...normalized, ...updates });
  };

  const handleModelChange = (model: string) => {
    const selection = normalizeImageSelection(
      {
        resolution: normalized.size,
        aspectRatio: activePreset.aspectRatio,
        imageCount: normalized.n,
        imageQuality: normalized.quality,
        imageStyle: normalized.style,
      },
      model,
      protocol,
    );
    onChange({
      model,
      size: selection.resolution,
      quality: selection.imageQuality,
      style: selection.imageStyle,
      n: selection.imageCount,
    });
  };

  const handleAspectRatioChange = (aspectRatio: string) => {
    const candidates = capabilities.presets.filter(
      (preset) => preset.aspectRatio === aspectRatio,
    );
    const preset = candidates.find((candidate) => candidate.tier === activePreset.tier) ??
      candidates.find((candidate) => candidate.recommended) ?? candidates[0];
    if (preset) emit({ size: preset.value });
  };

  return (
    <div
      className={compact ? 'space-y-2.5' : 'space-y-3'}
      onMouseDown={stopPointerPropagation ? (event) => event.stopPropagation() : undefined}
    >
      <div>
        <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
          生图模型
        </label>
        <select
          value={normalized.model}
          onChange={(event) => handleModelChange(event.target.value)}
          className={selectClass}
          aria-label="生图模型"
        >
          {models.length > 0 ? models.map((model) => (
            <option key={model.id} value={model.id}>{model.name}</option>
          )) : <option value="">暂无可用模型</option>}
        </select>
        <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-tertiary">
          <span>{capabilities.label}</span>
          <span>最多 {capabilities.maxCount} 张</span>
        </div>
      </div>

      <div>
        <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
          画面比例
        </label>
        <div className="flex flex-wrap gap-1">
          {capabilities.aspectRatios.map((aspectRatio) => (
            <button
              key={aspectRatio}
              type="button"
              onClick={() => handleAspectRatioChange(aspectRatio)}
              className={`px-2 py-1 text-[10px] font-semibold rounded-[var(--radius-sm)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                activePreset.aspectRatio === aspectRatio
                  ? 'chip-active'
                  : 'surface text-tertiary hover:text-secondary'
              }`}
              aria-pressed={activePreset.aspectRatio === aspectRatio}
            >
              {aspectRatio}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
          分辨率
        </label>
        <select
          value={normalized.size}
          onChange={(event) => emit({ size: event.target.value as ImageSize })}
          className={selectClass}
          aria-label="图片分辨率"
        >
          {presetsForRatio.map((preset) => (
            <option key={preset.value} value={preset.value}>
              {formatImagePreset(preset)}{preset.recommended ? ' · 推荐' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className={`grid gap-1.5 ${capabilities.supportsStyle ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <div>
          <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
            画质
          </label>
          <select
            value={normalized.quality}
            onChange={(event) => emit({ quality: event.target.value as ImageQuality })}
            className={selectClass}
            aria-label="图片画质"
          >
            {capabilities.qualityOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        {capabilities.supportsStyle && (
          <div>
            <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
              风格
            </label>
            <select
              value={normalized.style}
              onChange={(event) => emit({ style: event.target.value as ImageStyle })}
              className={selectClass}
              aria-label="图片风格"
            >
              <option value="vivid">鲜明</option>
              <option value="natural">自然</option>
            </select>
          </div>
        )}
        <div>
          <label className={labelClass} style={compact ? { color: 'var(--text-tertiary)' } : undefined}>
            数量
          </label>
          <select
            value={normalized.n}
            onChange={(event) => emit({ n: Number(event.target.value) })}
            className={selectClass}
            aria-label="生成数量"
          >
            {Array.from({ length: capabilities.maxCount }, (_, index) => index + 1).map((count) => (
              <option key={count} value={count}>{count} 张</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
