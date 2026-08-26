import { describe, expect, it } from 'vitest';
import {
  getGeminiImageConfig,
  getImageModelCapabilities,
  getImageModels,
  normalizeImageSelection,
} from './imageGeneration';
import type { ModelInfo } from '../types';

describe('image model capabilities', () => {
  it('uses GPT Image sizes and modern quality levels', () => {
    const capabilities = getImageModelCapabilities('gpt-image-2', 'openai');

    expect(capabilities.family).toBe('gpt-image');
    expect(capabilities.presets.map((preset) => preset.value)).toEqual([
      '1024x1024',
      '1536x1024',
      '1024x1536',
    ]);
    expect(capabilities.qualityOptions.map((option) => option.value)).toEqual([
      'auto',
      'low',
      'medium',
      'high',
    ]);
  });

  it('limits DALL-E 3 to one image and its three supported sizes', () => {
    const capabilities = getImageModelCapabilities('dall-e-3', 'openai');

    expect(capabilities.maxCount).toBe(1);
    expect(capabilities.presets.map((preset) => preset.value)).toEqual([
      '1024x1024',
      '1792x1024',
      '1024x1792',
    ]);
    expect(capabilities.supportsStyle).toBe(true);
  });

  it('offers 1K, 2K and 4K presets for Gemini 3 image models', () => {
    const capabilities = getImageModelCapabilities(
      'gemini-3.1-flash-image',
      'gemini',
    );

    expect(capabilities.family).toBe('gemini-image');
    expect(new Set(capabilities.presets.map((preset) => preset.tier))).toEqual(
      new Set(['1K', '2K', '4K']),
    );
    expect(capabilities.aspectRatios).toContain('16:9');
    expect(capabilities.aspectRatios).toContain('4:5');
  });

  it('keeps unknown compatible models available when no capability flags exist', () => {
    const models: ModelInfo[] = [
      { id: 'custom-art-v7', name: 'Custom Art V7' },
      { id: 'custom-chat-v2', name: 'Custom Chat V2' },
    ];

    expect(getImageModels(models, 'openai')).toEqual(models);
  });
});

describe('image setting normalization', () => {
  it('preserves the aspect ratio when switching to an incompatible model', () => {
    const normalized = normalizeImageSelection(
      {
        resolution: '2560x1440',
        aspectRatio: '16:9',
        imageCount: 4,
        imageQuality: 'hd',
        imageStyle: 'vivid',
      },
      'gpt-image-2',
      'openai',
    );

    expect(normalized.resolution).toBe('1536x1024');
    expect(normalized.aspectRatio).toBe('3:2');
    expect(normalized.imageCount).toBe(4);
    expect(normalized.imageQuality).toBe('auto');
  });

  it('clamps image count for DALL-E 3', () => {
    const normalized = normalizeImageSelection(
      {
        resolution: '1024x1024',
        aspectRatio: '1:1',
        imageCount: 4,
        imageQuality: 'hd',
        imageStyle: 'natural',
      },
      'dall-e-3',
      'openai',
    );

    expect(normalized.imageCount).toBe(1);
    expect(normalized.imageQuality).toBe('hd');
    expect(normalized.imageStyle).toBe('natural');
  });

  it('maps Gemini pixel presets to API aspect ratio and image size', () => {
    expect(getGeminiImageConfig('2752x1536')).toEqual({
      aspectRatio: '16:9',
      imageSize: '2K',
    });
    expect(getGeminiImageConfig('1024x1024')).toEqual({
      aspectRatio: '1:1',
      imageSize: '1K',
    });
  });
});
