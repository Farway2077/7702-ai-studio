import { getAdapterForModel, toRelayContext } from '../api/adapters';
import { useCanvasStore } from '../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../store/settingsStore';
import { useAppPreferencesStore } from '../store/appPreferencesStore';
import type { Canvas, MessageContent } from '../types';
import { resolveCanvasEdges } from '../utils/canvasGeometry';
import type { AgentToolCall } from './canvasTools';

export interface AgentHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Build a compact, token-efficient summary of the live canvas for the Agent system prompt. */
export function serializeCanvasSnapshot(canvas: Canvas, selectedNodeIds: string[] = []): string {
  const edges = resolveCanvasEdges(canvas.nodes, canvas.edges);
  const selectedSet = new Set(selectedNodeIds);

  const nodesSummary = canvas.nodes.slice(0, 60).map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title || '',
    color: n.color || 'default',
    x: Math.round(n.x),
    y: Math.round(n.y),
    selected: selectedSet.has(n.id) || undefined,
    content: (n.aiPrompt || n.content || n.url || '').slice(0, 140),
  }));

  const edgesSummary = edges.slice(0, 80).map((e) => ({
    from: e.from,
    to: e.to,
    ...(e.label ? { label: e.label } : {}),
  }));

  return JSON.stringify(
    {
      canvasTitle: canvas.title,
      nodeCount: canvas.nodes.length,
      selectedNodeIds,
      nodes: nodesSummary,
      edges: edgesSummary,
    },
    null,
    2,
  );
}

export function buildCanvasAgentSystemPrompt(canvas: Canvas, selectedNodeIds: string[] = []): string {
  const snapshot = serializeCanvasSnapshot(canvas, selectedNodeIds);
  const prefs = useAppPreferencesStore.getState().prefs;
  const densityGuide =
    prefs.agentWorkflowDensity === 'compact'
      ? '3~5 个精简高价值节点'
      : prefs.agentWorkflowDensity === 'detailed'
        ? '6~10 个结构详尽的节点'
        : '4~8 个均衡高价值节点';
  const customSection = prefs.agentCustomInstructions.trim()
    ? `\n\n### 用户自定义全局偏好\n${prefs.agentCustomInstructions.trim()}`
    : '';

  return `你是「7702 Canvas Agent」，一款桌面端无限画布 AI 创作工作台的原生 Agent。你可以直接操控用户的无限画布，根据自然语言指令搭建完整的多模态工作流、增删改查节点、连线、分组、排版并触发 AI 节点运行。

### 画布支持的节点类型
- \`text\`: Markdown 笔记卡片（放方案、大纲、脚本、调研总结）
- \`sticky\`: 彩色灵感便签（放碎片创意、要点、待办）
- \`link\`: 网页书签链接
- \`ai\`: AI 对话/推理节点（通过 \`aiPrompt\` 指定指令，会自动读取所有上游连线的文本/便签/图片作为多模态上下文）
- \`ai-image\`: AI 生图节点（\`content\` 放高质量画面提示词，自动融合上游提示词与参考图连线）
- \`ai-video\`: AI 视频节点（\`content\` 放运镜与动态描述，可设置 \`videoMode\`: text2video / image2video / keyframes，自动读取上游生图/图片作为首尾帧）
- \`group\`: 分组容器 Frame

支持的颜色 \`color\`: \`default\` | \`indigo\` | \`violet\` | \`sky\` | \`emerald\` | \`amber\` | \`rose\`。

### 工具调用协议（非常重要）
当需要操控画布时，请在回复末尾附上一个 \`<<<CANVAS_TOOLS ... >>>\` JSON 数组块。前端会立刻自动执行里面的工具并给出丝滑动画反馈！

可用工具：
1. \`batch_create_workflow\`（搭建多节点工作流时**强烈优先**使用，系统会自动计算无重叠的从左到右拓扑排版并包裹分组）：
   \`\`\`json
   {
     "tool": "batch_create_workflow",
     "canvasTitle": "可选，重命名画布",
     "groupTitle": "工作流分组标题",
     "groupColor": "indigo",
     "nodes": [
       { "tempId": "n1", "type": "sticky", "title": "1. 创意原点", "content": "...", "color": "amber" },
       { "tempId": "n2", "type": "ai", "title": "2. 脚本与提示词扩展", "aiPrompt": "基于上游内容生成...", "color": "violet" },
       { "tempId": "n3", "type": "ai-image", "title": "3. 视觉概念图", "content": "详细英文/中文生图提示词...", "color": "sky" },
       { "tempId": "n4", "type": "ai-video", "title": "4. 动态分镜视频", "content": "运镜与动态描述...", "videoMode": "image2video", "color": "rose" }
     ],
     "edges": [
       { "from": "n1", "to": "n2", "label": "上下文" },
       { "from": "n2", "to": "n3", "label": "提示词" },
       { "from": "n3", "to": "n4", "label": "首帧" }
     ],
     "autoRunTempIds": []
   }
   \`\`\`
2. \`create_node\`: \`{ "tool": "create_node", "tempId": "x1", "type": "text|sticky|ai|ai-image|ai-video|link", "title": "...", "content": "...", "aiPrompt": "...", "color": "..." }\`
3. \`update_node\`: \`{ "tool": "update_node", "nodeId": "已有节点id", "title": "...", "content": "...", "aiPrompt": "...", "color": "..." }\`
4. \`delete_nodes\`: \`{ "tool": "delete_nodes", "nodeIds": ["id1"] }\`
5. \`connect_nodes\`: \`{ "tool": "connect_nodes", "from": "源id或tempId", "to": "目标id或tempId", "label": "关系标签" }\`
6. \`disconnect_edge\`: \`{ "tool": "disconnect_edge", "from": "id1", "to": "id2" }\`
7. \`group_nodes\`: \`{ "tool": "group_nodes", "nodeIds": ["id1", "id2"], "title": "分组名", "color": "indigo" }\`
8. \`layout_canvas\`: \`{ "tool": "layout_canvas", "mode": "dag|grid|left|top" }\`
9. \`focus_nodes\`: \`{ "tool": "focus_nodes", "nodeIds": ["id1"] }\`（不传 nodeIds 则全览）
10. \`run_node\`: \`{ "tool": "run_node", "nodeId": "已有节点id或tempId" }\`（仅当用户明确说“立即运行/帮我生成/马上出图”时使用）
11. \`clear_canvas\`: \`{ "tool": "clear_canvas" }\`（仅当用户明确要求清空重写时使用）

### 回复原则
- 先用 1~2 句简洁自然的中文说明你为画布搭建了什么结构或做了什么调整，不要输出冗长废话。
- 单个工作流建议控制在 ${densityGuide}，每个节点的 \`content\` / \`aiPrompt\` 凝练实用（约 40~120 字），确保结构清晰且响应迅捷。
- 严格保证 \`<<<CANVAS_TOOLS ... >>>\` 内是合法纯 JSON 数组，不要多余括号、不要带注释或尾逗号，也不要在 \`<<<CANVAS_TOOLS\` 内部套 \`\`\`json 代码块。${customSection}

### 当前画布实时状态
\`\`\`json
${snapshot}
\`\`\``;
}

/**
 * Local zero-config workflow planner fallback when no API key/relay is configured yet,
 * so users can immediately experience natural-language Agent workflow construction.
 */
export function buildLocalFallbackAgentPlan(
  instruction: string,
  canvas: Canvas,
  selectedNodeIds: string[],
): { text: string; toolCalls: AgentToolCall[] } {
  const q = instruction.trim();
  const lower = q.toLowerCase();

  // 1. Tidy / layout commands
  if (/排版|整理|对齐|美观|布局/.test(q) && !/新建|搭建|创建|生成|工作流/.test(q)) {
    return {
      text: '已为当前画布执行自动拓扑排版并自适应聚焦视图。（当前为本地编排模式，配置 API 中转站后可解锁大模型深度理解与自定义编排）',
      toolCalls: [
        { tool: 'layout_canvas', mode: /网格/.test(q) ? 'grid' : 'dag' },
        { tool: 'focus_nodes' },
      ],
    };
  }

  // 2. Clear canvas
  if (/清空画布|重置画布|全部删除/.test(q)) {
    return {
      text: '已为你清空当前画布，随时输入新指令搭建工作流。',
      toolCalls: [{ tool: 'clear_canvas' }],
    };
  }

  // 3. Group selected nodes
  if (/分组|打包/.test(q) && selectedNodeIds.length > 0 && !/工作流/.test(q)) {
    return {
      text: `已将你选中的 ${selectedNodeIds.length} 张卡片打包为一个分组容器。`,
      toolCalls: [{ tool: 'group_nodes', nodeIds: selectedNodeIds, title: '核心工作区', color: 'indigo' }],
    };
  }

  // Extract a crisp subject label from user instruction
  const topic = q
    .replace(/^(请|帮我|给我|我要|想|搭建|创建|新建|生成|做一个|一套|一个|关于|的|无限画布|工作流|流程)+/g, '')
    .replace(/(工作流|流程|画布|方案)$/g, '')
    .trim() || '创意视觉项目';
  const shortTopic = topic.slice(0, 18);

  // 4. Video / Storyboard / Short film workflow
  if (/视频|分镜|短片|动画|电影|宣传片|广告|mv|video|storyboard/.test(lower)) {
    return {
      text: `已围绕「${shortTopic}」为你搭建 **4 阶段 AI 短片分镜与图生视频工作流**（创意策划 → 分镜脚本 → 关键帧生图 → 动态视频渲染），所有节点已完成上下文连线。（本地编排模式，配置 API 后可由大模型自由定制并运行生成）`,
      toolCalls: [
        {
          tool: 'batch_create_workflow',
          canvasTitle: canvas.nodes.length === 0 ? `${shortTopic} · 视频分镜流` : undefined,
          groupTitle: `${shortTopic} · 分镜与视频管线`,
          groupColor: 'indigo',
          nodes: [
            {
              tempId: 'brief',
              type: 'sticky',
              title: '1. 短片核心设定',
              color: 'amber',
              content: `主题：${q}\n节奏：开场建立氛围 → 中段视觉高潮 → 尾帧记忆点\n画面风格：电影感体积光、高质感细节、流畅运镜`,
            },
            {
              tempId: 'script_ai',
              type: 'ai',
              title: '2. AI 分镜脚本与提示词',
              color: 'violet',
              aiPrompt: `请围绕「${q}」拆解 3 个核心电影分镜，分别输出：画面景别、主体动作、光影色调，以及可直接用于文生图的英文 Prompt。`,
            },
            {
              tempId: 'shot_1',
              type: 'ai-image',
              title: '3A. 开场定场镜头 (Key Visual)',
              color: 'sky',
              content: `Cinematic wide establishing shot for ${shortTopic}, dramatic atmospheric lighting, rich textures, volumetric haze, 35mm anamorphic lens, film grain, 8k`,
            },
            {
              tempId: 'shot_2',
              type: 'ai-image',
              title: '3B. 高潮特写镜头 (Hero Shot)',
              color: 'sky',
              content: `Hero close-up cinematic frame for ${shortTopic}, expressive rim lighting, shallow depth of field, intricate surface details, breathtaking composition, ultra detailed`,
            },
            {
              tempId: 'video_out',
              type: 'ai-video',
              title: '4. 首尾帧图生视频渲染',
              color: 'rose',
              videoMode: 'keyframes',
              content: `电影级缓慢推镜，从开场定场画面平滑过渡到核心高潮特写，光影流动自然，细节稳定清晰`,
            },
          ],
          edges: [
            { from: 'brief', to: 'script_ai', label: '创意设定' },
            { from: 'script_ai', to: 'shot_1', label: '分镜 A' },
            { from: 'script_ai', to: 'shot_2', label: '分镜 B' },
            { from: 'shot_1', to: 'video_out', label: '首帧' },
            { from: 'shot_2', to: 'video_out', label: '尾帧' },
          ],
        },
      ],
    };
  }

  // 5. Visual style matrix / Poster / Image design workflow
  if (/生图|海报|插画|风格|视觉|设计|封面|概念图|头像|ip|角色|poster|image|design/.test(lower)) {
    return {
      text: `已围绕「${shortTopic}」为你搭建 **多风格视觉探索与生图对比工作流**（需求拆解 → AI 提示词精修 → 3 路并行风格生图），配置 API 后点击卡片即可并行出图。`,
      toolCalls: [
        {
          tool: 'batch_create_workflow',
          canvasTitle: canvas.nodes.length === 0 ? `${shortTopic} · 视觉探索` : undefined,
          groupTitle: `${shortTopic} · 多风格视觉探索`,
          groupColor: 'sky',
          nodes: [
            {
              tempId: 'req',
              type: 'text',
              title: '1. 视觉需求与构图要求',
              color: 'indigo',
              content: `### 创作主题\n${q}\n\n- **主体聚焦**：突出核心视觉主体与空间层次\n- **用途场景**：海报 / 概念设计 / 社交封面\n- **色彩倾向**：高辨识度主色调 + 细腻光影过渡`,
            },
            {
              tempId: 'prompt_ai',
              type: 'ai',
              title: '2. AI 视觉提示词工坊',
              color: 'violet',
              aiPrompt: `请根据上游视觉需求，为「${shortTopic}」生成 3 套差异化视觉方向的精修中英文生图提示词（极简写实 / 艺术插画 / 赛博未来光影）。`,
            },
            {
              tempId: 'img_a',
              type: 'ai-image',
              title: '3A. 高级质感摄影风',
              color: 'sky',
              content: `Editorial studio photography of ${shortTopic}, soft sculptural lighting, clean architectural backdrop, Hasselblad medium format, crisp micro-details`,
            },
            {
              tempId: 'img_b',
              type: 'ai-image',
              title: '3B. 艺术插画叙事风',
              color: 'emerald',
              content: `Award-winning concept illustration of ${shortTopic}, expressive brushwork, rich atmospheric color harmony, gallery print quality`,
            },
            {
              tempId: 'img_c',
              type: 'ai-image',
              title: '3C. 霓虹未来光影风',
              color: 'violet',
              content: `Futuristic iridescent glass & light render of ${shortTopic}, volumetric aurora glow, octane 3D render, ultra clean composition`,
            },
          ],
          edges: [
            { from: 'req', to: 'prompt_ai', label: '需求' },
            { from: 'prompt_ai', to: 'img_a', label: '方向 A' },
            { from: 'prompt_ai', to: 'img_b', label: '方向 B' },
            { from: 'prompt_ai', to: 'img_c', label: '方向 C' },
          ],
        },
      ],
    };
  }

  // 6. General Strategy / Brainstorm / Research / Writing + Visual workflow
  return {
    text: `已根据你的指令搭建了「${shortTopic}」综合创作工作流：包含目标拆解、多维度灵感便签、AI 深度推演节点与可视化配图节点，你可以继续对话让我微调任意节点。`,
    toolCalls: [
      {
        tool: 'batch_create_workflow',
        canvasTitle: canvas.nodes.length === 0 ? `${shortTopic} · Agent 工作流` : undefined,
        groupTitle: `${shortTopic} · 创作与推演流`,
        groupColor: 'indigo',
        nodes: [
          {
            tempId: 'goal',
            type: 'text',
            title: '1. 核心目标与背景',
            color: 'indigo',
            content: `### 目标指令\n${q}\n\n在右侧可继续补充参考资料、网页链接或拖拽图片接入流程。`,
          },
          {
            tempId: 'angle_1',
            type: 'sticky',
            title: '切入视角 A · 核心价值',
            color: 'amber',
            content: `聚焦「${shortTopic}」最核心的亮点与差异化表达，提炼一句话主主张。`,
          },
          {
            tempId: 'angle_2',
            type: 'sticky',
            title: '切入视角 B · 执行路径',
            color: 'emerald',
            content: `拆解可落地的 3 个关键里程碑，明确每一步的交付成果与视觉呈现。`,
          },
          {
            tempId: 'synth_ai',
            type: 'ai',
            title: '2. AI 综合方案推演',
            color: 'violet',
            aiPrompt: `请整合上游的目标与两个切入视角，围绕「${q}」输出一份结构清晰、可直接执行的完整方案（含核心结构、亮点与下一步行动）。`,
          },
          {
            tempId: 'visual',
            type: 'ai-image',
            title: '3. 方案概念配图',
            color: 'sky',
            content: `Clean editorial conceptual visual representing ${shortTopic}, modern glassmorphism aesthetic, soft indigo and violet lighting, minimal high-craft composition`,
          },
        ],
        edges: [
          { from: 'goal', to: 'angle_1', label: '拆解' },
          { from: 'goal', to: 'angle_2', label: '拆解' },
          { from: 'angle_1', to: 'synth_ai', label: '上下文' },
          { from: 'angle_2', to: 'synth_ai', label: '上下文' },
          { from: 'synth_ai', to: 'visual', label: '视觉化' },
        ],
      },
    ],
  };
}

/** Stream a response from the configured LLM for the Native Canvas Agent. */
export async function streamCanvasAgentResponse(params: {
  canvasId: string;
  instruction: string;
  history: AgentHistoryTurn[];
  selectedNodeIds: string[];
  modelOverride?: string;
  signal?: AbortSignal;
  onChunk: (fullTextSoFar: string) => void;
}): Promise<{ usedLocalFallback: boolean; rawText: string; localToolCalls?: AgentToolCall[] }> {
  const canvas = useCanvasStore.getState().canvases.find((c) => c.id === params.canvasId);
  if (!canvas) throw new Error('画布不存在');

  const settings = useSettingsStore.getState();
  const relay = settings.getActiveRelay();
  const enabledModels = getEnabledModels(relay);
  const model =
    params.modelOverride ||
    settings.genSettings.chatModel ||
    enabledModels.find((m) => !m.supportsImageGen && !m.supportsVideoGen)?.id ||
    enabledModels[0]?.id ||
    '';

  const prefs = useAppPreferencesStore.getState().prefs;

  // If user has no API relay configured yet, fall back to built-in local planner when enabled
  if (!relay || !model) {
    if (!prefs.agentLocalFallback) {
      throw new Error('请先在「设置 → API 与模型」中配置 API 中转站与对话模型');
    }
    const plan = buildLocalFallbackAgentPlan(params.instruction, canvas, params.selectedNodeIds);
    params.onChunk(plan.text);
    return {
      usedLocalFallback: true,
      rawText: plan.text,
      localToolCalls: plan.toolCalls,
    };
  }

  const systemPrompt = buildCanvasAgentSystemPrompt(canvas, params.selectedNodeIds);
  const historySlice = params.history.slice(-prefs.agentHistoryTurns);
  const messages: { role: string; content: MessageContent[] }[] = [
    { role: 'system', content: [{ type: 'text', text: systemPrompt }] },
    ...historySlice.map((turn) => ({
      role: turn.role,
      content: [{ type: 'text' as const, text: turn.content }],
    })),
    { role: 'user', content: [{ type: 'text', text: params.instruction }] },
  ];

  const ctx = toRelayContext(relay);
  const adapter = getAdapterForModel(ctx, model);

  let fullText = '';
  for await (const chunk of adapter.chatStream(ctx, model, messages, params.signal)) {
    fullText += chunk;
    params.onChunk(fullText);
  }

  return { usedLocalFallback: false, rawText: fullText };
}
