import type { CanvasEdge, CanvasNode } from '../types';
import { genId } from '../utils/id';

export interface CanvasTemplateMeta {
  id: string;
  name: string;
  description: string;
  badge: string;
}

export const CANVAS_TEMPLATES: CanvasTemplateMeta[] = [
  {
    id: 'starter-studio',
    name: '交互式画布入门指南',
    description: '包含快捷键速查、分组示例与预连线的 AI 创作流水线，开箱即用',
    badge: '推荐上手',
  },
  {
    id: 'ai-visual-pipeline',
    name: 'AI 视觉创作流水线',
    description: '创意大纲 → AI 扩写提示词 → AI 生图 → AI 图生视频，全链路节点串联',
    badge: '多模态工作流',
  },
  {
    id: 'brainstorm-board',
    name: '灵感头脑风暴板',
    description: '多色便签分组梳理想法，连线至 AI 综合提炼可执行方案',
    badge: '思维整理',
  },
  {
    id: 'style-matrix',
    name: '多风格视觉对比矩阵',
    description: '同一主体提示词并行分发至多张 AI 生图卡片，快速探索不同美术风格',
    badge: '概念设计',
  },
];

export function instantiateCanvasTemplate(templateId: string): {
  title: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} {
  const now = Date.now();

  if (templateId === 'ai-visual-pipeline') {
    const groupId = genId('node');
    const briefId = genId('node');
    const promptAiId = genId('node');
    const imgGenId = genId('node');
    const videoGenId = genId('node');

    return {
      title: 'AI 视觉创作流水线',
      nodes: [
        {
          id: groupId,
          type: 'group',
          title: '端到端多模态生成管线',
          x: -50,
          y: -40,
          width: 1480,
          height: 440,
          content: '',
          color: 'indigo',
          zIndex: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: briefId,
          type: 'sticky',
          title: '1. 创意原点',
          x: 0,
          y: 40,
          width: 260,
          height: 190,
          color: 'amber',
          content: '主题：雨夜赛博朋克古镇\n氛围：青蓝色霓虹倒映在石板路上，灯笼暖光与雨雾交织\n镜头：电影级广角慢推',
          zIndex: 2,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: promptAiId,
          type: 'ai',
          title: '2. AI 提示词精修',
          x: 330,
          y: 30,
          width: 320,
          height: 240,
          color: 'violet',
          aiPrompt: '请根据上游创意原点，提炼一段适合文生图模型的高质感英文 Prompt（含光影、镜头、材质细节），并简短说明构图。',
          content: '点击下方「运行」后，将自动读取左侧便签作为上下文并生成精修提示词。',
          zIndex: 3,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: imgGenId,
          type: 'ai-image',
          title: '3. AI 概念图生成',
          x: 720,
          y: 25,
          width: 310,
          height: 280,
          color: 'sky',
          content: 'Cinematic cyberpunk ancient water town at rainy night, neon teal reflections on wet cobblestones, warm paper lanterns, volumetric mist, 35mm anamorphic lens, ultra detailed',
          genStatus: 'idle',
          connections: [promptAiId],
          zIndex: 4,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: videoGenId,
          type: 'ai-video',
          title: '4. AI 动效分镜视频',
          x: 1090,
          y: 25,
          width: 310,
          height: 290,
          color: 'rose',
          content: '镜头缓慢向前推进，雨滴在霓虹灯光中闪烁，水面倒影微微荡漾，电影级光影质感',
          videoStatus: 'idle',
          videoProgress: 0,
          connections: [imgGenId],
          zIndex: 5,
          createdAt: now,
          updatedAt: now,
        },
      ],
      edges: [
        { id: genId('edge'), from: briefId, to: promptAiId, label: '创意上下文' },
        { id: genId('edge'), from: promptAiId, to: imgGenId, label: '提示词输入' },
        { id: genId('edge'), from: imgGenId, to: videoGenId, label: '首帧参考' },
      ],
    };
  }

  if (templateId === 'brainstorm-board') {
    const g1 = genId('node');
    const s1 = genId('node');
    const s2 = genId('node');
    const s3 = genId('node');
    const aiSynth = genId('node');

    return {
      title: '灵感头脑风暴板',
      nodes: [
        {
          id: g1,
          type: 'group',
          title: '灵感碎片收集区',
          x: -30,
          y: -30,
          width: 620,
          height: 440,
          content: '',
          color: 'emerald',
          zIndex: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: s1,
          type: 'sticky',
          title: '用户痛点',
          x: 10,
          y: 40,
          width: 250,
          height: 155,
          color: 'rose',
          content: '传统线型聊天很难同时对比多个创意分支，也无法把图片、笔记和提示词放在一起看。',
          zIndex: 2,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: s2,
          type: 'sticky',
          title: '核心亮点',
          x: 300,
          y: 40,
          width: 250,
          height: 155,
          color: 'amber',
          content: '无限画布 + 节点连线：拖拽任何便签或图片连入 AI，上下文一目了然。',
          zIndex: 3,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: s3,
          type: 'sticky',
          title: '下一步验证',
          x: 10,
          y: 230,
          width: 540,
          height: 140,
          color: 'sky',
          content: '- 建立常用创作模板\n- 用快捷键 Ctrl+K 在几十张卡片间瞬移\n- 导出高清 PNG 与团队分享结构化思路',
          zIndex: 4,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: aiSynth,
          type: 'ai',
          title: 'AI 综合方案提炼',
          x: 680,
          y: 60,
          width: 360,
          height: 290,
          color: 'indigo',
          aiPrompt: '请汇总左侧三张便签的核心观点，整理成一份结构化的产品落地行动清单（含优先级 P0/P1/P2）。',
          content: '所有连接进来的便签会自动合并作为上下文，点击「运行」即可让 AI 提炼结论。',
          zIndex: 5,
          createdAt: now,
          updatedAt: now,
        },
      ],
      edges: [
        { id: genId('edge'), from: s1, to: aiSynth },
        { id: genId('edge'), from: s2, to: aiSynth },
        { id: genId('edge'), from: s3, to: aiSynth },
      ],
    };
  }

  if (templateId === 'style-matrix') {
    const subjectId = genId('node');
    const style1 = genId('node');
    const style2 = genId('node');
    const style3 = genId('node');

    return {
      title: '多风格视觉对比矩阵',
      nodes: [
        {
          id: subjectId,
          type: 'text',
          title: '核心主体设定',
          x: 0,
          y: 190,
          width: 280,
          height: 180,
          color: 'indigo',
          content: '一座悬浮在云海之上的玻璃温室图书馆，内部生长着发光银杏树，柔和晨光穿透穹顶。',
          zIndex: 2,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: style1,
          type: 'ai-image',
          title: '风格 A · 新海诚动画光影',
          x: 390,
          y: -40,
          width: 310,
          height: 250,
          color: 'sky',
          content: 'Makoto Shinkai anime aesthetic, crisp clouds, dazzling lens flare, vivid azure sky, delicate hand-painted details',
          genStatus: 'idle',
          connections: [subjectId],
          zIndex: 3,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: style2,
          type: 'ai-image',
          title: '风格 B · 建筑摄影写实',
          x: 390,
          y: 250,
          width: 310,
          height: 250,
          color: 'emerald',
          content: 'Architectural digest photography, ultra realistic glass refraction, golden hour volumetric light, shot on Hasselblad medium format',
          genStatus: 'idle',
          connections: [subjectId],
          zIndex: 4,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: style3,
          type: 'ai-image',
          title: '风格 C · 奇幻水彩插画',
          x: 760,
          y: 105,
          width: 310,
          height: 250,
          color: 'violet',
          content: 'Whimsical storybook watercolor & ink illustration, textured cold-press paper, dreamy pastel palette, Studio Ghibli inspired',
          genStatus: 'idle',
          connections: [subjectId],
          zIndex: 5,
          createdAt: now,
          updatedAt: now,
        },
      ],
      edges: [
        { id: genId('edge'), from: subjectId, to: style1, label: '主体' },
        { id: genId('edge'), from: subjectId, to: style2, label: '主体' },
        { id: genId('edge'), from: subjectId, to: style3, label: '主体' },
      ],
    };
  }

  // Default: starter-studio
  const groupId = genId('node');
  const welcomeId = genId('node');
  const shortcutsId = genId('node');
  const aiNodeId = genId('node');
  const imgNodeId = genId('node');

  return {
    title: '我的无限画布',
    nodes: [
      {
        id: groupId,
        type: 'group',
        title: '快速入门 · 拖拽此分组标题可整体移动',
        x: -28,
        y: -32,
        width: 1028,
        height: 492,
        content: '',
        color: 'indigo',
        zIndex: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: welcomeId,
        type: 'text',
        title: '欢迎来到 7702 桌面无限画布',
        x: 0,
        y: 32,
        width: 280,
        height: 190,
        color: 'indigo',
        content: '这里是你的空间化 AI 创作工作台：\n- **双击空白处** 或用底部 Dock 快速建卡\n- 拖拽卡片右侧圆点连线至 AI 节点即可传递上下文与参考图\n- 桌面端无损落盘至本地磁盘，告别 5MB 限制',
        zIndex: 2,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: shortcutsId,
        type: 'sticky',
        title: '高频快捷键',
        x: 0,
        y: 284,
        width: 280,
        height: 148,
        color: 'amber',
        content: '左键拖拽空白：直接拖动画布\n滚轮：指针居中弹簧缩放\nShift+左键拖框 / 点击：多选对齐\nCtrl+K / Ctrl+,：搜索 / 总设置\nCtrl+Z / Ctrl+Shift+Z：撤销 / 重做',
        zIndex: 3,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: aiNodeId,
        type: 'ai',
        title: 'AI 思考与派生节点',
        x: 356,
        y: 32,
        width: 295,
        height: 255,
        color: 'violet',
        aiPrompt: '请结合左侧卡片，为我构思 3 个适合用无限画布创作的视觉项目灵感。',
        content: '配置好右上角 API 中转站后，点击下方「运行」即可体验流式 AI 回答，并支持一键「派生分支」或「转为生图」！',
        zIndex: 4,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: imgNodeId,
        type: 'ai-image',
        title: 'AI 生图节点（支持多参考图）',
        x: 716,
        y: 32,
        width: 260,
        height: 280,
        color: 'sky',
        content: 'A serene floating glass studio in the clouds, soft indigo and violet aurora light, minimalist architectural render',
        genStatus: 'idle',
        connections: [aiNodeId],
        zIndex: 5,
        createdAt: now,
        updatedAt: now,
      },
    ],
    edges: [
      { id: genId('edge'), from: welcomeId, to: aiNodeId, label: '上下文' },
      { id: genId('edge'), from: aiNodeId, to: imgNodeId, label: '灵感传递' },
    ],
  };
}
