import { useCanvasStore } from '../store/canvasStore';
import { useSettingsStore, getEnabledModels } from '../store/settingsStore';
import { getPresetModels } from '../api/adapters';
import { getImageModels, normalizeImageSelection } from '../config/imageGeneration';
import type {
  CanvasEdge,
  CanvasNode,
  CanvasNodeColor,
  CanvasNodeType,
  VideoGenMode,
} from '../types';
import { genId } from '../utils/id';
import { sanitizeHttpUrl } from '../utils/url';
import { resolveCanvasEdges } from '../utils/canvasGeometry';
import {
  computeDAGLayout,
  computeGroupBoundsForNodes,
  estimateNodeSize,
  findCleanWorkflowOrigin,
} from './workflowLayout';
import { emitCanvasBridge } from './canvasBridge';

export interface WorkflowNodeSpec {
  tempId?: string;
  type: CanvasNodeType;
  title?: string;
  content?: string;
  aiPrompt?: string;
  url?: string;
  color?: CanvasNodeColor;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  videoMode?: VideoGenMode;
}

export interface WorkflowEdgeSpec {
  from: string;
  to: string;
  label?: string;
}

export type AgentToolCall =
  | {
      tool: 'batch_create_workflow';
      canvasTitle?: string;
      groupTitle?: string;
      groupColor?: CanvasNodeColor;
      nodes: WorkflowNodeSpec[];
      edges?: WorkflowEdgeSpec[];
      autoRunTempIds?: string[];
    }
  | {
      tool: 'create_node';
      tempId?: string;
      type: CanvasNodeType;
      title?: string;
      content?: string;
      aiPrompt?: string;
      url?: string;
      color?: CanvasNodeColor;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      videoMode?: VideoGenMode;
    }
  | {
      tool: 'update_node';
      nodeId: string;
      title?: string;
      content?: string;
      aiPrompt?: string;
      color?: CanvasNodeColor;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }
  | { tool: 'delete_nodes'; nodeIds: string[] }
  | { tool: 'connect_nodes'; from: string; to: string; label?: string }
  | { tool: 'disconnect_edge'; from: string; to: string }
  | { tool: 'group_nodes'; nodeIds: string[]; title?: string; color?: CanvasNodeColor }
  | { tool: 'layout_canvas'; mode?: 'dag' | 'grid' | 'left' | 'top'; nodeIds?: string[] }
  | { tool: 'focus_nodes'; nodeIds?: string[] }
  | { tool: 'run_node'; nodeId: string }
  | { tool: 'rename_canvas'; title: string }
  | { tool: 'clear_canvas' };

export interface AgentActionRecord {
  id: string;
  tool: AgentToolCall['tool'];
  summary: string;
  status: 'done' | 'error';
  affectedNodeIds: string[];
  error?: string;
}

const VALID_TYPES = new Set<CanvasNodeType>([
  'text',
  'sticky',
  'image',
  'link',
  'ai',
  'ai-image',
  'ai-video',
  'group',
]);

const VALID_COLORS = new Set<CanvasNodeColor>([
  'default',
  'indigo',
  'violet',
  'sky',
  'emerald',
  'amber',
  'rose',
]);

function normalizeType(raw: unknown): CanvasNodeType {
  const s = String(raw || 'text').toLowerCase().trim() as CanvasNodeType;
  return VALID_TYPES.has(s) ? s : 'text';
}

function normalizeColor(raw: unknown, fallback: CanvasNodeColor = 'default'): CanvasNodeColor {
  const s = String(raw || '').toLowerCase().trim() as CanvasNodeColor;
  return VALID_COLORS.has(s) ? s : fallback;
}

function defaultColorForType(type: CanvasNodeType): CanvasNodeColor {
  switch (type) {
    case 'sticky':
      return 'amber';
    case 'ai':
      return 'violet';
    case 'ai-image':
      return 'sky';
    case 'ai-video':
      return 'rose';
    case 'link':
      return 'emerald';
    case 'group':
      return 'indigo';
    default:
      return 'default';
  }
}

/** Escape unescaped control characters inside JSON string literals & remove trailing commas. */
function repairJsonText(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
        out += ch;
      } else {
        out += ch;
      }
    }
  }

  // Strip trailing commas before closing brackets/braces
  return out.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Scan from the first `{` or `[` using string-aware bracket matching.
 * Automatically ignores stray trailing brackets (e.g. DeepSeek emitting `[]}]]>>>`)
 * and auto-closes truncated payloads if a model hit max_tokens.
 */
function extractBalancedJsonCandidate(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json|canvas-tools|canvas_tools)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const startIdx = cleaned.search(/[[{]/);
  if (startIdx < 0) return null;

  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let endIdx = -1;

  for (let i = startIdx; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '[') {
      stack.push(']');
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === ']' || ch === '}') {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        if (stack.length === 0) {
          endIdx = i;
          break;
        }
      }
    }
  }

  if (endIdx >= startIdx) {
    return cleaned.slice(startIdx, endIdx + 1);
  }

  // Truncated JSON recovery: trim trailing incomplete token and close open brackets
  let truncated = cleaned.slice(startIdx).trimEnd();
  if (inString) {
    if (escaped) truncated = truncated.slice(0, -1);
    truncated += '"';
  }
  truncated = truncated.replace(/,\s*$/, '');
  while (stack.length > 0) {
    truncated += stack.pop();
  }
  return truncated;
}

function normalizeParsedToolCalls(parsed: unknown): AgentToolCall[] {
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object'
      ? Array.isArray((parsed as { actions?: unknown }).actions)
        ? (parsed as { actions: unknown[] }).actions
        : Array.isArray((parsed as { tool_calls?: unknown }).tool_calls)
          ? (parsed as { tool_calls: unknown[] }).tool_calls
          : (parsed as { tool?: unknown }).tool
            ? [parsed]
            : []
      : [];

  return list.filter(
    (item): item is AgentToolCall =>
      Boolean(item) && typeof item === 'object' && typeof (item as { tool?: unknown }).tool === 'string',
  );
}

function tryParseToolPayload(snippet: string): AgentToolCall[] {
  const trimmed = snippet.trim();
  if (!trimmed) return [];

  const candidates: string[] = [trimmed];
  const balanced = extractBalancedJsonCandidate(trimmed);
  if (balanced && balanced !== trimmed) {
    candidates.push(balanced);
  }

  for (const cand of candidates) {
    for (const variant of [cand, repairJsonText(cand)]) {
      try {
        const parsed = JSON.parse(variant) as unknown;
        const calls = normalizeParsedToolCalls(parsed);
        if (calls.length > 0) return calls;
      } catch {
        // Try next repair variant
      }
    }
  }

  // Final salvage: if batch_create_workflow was truncated mid-way, salvage all complete node objects
  if (trimmed.includes('batch_create_workflow') && trimmed.includes('"nodes"')) {
    const salvaged = salvageTruncatedWorkflow(trimmed);
    if (salvaged) return [salvaged];
  }

  return [];
}

function salvageTruncatedWorkflow(raw: string): AgentToolCall | null {
  const nodesKeyIdx = raw.indexOf('"nodes"');
  if (nodesKeyIdx < 0) return null;
  const arrStart = raw.indexOf('[', nodesKeyIdx);
  if (arrStart < 0) return null;

  const nodes: WorkflowNodeSpec[] = [];
  let i = arrStart + 1;
  while (i < raw.length) {
    const objStart = raw.indexOf('{', i);
    if (objStart < 0) break;
    const candidate = extractBalancedJsonCandidate(raw.slice(objStart));
    if (!candidate || !candidate.startsWith('{')) break;
    try {
      const obj = JSON.parse(repairJsonText(candidate)) as Record<string, unknown>;
      if (typeof obj.type === 'string') {
        nodes.push(obj as unknown as WorkflowNodeSpec);
      }
      i = objStart + candidate.length;
    } catch {
      break;
    }
  }

  if (nodes.length === 0) return null;
  const groupMatch = raw.match(/"groupTitle"\s*:\s*"([^"]+)"/);
  const titleMatch = raw.match(/"canvasTitle"\s*:\s*"([^"]+)"/);
  return {
    tool: 'batch_create_workflow',
    canvasTitle: titleMatch?.[1],
    groupTitle: groupMatch?.[1] || '工作流',
    nodes,
    edges: [],
  };
}

/**
 * Extract structured canvas tool calls from model output and return clean
 * human-readable prose with raw protocol blocks cleanly removed.
 */
export function parseAgentOutput(rawText: string): {
  cleanText: string;
  toolCalls: AgentToolCall[];
  hadMalformedProtocol: boolean;
} {
  const toolCalls: AgentToolCall[] = [];
  let hadProtocolBlock = false;

  // Match closed OR unclosed <<<CANVAS_TOOLS blocks and fenced JSON/tool blocks
  const blockRegex =
    /<<<CANVAS_TOOLS\s*([\s\S]*?)(?:>>>|$)|```(?:canvas-tools|canvas_tools|json)\s*([\s\S]*?)(?:```|$)/gi;

  let cleanText = rawText.replace(blockRegex, (full, p1, p2) => {
    const isExplicitTag = full.startsWith('<<<CANVAS_TOOLS') || /```(?:canvas-tools|canvas_tools)/i.test(full);
    const payload = p1 ?? p2 ?? '';
    const extracted = tryParseToolPayload(payload);
    if (extracted.length > 0) {
      hadProtocolBlock = true;
      toolCalls.push(...extracted);
      return '';
    }
    if (isExplicitTag || payload.includes('"tool"')) {
      hadProtocolBlock = true;
      return '';
    }
    return full;
  });

  // Fallback: detect unwrapped bare JSON tool calls (e.g. model forgot <<<CANVAS_TOOLS wrapper)
  if (toolCalls.length === 0 && cleanText.includes('"tool"')) {
    const bareIdx = cleanText.search(/[[{]\s*"?tool"?|\[\s*\{\s*"tool"/);
    if (bareIdx >= 0) {
      const candidate = extractBalancedJsonCandidate(cleanText.slice(bareIdx));
      if (candidate) {
        const extracted = tryParseToolPayload(candidate);
        if (extracted.length > 0) {
          hadProtocolBlock = true;
          toolCalls.push(...extracted);
          cleanText = (cleanText.slice(0, bareIdx) + cleanText.slice(bareIdx + candidate.length)).trim();
        }
      }
    }
  }

  cleanText = cleanText
    .replace(/<<<CANVAS_TOOLS[\s\S]*$/i, '')
    .replace(/>>>\s*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    cleanText,
    toolCalls,
    hadMalformedProtocol: hadProtocolBlock && toolCalls.length === 0,
  };
}

function buildCanvasNodeFromSpec(
  spec: WorkflowNodeSpec,
  pos: { x: number; y: number },
): CanvasNode {
  const type = normalizeType(spec.type);
  const est = estimateNodeSize(type, spec.content || spec.aiPrompt || '');
  const width = Number.isFinite(spec.width) ? Math.max(210, Math.min(900, Math.round(spec.width!))) : est.width;
  const height = Number.isFinite(spec.height) ? Math.max(100, Math.min(820, Math.round(spec.height!))) : est.height;
  const now = Date.now();
  const id = genId('node');

  const settingsState = useSettingsStore.getState();
  const relay = settingsState.getActiveRelay();
  const genSettings = settingsState.genSettings;
  const enabled = getEnabledModels(relay);

  const node: CanvasNode = {
    id,
    type,
    title: spec.title?.trim() || undefined,
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    width,
    height,
    content: spec.content ?? '',
    color: normalizeColor(spec.color, defaultColorForType(type)),
    createdAt: now,
    updatedAt: now,
  };

  if (type === 'link') {
    const safe = sanitizeHttpUrl(spec.url || spec.content || '');
    node.url = safe ?? undefined;
    node.content = safe ?? (spec.content || 'https://example.com');
  } else if (type === 'ai') {
    node.aiPrompt = (spec.aiPrompt || spec.content || '').trim();
    node.content = spec.aiPrompt && spec.content && spec.content !== spec.aiPrompt ? spec.content : '';
    node.aiModel = genSettings.chatModel || enabled[0]?.id || undefined;
    node.relayId = relay?.id;
  } else if (type === 'ai-image') {
    const imgModels = getImageModels(
      enabled.length > 0 ? enabled : getPresetModels(relay?.providerType ?? 'openai'),
      relay?.providerType,
    );
    const model = imgModels.find((m) => m.id === genSettings.imageModel)?.id ?? imgModels[0]?.id ?? '';
    const norm = normalizeImageSelection(
      {
        resolution: genSettings.resolution,
        aspectRatio: genSettings.aspectRatio,
        imageCount: genSettings.imageCount,
        imageQuality: genSettings.imageQuality,
        imageStyle: genSettings.imageStyle,
      },
      model,
      relay?.providerType,
    );
    node.genParams = {
      model,
      size: norm.resolution,
      quality: norm.imageQuality,
      style: norm.imageStyle,
      n: norm.imageCount,
    };
    node.genStatus = 'idle';
    node.connections = [];
    node.relayId = relay?.id;
  } else if (type === 'ai-video') {
    const vidModel =
      genSettings.videoModel ||
      enabled.find((m) => m.supportsVideoGen)?.id ||
      enabled[0]?.id ||
      '';
    node.videoParams = {
      model: vidModel,
      mode: spec.videoMode || 'text2video',
      width: 1152,
      height: 768,
      num_frames: 121,
      frame_rate: 24,
    };
    node.videoStatus = 'idle';
    node.videoProgress = 0;
    node.connections = [];
    node.relayId = relay?.id;
  }

  return node;
}

function wait(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((r) => setTimeout(r, ms));
}

export interface ExecuteToolsOptions {
  staggerMs?: number;
  onRunNode?: (nodeId: string) => void;
  onActionProgress?: (record: AgentActionRecord) => void;
}

/**
 * Execute a list of Agent tool calls directly against the active canvas store,
 * animating node placement, wiring, DAG layout, and spring camera framing.
 */
export async function executeAgentToolCalls(
  canvasId: string,
  calls: AgentToolCall[],
  options: ExecuteToolsOptions = {},
): Promise<AgentActionRecord[]> {
  const staggerMs = options.staggerMs ?? 65;
  const records: AgentActionRecord[] = [];
  const tempIdMap = new Map<string, string>();
  const touchedNodeIds: string[] = [];
  const nodesToRun: string[] = [];

  const resolveId = (rawId: string): string => tempIdMap.get(rawId) ?? rawId;

  const store = useCanvasStore.getState();
  if (!store.canvases.some((c) => c.id === canvasId)) {
    return [
      {
        id: genId('act'),
        tool: 'focus_nodes',
        summary: '目标画布不存在',
        status: 'error',
        affectedNodeIds: [],
        error: '目标画布不存在',
      },
    ];
  }

  // Record a single undo point before the Agent modifies the canvas
  store.pushHistorySnapshot(canvasId);

  for (const call of calls) {
    try {
      if (call.tool === 'rename_canvas' && call.title?.trim()) {
        useCanvasStore.getState().renameCanvas(canvasId, call.title.trim());
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `重命名画布为「${call.title.trim()}」`,
          status: 'done',
          affectedNodeIds: [],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'clear_canvas') {
        const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        const ids = cur?.nodes.map((n) => n.id) ?? [];
        if (ids.length > 0) {
          useCanvasStore.getState().removeNodes(canvasId, ids);
        }
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `清空画布（移除 ${ids.length} 个旧节点）`,
          status: 'done',
          affectedNodeIds: [],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'batch_create_workflow') {
        const specs = Array.isArray(call.nodes) ? call.nodes : [];
        if (specs.length === 0) continue;

        if (call.canvasTitle?.trim()) {
          useCanvasStore.getState().renameCanvas(canvasId, call.canvasTitle.trim());
        }

        const existingNodes =
          useCanvasStore.getState().canvases.find((c) => c.id === canvasId)?.nodes ?? [];
        const origin = findCleanWorkflowOrigin(existingNodes);

        // Assign stable temp keys for DAG layout
        const keyedSpecs = specs.map((s, idx) => ({
          key: s.tempId || `wf_${idx}`,
          spec: s,
        }));
        const layoutInput = keyedSpecs.map(({ key, spec }) => {
          const type = normalizeType(spec.type);
          const est = estimateNodeSize(type, spec.content || spec.aiPrompt || '');
          return {
            id: key,
            type,
            width: Number.isFinite(spec.width) ? spec.width! : est.width,
            height: Number.isFinite(spec.height) ? spec.height! : est.height,
          };
        });
        const dag = computeDAGLayout(
          layoutInput,
          (call.edges ?? []).map((e) => ({ from: e.from, to: e.to })),
          origin,
        );

        const createdNodes: CanvasNode[] = [];
        for (const { key, spec } of keyedSpecs) {
          const type = normalizeType(spec.type);
          if (type === 'group') continue;
          const pos = dag.positions[key] ?? { x: origin.x, y: origin.y };
          const node = buildCanvasNodeFromSpec(spec, pos);
          tempIdMap.set(key, node.id);
          if (spec.tempId) tempIdMap.set(spec.tempId, node.id);
          createdNodes.push(node);
        }

        // Create enclosing group first so cards pop inside the frame cleanly
        let groupNode: CanvasNode | null = null;
        if (call.groupTitle?.trim() && createdNodes.length > 0) {
          const gBounds = computeGroupBoundsForNodes(createdNodes);
          if (gBounds) {
            const now = Date.now();
            groupNode = {
              id: genId('node'),
              type: 'group',
              title: call.groupTitle.trim(),
              x: gBounds.x,
              y: gBounds.y,
              width: gBounds.width,
              height: gBounds.height,
              content: '',
              color: normalizeColor(call.groupColor, 'indigo'),
              zIndex: 0,
              createdAt: now,
              updatedAt: now,
            };
            useCanvasStore.getState().addNode(canvasId, groupNode);
            touchedNodeIds.push(groupNode.id);
            await wait(Math.min(staggerMs, 55));
          }
        }

        // Staggered creation of workflow nodes for smooth visual assembly
        for (const node of createdNodes) {
          useCanvasStore.getState().addNode(canvasId, node);
          touchedNodeIds.push(node.id);
          await wait(staggerMs);
        }

        // Wire edges cleanly
        let edgeCount = 0;
        for (const edgeSpec of call.edges ?? []) {
          const fromId = resolveId(edgeSpec.from);
          const toId = resolveId(edgeSpec.to);
          if (fromId && toId && fromId !== toId) {
            const added = useCanvasStore.getState().addEdge(canvasId, fromId, toId, edgeSpec.label);
            if (added) {
              edgeCount++;
              await wait(Math.round(staggerMs * 0.6));
            }
          }
        }

        for (const runKey of call.autoRunTempIds ?? []) {
          const resolved = resolveId(runKey);
          if (resolved) nodesToRun.push(resolved);
        }

        const affected = [
          ...(groupNode ? [groupNode.id] : []),
          ...createdNodes.map((n) => n.id),
        ];
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `搭建工作流${call.groupTitle ? `「${call.groupTitle}」` : ''}：${createdNodes.length} 个节点，${edgeCount} 条连线`,
          status: 'done',
          affectedNodeIds: affected,
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'create_node') {
        const curNodes =
          useCanvasStore.getState().canvases.find((c) => c.id === canvasId)?.nodes ?? [];
        const fallbackOrigin = findCleanWorkflowOrigin(curNodes);
        const pos = {
          x: Number.isFinite(call.x) ? call.x! : fallbackOrigin.x,
          y: Number.isFinite(call.y) ? call.y! : fallbackOrigin.y,
        };
        const node = buildCanvasNodeFromSpec(call, pos);
        if (call.tempId) tempIdMap.set(call.tempId, node.id);
        useCanvasStore.getState().addNode(canvasId, node);
        touchedNodeIds.push(node.id);
        await wait(staggerMs);

        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `创建节点「${node.title || node.type}」`,
          status: 'done',
          affectedNodeIds: [node.id],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'update_node') {
        const targetId = resolveId(call.nodeId);
        const patch: Partial<CanvasNode> = {};
        if (call.title !== undefined) patch.title = call.title;
        if (call.content !== undefined) patch.content = call.content;
        if (call.aiPrompt !== undefined) patch.aiPrompt = call.aiPrompt;
        if (call.color !== undefined) patch.color = normalizeColor(call.color);
        if (Number.isFinite(call.x)) patch.x = Math.round(call.x!);
        if (Number.isFinite(call.y)) patch.y = Math.round(call.y!);
        if (Number.isFinite(call.width)) patch.width = Math.round(call.width!);
        if (Number.isFinite(call.height)) patch.height = Math.round(call.height!);

        useCanvasStore.getState().updateNode(canvasId, targetId, patch, true);
        touchedNodeIds.push(targetId);

        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `更新节点${call.title ? `「${call.title}」` : ''}`,
          status: 'done',
          affectedNodeIds: [targetId],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'delete_nodes') {
        const ids = (call.nodeIds ?? []).map(resolveId);
        if (ids.length > 0) {
          useCanvasStore.getState().removeNodes(canvasId, ids);
        }
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `删除 ${ids.length} 个节点`,
          status: 'done',
          affectedNodeIds: [],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'connect_nodes') {
        const fromId = resolveId(call.from);
        const toId = resolveId(call.to);
        useCanvasStore.getState().addEdge(canvasId, fromId, toId, call.label);
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `建立连线${call.label ? `「${call.label}」` : ''}`,
          status: 'done',
          affectedNodeIds: [fromId, toId],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'disconnect_edge') {
        const fromId = resolveId(call.from);
        const toId = resolveId(call.to);
        const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        const edge = cur
          ? resolveCanvasEdges(cur.nodes, cur.edges).find((e) => e.from === fromId && e.to === toId)
          : undefined;
        if (edge) useCanvasStore.getState().removeEdge(canvasId, edge.id);
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: '断开指定连线',
          status: 'done',
          affectedNodeIds: [],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'group_nodes') {
        const ids = (call.nodeIds ?? []).map(resolveId);
        const groupId = useCanvasStore.getState().wrapNodesInGroup(canvasId, ids, call.title || '工作流分组');
        if (groupId && call.color) {
          useCanvasStore.getState().setNodesColor(canvasId, [groupId], normalizeColor(call.color, 'indigo'));
        }
        if (groupId) touchedNodeIds.push(groupId);
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `打包 ${ids.length} 个节点为分组「${call.title || '工作流分组'}」`,
          status: 'done',
          affectedNodeIds: groupId ? [groupId, ...ids] : ids,
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'layout_canvas') {
        const cur = useCanvasStore.getState().canvases.find((c) => c.id === canvasId);
        if (!cur) continue;
        const targetIds =
          call.nodeIds && call.nodeIds.length > 0
            ? call.nodeIds.map(resolveId)
            : cur.nodes.filter((n) => n.type !== 'group' && !n.locked).map((n) => n.id);

        emitCanvasBridge({ type: 'animate-layout', canvasId });

        if (!call.mode || call.mode === 'dag') {
          const targetNodes = cur.nodes.filter((n) => targetIds.includes(n.id));
          const allEdges: CanvasEdge[] = resolveCanvasEdges(cur.nodes, cur.edges);
          const dag = computeDAGLayout(
            targetNodes.map((n) => ({ id: n.id, type: n.type, width: n.width, height: n.height })),
            allEdges,
            { x: 40, y: 40 },
          );
          if (Object.keys(dag.positions).length > 0) {
            useCanvasStore
              .getState()
              .moveNodes(canvasId, dag.positions, { immediate: true, recordHistory: false });
          }
        } else {
          const alignMode = call.mode === 'grid' ? 'tidy' : call.mode;
          useCanvasStore.getState().alignNodes(canvasId, targetIds, alignMode);
        }

        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: `已完成${call.mode === 'grid' ? '网格' : '拓扑流程'}自动排版`,
          status: 'done',
          affectedNodeIds: targetIds,
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'focus_nodes') {
        const ids = (call.nodeIds ?? []).map(resolveId);
        if (ids.length > 0) {
          emitCanvasBridge({ type: 'focus-nodes', canvasId, nodeIds: ids });
        } else {
          emitCanvasBridge({ type: 'fit-view', canvasId });
        }
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: ids.length > 0 ? `聚焦定位到 ${ids.length} 个节点` : '自适应全览视图',
          status: 'done',
          affectedNodeIds: ids,
        };
        records.push(rec);
        options.onActionProgress?.(rec);
        continue;
      }

      if (call.tool === 'run_node') {
        const resolved = resolveId(call.nodeId);
        nodesToRun.push(resolved);
        const rec: AgentActionRecord = {
          id: genId('act'),
          tool: call.tool,
          summary: '触发节点执行生成',
          status: 'done',
          affectedNodeIds: [resolved],
        };
        records.push(rec);
        options.onActionProgress?.(rec);
      }
    } catch (err) {
      const rec: AgentActionRecord = {
        id: genId('act'),
        tool: call.tool,
        summary: `执行 ${call.tool} 失败`,
        status: 'error',
        affectedNodeIds: [],
        error: err instanceof Error ? err.message : '执行失败',
      };
      records.push(rec);
      options.onActionProgress?.(rec);
    }
  }

  // Smoothly frame newly built / updated nodes with spring camera flight
  if (touchedNodeIds.length > 0) {
    emitCanvasBridge({ type: 'focus-nodes', canvasId, nodeIds: touchedNodeIds });
  }

  // Trigger any auto-run AI nodes after canvas wiring settles
  if (options.onRunNode && nodesToRun.length > 0) {
    for (const id of new Set(nodesToRun)) {
      options.onRunNode(id);
    }
  }

  return records;
}
