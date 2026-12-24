import { describe, expect, it } from 'vitest';
import type { CanvasNode } from '../types';
import {
  buildWirePath,
  computeAlignedPositions,
  computeSnapAdjustment,
  getGroupMemberIds,
  getUpstreamNodes,
  resolveCanvasEdges,
} from './canvasGeometry';

function makeNode(id: string, x: number, y: number, width = 200, height = 120, type: CanvasNode['type'] = 'text'): CanvasNode {
  return {
    id,
    type,
    x,
    y,
    width,
    height,
    content: id,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('canvasGeometry', () => {
  it('snaps moving node edge to sibling and emits alignment guide', () => {
    const sibling = makeNode('a', 100, 100, 200, 120);
    const movingRect = { x: 104, y: 310, width: 200, height: 120 };

    const snap = computeSnapAdjustment(movingRect, [sibling], {
      snapToNodes: true,
      snapToGrid: true,
      threshold: 8,
    });

    expect(snap.dx).toBe(-4);
    expect(snap.guides.some((g) => g.axis === 'x' && g.position === 100)).toBe(true);
  });

  it('aligns, distributes, and tidies multiple nodes cleanly', () => {
    const nodes = [
      makeNode('n1', 50, 10, 200, 100),
      makeNode('n2', 260, 80, 200, 100),
      makeNode('n3', 650, 40, 200, 100),
    ];

    const leftAligned = computeAlignedPositions(nodes, 'left');
    expect(leftAligned.n1.x).toBe(50);
    expect(leftAligned.n2.x).toBe(50);
    expect(leftAligned.n3.x).toBe(50);

    const distributed = computeAlignedPositions(nodes, 'distribute-h');
    expect(distributed.n1.x).toBe(50);
    expect(distributed.n2.x).toBe(350);
    expect(distributed.n3.x).toBe(650);

    const tidied = computeAlignedPositions(nodes, 'tidy');
    expect(Object.keys(tidied)).toHaveLength(3);
  });

  it('detects cards enclosed within a group frame', () => {
    const group = makeNode('g1', 0, 0, 500, 400, 'group');
    const inside = makeNode('n1', 60, 80, 200, 120);
    const outside = makeNode('n2', 620, 80, 200, 120);

    expect(getGroupMemberIds(group, [group, inside, outside])).toEqual(['n1']);
  });

  it('merges legacy ai-image connections with canonical edges without duplicates', () => {
    const img = makeNode('img1', 0, 0, 240, 160, 'image');
    const gen: CanvasNode = {
      ...makeNode('gen1', 400, 0, 300, 240, 'ai-image'),
      connections: ['img1'],
    };

    const resolved = resolveCanvasEdges([img, gen], [{ id: 'e1', from: 'img1', to: 'gen1', label: '参考图' }]);
    expect(resolved).toHaveLength(1);
    expect(resolved[0].label).toBe('参考图');
    expect(getUpstreamNodes('gen1', [img, gen], resolved).map((n) => n.id)).toEqual(['img1']);
  });

  it('builds valid SVG paths for bezier, step, and straight wire styles', () => {
    const bezier = buildWirePath(0, 50, 300, 150, 'bezier');
    expect(bezier.d).toContain('C ');
    expect(bezier.midY).toBe(100);

    const step = buildWirePath(0, 50, 300, 150, 'step');
    expect(step.d).toContain('Q ');

    const straight = buildWirePath(0, 50, 300, 150, 'straight');
    expect(straight.d).toBe('M 0 50 L 300 150');
  });
});
