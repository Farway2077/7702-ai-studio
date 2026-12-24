/**
 * Lightweight command bus connecting the Native Canvas Agent to the active
 * InfiniteCanvas viewport (spring camera flight, selection sync, layout glide).
 */
export type CanvasBridgeCommand =
  | { type: 'fit-view'; canvasId: string }
  | { type: 'focus-nodes'; canvasId: string; nodeIds: string[] }
  | { type: 'select-nodes'; canvasId: string; nodeIds: string[] }
  | { type: 'animate-layout'; canvasId: string };

type BridgeListener = (cmd: CanvasBridgeCommand) => void;

const listeners = new Set<BridgeListener>();

export function subscribeCanvasBridge(listener: BridgeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitCanvasBridge(cmd: CanvasBridgeCommand): void {
  for (const listener of listeners) {
    try {
      listener(cmd);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}
