import type { VideoGenMode } from '../types';

interface VideoGenerationInput {
  mode: VideoGenMode;
  prompt: string;
  model: string;
  image?: string;
  extraImages: string[];
}

export function validateVideoGeneration(input: VideoGenerationInput): string | null {
  if (!input.prompt.trim()) return '请输入视频描述';
  if (!input.model) return '请选择视频模型';
  if (input.mode === 'image2video' && !input.image) {
    return '请先上传一张参考图片';
  }
  if (input.mode === 'multiimage' && input.extraImages.length < 2) {
    return '多图视频至少需要 2 张参考图片';
  }
  if (input.mode === 'keyframes' && input.extraImages.length < 2) {
    return '关键帧模式至少需要首帧和尾帧 2 张图片';
  }
  return null;
}
