import { describe, expect, it } from 'vitest';
import { validateVideoGeneration } from './videoGeneration';

const base = {
  prompt: 'A quiet lake at sunrise',
  model: 'video-model',
  image: undefined,
  extraImages: [] as string[],
};

describe('video generation validation', () => {
  it('allows text to video without images', () => {
    expect(validateVideoGeneration({ ...base, mode: 'text2video' })).toBeNull();
  });

  it('requires a source image for image to video', () => {
    expect(validateVideoGeneration({ ...base, mode: 'image2video' })).toBe('请先上传一张参考图片');
  });

  it('requires at least two images for multi-image video', () => {
    expect(validateVideoGeneration({ ...base, mode: 'multiimage', extraImages: ['one'] })).toBe('多图视频至少需要 2 张参考图片');
  });

  it('requires a start and end frame for keyframes', () => {
    expect(validateVideoGeneration({ ...base, mode: 'keyframes', extraImages: ['start'] })).toBe('关键帧模式至少需要首帧和尾帧 2 张图片');
  });

  it('rejects missing prompt and model', () => {
    expect(validateVideoGeneration({ ...base, mode: 'text2video', prompt: '' })).toBe('请输入视频描述');
    expect(validateVideoGeneration({ ...base, mode: 'text2video', model: '' })).toBe('请选择视频模型');
  });
});
