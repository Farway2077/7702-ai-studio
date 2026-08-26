import type {
  ApiProviderType,
  ImageQuality,
  ImageSize,
  ImageStyle,
  ModelInfo,
} from '../types';

export type ImageModelFamily =
  | 'gpt-image'
  | 'dall-e-3'
  | 'dall-e-2'
  | 'gemini-image'
  | 'generic';

export type ImageResolutionTier = '0.5K' | '1K' | '2K' | '4K';

export interface ImageResolutionPreset {
  value: ImageSize;
  aspectRatio: string;
  tier: ImageResolutionTier;
  recommended?: boolean;
}

export interface ImageOption<T extends string> {
  value: T;
  label: string;
}

export interface ImageModelCapabilities {
  family: ImageModelFamily;
  label: string;
  presets: ImageResolutionPreset[];
  aspectRatios: string[];
  qualityOptions: ImageOption<ImageQuality>[];
  defaultQuality: ImageQuality;
  supportsStyle: boolean;
  maxCount: number;
}

export interface ImageSelection {
  resolution: ImageSize;
  aspectRatio: string;
  imageCount: number;
  imageQuality: ImageQuality;
  imageStyle: ImageStyle;
}

const QUALITY_STANDARD: ImageOption<ImageQuality>[] = [
  { value: 'standard', label: '标准' },
  { value: 'hd', label: '高清' },
];

const QUALITY_GPT_IMAGE: ImageOption<ImageQuality>[] = [
  { value: 'auto', label: '自动' },
  { value: 'low', label: '快速' },
  { value: 'medium', label: '均衡' },
  { value: 'high', label: '高质量' },
];

const QUALITY_AUTO: ImageOption<ImageQuality>[] = [
  { value: 'auto', label: '模型默认' },
];

const genericPresets: ImageResolutionPreset[] = [
  { value: '512x512', aspectRatio: '1:1', tier: '0.5K' },
  { value: '1024x1024', aspectRatio: '1:1', tier: '1K', recommended: true },
  { value: '2048x2048', aspectRatio: '1:1', tier: '2K' },
  { value: '1536x1024', aspectRatio: '3:2', tier: '1K' },
  { value: '1024x1536', aspectRatio: '2:3', tier: '1K' },
  { value: '1280x960', aspectRatio: '4:3', tier: '1K' },
  { value: '960x1280', aspectRatio: '3:4', tier: '1K' },
  { value: '1280x1024', aspectRatio: '5:4', tier: '1K' },
  { value: '1024x1280', aspectRatio: '4:5', tier: '1K' },
  { value: '1280x720', aspectRatio: '16:9', tier: '1K' },
  { value: '1920x1080', aspectRatio: '16:9', tier: '2K' },
  { value: '2560x1440', aspectRatio: '16:9', tier: '4K' },
  { value: '720x1280', aspectRatio: '9:16', tier: '1K' },
  { value: '1080x1920', aspectRatio: '9:16', tier: '2K' },
  { value: '1440x2560', aspectRatio: '9:16', tier: '4K' },
  { value: '2560x1080', aspectRatio: '21:9', tier: '2K' },
];

const gptImagePresets: ImageResolutionPreset[] = [
  { value: '1024x1024', aspectRatio: '1:1', tier: '1K', recommended: true },
  { value: '1536x1024', aspectRatio: '3:2', tier: '1K' },
  { value: '1024x1536', aspectRatio: '2:3', tier: '1K' },
];

const dalle3Presets: ImageResolutionPreset[] = [
  { value: '1024x1024', aspectRatio: '1:1', tier: '1K', recommended: true },
  { value: '1792x1024', aspectRatio: '7:4', tier: '2K' },
  { value: '1024x1792', aspectRatio: '4:7', tier: '2K' },
];

const dalle2Presets: ImageResolutionPreset[] = [
  { value: '256x256', aspectRatio: '1:1', tier: '0.5K' },
  { value: '512x512', aspectRatio: '1:1', tier: '0.5K' },
  { value: '1024x1024', aspectRatio: '1:1', tier: '1K', recommended: true },
];

const GEMINI_1K_DIMENSIONS: Record<string, `${number}x${number}`> = {
  '1:1': '1024x1024',
  '3:2': '1264x848',
  '2:3': '848x1264',
  '4:3': '1200x896',
  '3:4': '896x1200',
  '5:4': '1152x928',
  '4:5': '928x1152',
  '16:9': '1376x768',
  '9:16': '768x1376',
  '21:9': '1584x672',
};

function scaleDimensions(value: `${number}x${number}`, multiplier: number): ImageSize {
  const [width, height] = value.split('x').map(Number);
  return `${width * multiplier}x${height * multiplier}`;
}

function geminiPresets(modelId: string): ImageResolutionPreset[] {
  const id = modelId.toLowerCase();
  const supportsHigherResolution =
    id.includes('gemini-3') && !id.includes('flash-lite');
  const tiers: { tier: ImageResolutionTier; multiplier: number }[] = [
    { tier: '1K', multiplier: 1 },
  ];

  if (supportsHigherResolution) {
    tiers.push({ tier: '2K', multiplier: 2 });
    if (!id.includes('2k')) tiers.push({ tier: '4K', multiplier: 4 });
  }

  return tiers.flatMap(({ tier, multiplier }) =>
    Object.entries(GEMINI_1K_DIMENSIONS).map(([aspectRatio, dimensions]) => ({
      value: scaleDimensions(dimensions, multiplier),
      aspectRatio,
      tier,
      recommended: tier === '1K' && aspectRatio === '1:1',
    })),
  );
}

export function inferImageModelFamily(modelId: string): ImageModelFamily {
  const id = modelId.trim().toLowerCase();
  if (/dall[·._ -]?e[._ -]?3/.test(id)) return 'dall-e-3';
  if (/dall[·._ -]?e[._ -]?2/.test(id)) return 'dall-e-2';
  if (
    id.includes('gpt-image') ||
    id.includes('chatgpt-image') ||
    id.includes('gpt-4o-image')
  ) return 'gpt-image';
  if (
    (id.includes('gemini') && id.includes('image')) ||
    id.includes('imagen') ||
    id.includes('nano-banana')
  ) {
    return 'gemini-image';
  }
  return 'generic';
}

function uniqueAspectRatios(presets: ImageResolutionPreset[]): string[] {
  return [...new Set(presets.map((preset) => preset.aspectRatio))];
}

export function getImageModelCapabilities(
  modelId: string,
  protocol?: ApiProviderType,
): ImageModelCapabilities {
  const inferredFamily = inferImageModelFamily(modelId);
  const family = inferredFamily === 'generic' && protocol === 'gemini' && modelId.toLowerCase().includes('image')
    ? 'gemini-image'
    : inferredFamily;

  if (family === 'gpt-image') {
    return {
      family,
      label: 'GPT Image',
      presets: gptImagePresets,
      aspectRatios: uniqueAspectRatios(gptImagePresets),
      qualityOptions: QUALITY_GPT_IMAGE,
      defaultQuality: 'auto',
      supportsStyle: false,
      maxCount: 4,
    };
  }

  if (family === 'dall-e-3') {
    return {
      family,
      label: 'DALL·E 3',
      presets: dalle3Presets,
      aspectRatios: uniqueAspectRatios(dalle3Presets),
      qualityOptions: QUALITY_STANDARD,
      defaultQuality: 'standard',
      supportsStyle: true,
      maxCount: 1,
    };
  }

  if (family === 'dall-e-2') {
    return {
      family,
      label: 'DALL·E 2',
      presets: dalle2Presets,
      aspectRatios: ['1:1'],
      qualityOptions: [{ value: 'standard', label: '标准' }],
      defaultQuality: 'standard',
      supportsStyle: false,
      maxCount: 4,
    };
  }

  if (family === 'gemini-image') {
    const presets = geminiPresets(modelId);
    return {
      family,
      label: 'Gemini Image',
      presets,
      aspectRatios: uniqueAspectRatios(presets),
      qualityOptions: QUALITY_AUTO,
      defaultQuality: 'auto',
      supportsStyle: false,
      maxCount: 1,
    };
  }

  return {
    family,
    label: '兼容模式',
    presets: genericPresets,
    aspectRatios: uniqueAspectRatios(genericPresets),
    qualityOptions: QUALITY_STANDARD,
    defaultQuality: 'standard',
    supportsStyle: true,
    maxCount: 4,
  };
}

function orientation(aspectRatio: string): 'square' | 'landscape' | 'portrait' {
  const [width, height] = aspectRatio.split(':').map(Number);
  if (!width || !height || width === height) return 'square';
  return width > height ? 'landscape' : 'portrait';
}

function chooseFallbackPreset(
  capabilities: ImageModelCapabilities,
  aspectRatio: string,
): ImageResolutionPreset {
  const sameRatio = capabilities.presets.filter(
    (preset) => preset.aspectRatio === aspectRatio,
  );
  if (sameRatio.length > 0) {
    return sameRatio.find((preset) => preset.recommended) ?? sameRatio[0];
  }

  const sameOrientation = capabilities.presets.filter(
    (preset) => orientation(preset.aspectRatio) === orientation(aspectRatio),
  );
  return (
    sameOrientation.find((preset) => preset.recommended) ??
    sameOrientation[0] ??
    capabilities.presets.find((preset) => preset.recommended) ??
    capabilities.presets[0]
  );
}

export function normalizeImageSelection(
  selection: ImageSelection,
  modelId: string,
  protocol?: ApiProviderType,
): ImageSelection {
  const capabilities = getImageModelCapabilities(modelId, protocol);
  const selectedPreset = capabilities.presets.find(
    (preset) => preset.value === selection.resolution,
  ) ?? chooseFallbackPreset(capabilities, selection.aspectRatio);
  const qualityIsValid = capabilities.qualityOptions.some(
    (option) => option.value === selection.imageQuality,
  );

  return {
    resolution: selectedPreset.value,
    aspectRatio: selectedPreset.aspectRatio,
    imageCount: Math.min(
      capabilities.maxCount,
      Math.max(1, Math.round(selection.imageCount) || 1),
    ),
    imageQuality: qualityIsValid
      ? selection.imageQuality
      : capabilities.defaultQuality,
    imageStyle:
      selection.imageStyle === 'natural' ? 'natural' : 'vivid',
  };
}

export function getImageModels(
  models: ModelInfo[],
  protocol?: ApiProviderType,
): ModelInfo[] {
  const capable = models.filter(
    (model) =>
      model.supportsImageGen === true ||
      getImageModelCapabilities(model.id, protocol).family !== 'generic',
  );
  if (capable.length > 0) return capable;
  return models.filter((model) => model.supportsVideoGen !== true);
}

export function getChatModels(models: ModelInfo[]): ModelInfo[] {
  const capable = models.filter(
    (model) =>
      model.supportsImageGen !== true &&
      model.supportsVideoGen !== true &&
      inferImageModelFamily(model.id) === 'generic',
  );
  return capable.length > 0 ? capable : models;
}

export function getGeminiImageConfig(size: ImageSize): {
  aspectRatio: string;
  imageSize: ImageResolutionTier;
} {
  for (const [aspectRatio, dimensions] of Object.entries(GEMINI_1K_DIMENSIONS)) {
    if (size === dimensions) return { aspectRatio, imageSize: '1K' };
    if (size === scaleDimensions(dimensions, 2)) {
      return { aspectRatio, imageSize: '2K' };
    }
    if (size === scaleDimensions(dimensions, 4)) {
      return { aspectRatio, imageSize: '4K' };
    }
  }
  return { aspectRatio: '1:1', imageSize: '1K' };
}

export function formatImagePreset(preset: ImageResolutionPreset): string {
  return `${preset.value.replace('x', ' × ')} · ${preset.tier}`;
}
