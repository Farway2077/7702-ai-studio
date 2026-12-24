import { beforeEach, describe, expect, it } from 'vitest';
import { useCanvasStore } from '../store/canvasStore';
import { executeAgentToolCalls, parseAgentOutput } from './canvasTools';
import { buildLocalFallbackAgentPlan } from './canvasAgent';
import { computeDAGLayout } from './workflowLayout';

describe('Native Canvas Agent protocol & execution', () => {
  beforeEach(() => {
    useCanvasStore.setState({ canvases: [], activeCanvasId: null, history: {} });
  });

  it('extracts tool calls from CANVAS_TOOLS blocks and strips protocol from prose', () => {
    const raw = `我已经为你规划了三阶段工作流。\n<<<CANVAS_TOOLS\n[{"tool":"create_node","tempId":"a","type":"sticky","title":"创意","content":"霓虹雨夜"},{"tool":"create_node","tempId":"b","type":"ai-image","title":"概念图","content":"neon rain"},{"tool":"connect_nodes","from":"a","to":"b","label":"提示词"}]\n>>>`;
    const parsed = parseAgentOutput(raw);

    expect(parsed.cleanText).toBe('我已经为你规划了三阶段工作流。');
    expect(parsed.toolCalls).toHaveLength(3);
    expect(parsed.toolCalls[0].tool).toBe('create_node');
    expect(parsed.toolCalls[2].tool).toBe('connect_nodes');
  });

  it('recovers from stray extra closing brackets like DeepSeek []}]]>>> and trailing commas', () => {
    const deepseekBroken = `已为你规划短片工作流。
<<<CANVAS_TOOLS
[{"tool":"batch_create_workflow","groupTitle":"短片管线","nodes":[{"tempId":"n1","type":"sticky","title":"1. 创意","content":"第一行
第二行",},{"tempId":"n2","type":"ai-image","title":"2. 画面","content":"space station"}],"edges":[{"from":"n1","to":"n2","label":"提示词",}],"autoRunTempIds":[]}]]>>>`;

    const parsed = parseAgentOutput(deepseekBroken);
    expect(parsed.cleanText).toBe('已为你规划短片工作流。');
    expect(parsed.hadMalformedProtocol).toBe(false);
    expect(parsed.toolCalls).toHaveLength(1);
    expect(parsed.toolCalls[0].tool).toBe('batch_create_workflow');
  });

  it('salvages nodes when output is truncated mid-stream without closing >>>', () => {
    const truncated = `正在搭建工作流：
<<<CANVAS_TOOLS
[{"tool":"batch_create_workflow","groupTitle":"截断恢复测试","nodes":[{"tempId":"n1","type":"text","title":"A","content":"ok"},{"tempId":"n2","type":"ai","title":"B","aiPrompt":"do x"},{"tempId":"n3","type":"ai-image","title":"C","content":"cut off mid str`;

    const parsed = parseAgentOutput(truncated);
    expect(parsed.cleanText).toBe('正在搭建工作流：');
    expect(parsed.toolCalls).toHaveLength(1);
    if (parsed.toolCalls[0].tool === 'batch_create_workflow') {
      expect(parsed.toolCalls[0].nodes.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('executes batch_create_workflow with DAG auto-layout, group frame, edges, and undo support', async () => {
    const cvId = useCanvasStore.getState().newCanvas('空白画布');
    const records = await executeAgentToolCalls(
      cvId,
      [
        {
          tool: 'batch_create_workflow',
          canvasTitle: '短片分镜画布',
          groupTitle: '短片生成管线',
          groupColor: 'indigo',
          nodes: [
            { tempId: 's1', type: 'sticky', title: '设定', content: '赛博古镇' },
            { tempId: 's2', type: 'ai', title: '脚本', aiPrompt: '扩写分镜' },
            { tempId: 's3', type: 'ai-image', title: '首帧图', content: 'cyberpunk town' },
            { tempId: 's4', type: 'ai-video', title: '视频', content: 'slow dolly in', videoMode: 'image2video' },
          ],
          edges: [
            { from: 's1', to: 's2', label: '上下文' },
            { from: 's2', to: 's3', label: '提示词' },
            { from: 's3', to: 's4', label: '首帧' },
          ],
        },
      ],
      { staggerMs: 0 },
    );

    expect(records).toHaveLength(1);
    expect(records[0].status).toBe('done');

    const canvas = useCanvasStore.getState().canvases.find((c) => c.id === cvId)!;
    expect(canvas.title).toBe('短片分镜画布');
    // 1 group + 4 nodes
    expect(canvas.nodes).toHaveLength(5);
    expect(canvas.edges).toHaveLength(3);

    // Nodes flow strictly left-to-right in DAG order
    const n1 = canvas.nodes.find((n) => n.title === '设定')!;
    const n2 = canvas.nodes.find((n) => n.title === '脚本')!;
    const n3 = canvas.nodes.find((n) => n.title === '首帧图')!;
    const n4 = canvas.nodes.find((n) => n.title === '视频')!;
    expect(n1.x).toBeLessThan(n2.x);
    expect(n2.x).toBeLessThan(n3.x);
    expect(n3.x).toBeLessThan(n4.x);

    expect(useCanvasStore.getState().canUndo(cvId)).toBe(true);
  });

  it('builds tailored local fallback plans for video and visual prompts', () => {
    const cvId = useCanvasStore.getState().newCanvas('测试');
    const canvas = useCanvasStore.getState().canvases.find((c) => c.id === cvId)!;

    const videoPlan = buildLocalFallbackAgentPlan('帮我搭建赛博朋克短片分镜视频工作流', canvas, []);
    expect(videoPlan.toolCalls[0].tool).toBe('batch_create_workflow');

    const layoutPlan = buildLocalFallbackAgentPlan('请帮我自动排版整理画布', canvas, []);
    expect(layoutPlan.toolCalls[0].tool).toBe('layout_canvas');
  });

  it('handles cyclic graphs safely in computeDAGLayout', () => {
    const res = computeDAGLayout(
      [
        { id: 'a', type: 'text', width: 240, height: 140 },
        { id: 'b', type: 'text', width: 240, height: 140 },
      ],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ],
    );
    expect(Object.keys(res.positions)).toHaveLength(2);
    expect(res.bounds).not.toBeNull();
  });
});
