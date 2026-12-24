import { beforeEach, describe, expect, it } from 'vitest';
import { useCanvasStore } from './canvasStore';

describe('canvasStore pro workspace operations', () => {
  beforeEach(() => {
    useCanvasStore.setState({ canvases: [], activeCanvasId: null, history: {} });
  });

  it('supports undo and redo across node creation, movement, and deletion', () => {
    const store = useCanvasStore.getState();
    const cvId = store.newCanvas('测试画布');

    store.addNode(cvId, {
      id: 'n1',
      type: 'text',
      x: 10,
      y: 20,
      width: 240,
      height: 120,
      content: 'hello',
      createdAt: 1,
      updatedAt: 1,
    });
    expect(useCanvasStore.getState().canvases[0].nodes).toHaveLength(1);
    expect(useCanvasStore.getState().canUndo(cvId)).toBe(true);

    store.moveNodes(cvId, { n1: { x: 200, y: 300 } }, { immediate: true, recordHistory: true });
    expect(useCanvasStore.getState().canvases[0].nodes[0].x).toBe(200);

    expect(useCanvasStore.getState().undo(cvId)).toBe(true);
    expect(useCanvasStore.getState().canvases[0].nodes[0].x).toBe(10);

    expect(useCanvasStore.getState().redo(cvId)).toBe(true);
    expect(useCanvasStore.getState().canvases[0].nodes[0].x).toBe(200);
  });

  it('wraps selected cards in a bounding group frame and duplicates connected subgraphs', () => {
    const store = useCanvasStore.getState();
    const cvId = store.newCanvas('工作流');

    store.addNode(cvId, {
      id: 'a',
      type: 'sticky',
      x: 100,
      y: 100,
      width: 220,
      height: 140,
      content: 'Idea',
      createdAt: 1,
      updatedAt: 1,
    });
    store.addNode(cvId, {
      id: 'b',
      type: 'ai',
      x: 420,
      y: 100,
      width: 300,
      height: 200,
      content: '',
      createdAt: 1,
      updatedAt: 1,
    });
    store.addEdge(cvId, 'a', 'b', '上下文');

    const groupId = store.wrapNodesInGroup(cvId, ['a', 'b'], '创意组');
    expect(groupId).toBeTruthy();
    const canvas = useCanvasStore.getState().canvases[0];
    const group = canvas.nodes.find((n) => n.id === groupId);
    expect(group?.type).toBe('group');
    expect(group && group.x < 100).toBe(true);
    expect(group && group.width > 620).toBe(true);

    const copies = store.duplicateNodes(cvId, ['a', 'b']);
    expect(copies).toHaveLength(2);
    const updatedCanvas = useCanvasStore.getState().canvases[0];
    expect(updatedCanvas.edges?.length).toBeGreaterThanOrEqual(2);
  });

  it('instantiates workflow templates with unique ids and edges', () => {
    const store = useCanvasStore.getState();
    const id1 = store.createCanvasFromTemplate('ai-visual-pipeline');
    const id2 = store.createCanvasFromTemplate('ai-visual-pipeline');
    const c1 = useCanvasStore.getState().canvases.find((c) => c.id === id1)!;
    const c2 = useCanvasStore.getState().canvases.find((c) => c.id === id2)!;

    expect(c1.nodes.length).toBeGreaterThanOrEqual(4);
    expect(c1.edges?.length).toBeGreaterThanOrEqual(3);
    expect(c1.nodes[0].id).not.toBe(c2.nodes[0].id);
  });
});
