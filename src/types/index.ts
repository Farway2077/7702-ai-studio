// ============ 消息类型 ============
export interface TextContent {
  type: 'text';
  text: string;
}

export interface ImageContent {
  type: 'image_url';
  image_url: {
    url: string;
    detail?: 'low' | 'high' | 'auto';
  };
}

export type MessageContent = TextContent | ImageContent;

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  rawContent?: MessageContent[];
  referenceImage?: string;
  images?: GeneratedImage[];
  timestamp: number;
  isStreaming?: boolean;
  error?: string;
}

export interface GeneratedImage {
  id: string;
  url: string;
  revisedPrompt?: string;
}

// ============ 对话 ============
export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

// ============ 无限画布 ============
export type CanvasNodeType =
  | 'text'
  | 'sticky'
  | 'image'
  | 'link'
  | 'ai'
  | 'ai-image'
  | 'ai-video'
  | 'group';

export type CanvasNodeColor =
  | 'default'
  | 'indigo'
  | 'violet'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose';

export type CanvasGridMode = 'dots' | 'lines' | 'none';
export type CanvasWireStyle = 'bezier' | 'step' | 'straight';
export type CanvasToolMode = 'select' | 'pan';
export type CanvasAlignMode =
  | 'left'
  | 'center-x'
  | 'right'
  | 'top'
  | 'center-y'
  | 'bottom'
  | 'distribute-h'
  | 'distribute-v'
  | 'tidy';

export type AiImageGenStatus = 'idle' | 'generating' | 'done' | 'error';

export interface CanvasAIGenParams {
  model: string;
  size: ImageSize;
  quality: ImageQuality;
  style: ImageStyle;
  n: number;
}

export interface CanvasVideoGenParams {
  model: string;
  mode: VideoGenMode;
  width: number;
  height: number;
  num_frames: number;
  frame_rate: number;
  negative_prompt?: string;
}

export interface CanvasEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface CanvasNode {
  id: string;
  type: CanvasNodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  content: string;
  title?: string;
  url?: string;
  color?: CanvasNodeColor;
  zIndex?: number;
  locked?: boolean;
  collapsed?: boolean;
  isStreaming?: boolean;
  error?: string;
  // ai 问答卡片专用字段
  aiPrompt?: string;
  aiModel?: string;
  // ai-image 卡片专用字段
  genParams?: CanvasAIGenParams;
  genStatus?: AiImageGenStatus;
  generatedImages?: GeneratedImage[];
  // ai-video 卡片专用字段
  videoParams?: CanvasVideoGenParams;
  videoTaskId?: string;
  videoStatus?: 'idle' | 'queued' | 'in_progress' | 'completed' | 'failed' | 'canceled';
  videoProgress?: number;
  generatedVideo?: GeneratedVideo;
  relayId?: string;
  // 连接到其他卡片的 node id 列表（兼容旧版 ai-image 参考图连接）
  connections?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CanvasView {
  x: number;
  y: number;
  scale: number;
}

export interface Canvas {
  id: string;
  title: string;
  nodes: CanvasNode[];
  edges?: CanvasEdge[];
  view: CanvasView;
  createdAt: number;
  updatedAt: number;
}

// ============ API 中转站配置 ============
/** 支持的 API 协议（决定请求格式与端点路径） */
export type ApiProviderType = 'openai' | 'gemini' | 'apimart' | 'volcengine';

/** 单模型可覆盖的协议（仅 openai / gemini 可互相切换） */
export const PER_MODEL_PROTOCOL_OPTIONS: ApiProviderType[] = ['openai', 'gemini'];

/** 协议固定、不支持单模型覆盖的平台 ID */
export const FIXED_PROTOCOL_PROVIDER_IDS = new Set(['volcengine']);

export interface RelayFetchStatus {
  status: 'idle' | 'loading' | 'ok' | 'error';
  error?: string;
  usedPresets?: boolean;
  updatedAt?: number;
}

export interface RelayConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  /** 全局协议（openai / gemini / apimart / volcengine） */
  providerType: ApiProviderType;
  /** 文生图端点覆盖（如 /v1/images/generations），留空用默认 */
  imageGenerationEndpoint?: string;
  /** 图生图/编辑端点覆盖（如 /v1/images/edits），留空用默认 */
  imageEditEndpoint?: string;
  /** 异步任务轮询端点覆盖（如 /v1/tasks/{task_id} 或 /v1/images/tasks/{task_id}），留空用默认 */
  imageTaskEndpoint?: string;
  /** 是否启用 */
  enabled?: boolean;
  /** 是否首选 */
  primary?: boolean;
  /** 单模型协议覆盖表：{ 模型名: 'openai' | 'gemini' } */
  modelProtocols?: Partial<Record<string, ApiProviderType>>;
  /** 已禁用的模型 ID 列表（不在列表中的模型默认启用，便于新拉取模型自动可用） */
  disabledModelIds?: string[];
  models: ModelInfo[];
  createdAt: number;
}

// ============ 异步任务协议 ============
/** 异步任务状态 */
export type TaskStatus =
  | 'pending' | 'running' | 'processing'
  | 'succeeded' | 'completed' | 'done' | 'ready'
  | 'failed' | 'error' | 'canceled' | 'timeout' | 'expired';

/** 异步任务响应（生图/视频等轮询用） */
export interface AsyncTaskResponse {
  task_id?: string;
  id?: string;
  status?: string;
  task_status?: string;
  data?: unknown;
  error?: string | { message?: string };
  fail_reason?: string;
  message?: string;
}

/** 图片生成的异步轮询结果 */
export interface ImageTaskResult {
  images: GeneratedImage[];
  raw: unknown;
}

// ============ 模型 ============
export interface ModelInfo {
  id: string;
  name: string;
  supportsVision?: boolean;
  supportsImageGen?: boolean;
  supportsVideoGen?: boolean;
}

// ============ 图片生成参数 ============
export interface ImageGenParams {
  prompt: string;
  model: string;
  n: number;
  size: ImageSize;
  quality?: ImageQuality;
  style?: ImageStyle;
  response_format?: 'url' | 'b64_json';
  referenceImage?: string;
}

export type ImageSize = `${number}x${number}` | 'auto';
export type ImageQuality = 'auto' | 'low' | 'medium' | 'high' | 'standard' | 'hd';
export type ImageStyle = 'vivid' | 'natural';

export interface ImageGenResponse {
  data: { url?: string; b64_json?: string; revised_prompt?: string }[];
}

// ============ 生成设置 ============
export interface GenerationSettings {
  relayId: string;
  chatModel: string;
  imageModel: string;
  videoModel: string;
  resolution: ImageSize;
  aspectRatio: string;
  imageCount: number;
  imageQuality: ImageQuality;
  imageStyle: ImageStyle;
}

// ============ 视频生成参数 ============
export type VideoGenMode = 'text2video' | 'image2video' | 'multiimage' | 'keyframes';

export interface VideoGenParams {
  prompt: string;
  model: string;
  mode: VideoGenMode;
  height?: number;
  width?: number;
  num_frames?: number;
  frame_rate?: number;
  seed?: number;
  negative_prompt?: string;
  image?: string;
  extra_images?: string[];
}

export interface VideoTaskResponse {
  id: string;
  object: string;
  model: string;
  status: string;
  progress: number;
  created_at: number;
  completed_at?: number | null;
  expires_at?: number | null;
  error?: string | null;
  remixed_from_video_id?: string | null;
  seconds?: string;
  size?: string;
  usage?: {
    duration_seconds: number;
  };
}

export interface GeneratedVideo {
  id: string;
  url: string;
  prompt: string;
  status: VideoTaskResponse['status'];
  progress: number;
  size?: string;
  seconds?: string;
}

// ============ API 适配器接口 ============
/** 适配器调用上下文（携带中转站全部配置，供适配器读取协议/端点覆盖等） */
export interface RelayContext {
  baseUrl: string;
  apiKey: string;
  protocol: ApiProviderType;
  imageGenerationEndpoint?: string;
  imageEditEndpoint?: string;
  imageTaskEndpoint?: string;
  modelProtocols?: Partial<Record<string, ApiProviderType>>;
  id?: string;
}

export interface ApiAdapter {
  providerType: ApiProviderType;
  chatStream(
    ctx: RelayContext,
    model: string,
    messages: { role: string; content: MessageContent[] }[],
    signal?: AbortSignal,
  ): AsyncGenerator<string>;
  generateImage(
    ctx: RelayContext,
    params: ImageGenParams,
    signal?: AbortSignal,
  ): Promise<GeneratedImage[]>;
  generateVideo(
    ctx: RelayContext,
    params: VideoGenParams,
    signal?: AbortSignal,
  ): Promise<VideoTaskResponse>;
  getVideoResult(
    ctx: RelayContext,
    taskId: string,
  ): Promise<VideoTaskResponse>;
  getVideoContent(
    ctx: RelayContext,
    taskId: string,
  ): Promise<string>;
  listModels(ctx: RelayContext): Promise<ModelInfo[]>;
}
