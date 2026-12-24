import type { CanvasView } from '../../types';

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export interface CameraCallbacks {
  onFrame: (view: CanvasView) => void;
  onSettle?: (view: CanvasView) => void;
}

/**
 * High-refresh-rate spring & inertial camera controller.
 * Runs outside React's render loop via requestAnimationFrame so panning,
 * zooming, and cinematic fly-to transitions hit 60/120fps without re-rendering nodes.
 */
export class CameraController {
  private current: CanvasView;
  private target: CanvasView;
  private vx = 0;
  private vy = 0;
  private vScale = 0;
  private mode: 'idle' | 'spring' | 'coast' = 'idle';
  private rafId: number | null = null;
  private lastTs = 0;
  private callbacks: CameraCallbacks;

  constructor(initialView: CanvasView, callbacks: CameraCallbacks) {
    this.current = {
      x: initialView.x,
      y: initialView.y,
      scale: clampScale(initialView.scale),
    };
    this.target = { ...this.current };
    this.callbacks = callbacks;
  }

  getView(): CanvasView {
    return { ...this.current };
  }

  getTargetView(): CanvasView {
    return { ...this.target };
  }

  /** Sync immediately (e.g. canvas switched or direct 1:1 mouse pan). */
  setImmediate(view: CanvasView, emit = true): void {
    this.stopLoop();
    const clamped: CanvasView = {
      x: view.x,
      y: view.y,
      scale: clampScale(view.scale),
    };
    this.current = clamped;
    this.target = { ...clamped };
    this.vx = 0;
    this.vy = 0;
    this.vScale = 0;
    this.mode = 'idle';
    if (emit) this.callbacks.onFrame({ ...this.current });
  }

  /** Smoothly animate camera to target view using critically damped spring physics. */
  springTo(targetView: CanvasView): void {
    const clamped: CanvasView = {
      x: targetView.x,
      y: targetView.y,
      scale: clampScale(targetView.scale),
    };
    this.target = clamped;
    this.mode = 'spring';
    this.ensureLoop();
  }

  /**
   * Smoothly zoom anchored around a viewport-local point (anchorX, anchorY).
   * Accumulates seamlessly across rapid wheel / trackpad ticks.
   */
  zoomAround(factor: number, anchorX: number, anchorY: number, immediate = false): void {
    const base = this.mode === 'spring' ? this.target : this.current;
    const nextScale = clampScale(base.scale * factor);
    const ratio = nextScale / base.scale;
    const nextView: CanvasView = {
      x: anchorX - (anchorX - base.x) * ratio,
      y: anchorY - (anchorY - base.y) * ratio,
      scale: nextScale,
    };
    if (immediate) {
      this.setImmediate(nextView);
    } else {
      this.springTo(nextView);
    }
  }

  /** Pan by viewport delta (useful for trackpad two-finger scroll). */
  panBy(dx: number, dy: number, immediate = true): void {
    const base = this.mode === 'spring' ? this.target : this.current;
    const nextView: CanvasView = {
      x: base.x + dx,
      y: base.y + dy,
      scale: base.scale,
    };
    if (immediate) {
      this.setImmediate(nextView);
    } else {
      this.springTo(nextView);
    }
  }

  /** Start smooth inertial glide after user releases a flick-pan gesture (velocity in px/s). */
  startCoast(vxPxPerSec: number, vyPxPerSec: number): void {
    const speed = Math.hypot(vxPxPerSec, vyPxPerSec);
    if (speed < 90) {
      this.callbacks.onSettle?.({ ...this.current });
      return;
    }
    // Cap extreme flick velocities for comfortable control
    const maxSpeed = 3200;
    const scale = speed > maxSpeed ? maxSpeed / speed : 1;
    this.vx = vxPxPerSec * scale;
    this.vy = vyPxPerSec * scale;
    this.vScale = 0;
    this.mode = 'coast';
    this.ensureLoop();
  }

  stop(): void {
    const wasActive = this.mode !== 'idle';
    this.stopLoop();
    this.mode = 'idle';
    this.vx = 0;
    this.vy = 0;
    this.vScale = 0;
    this.target = { ...this.current };
    if (wasActive) {
      this.callbacks.onSettle?.({ ...this.current });
    }
  }

  destroy(): void {
    this.stopLoop();
    this.mode = 'idle';
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private ensureLoop(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    const rawDt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    // Clamp dt so tab switches never cause physics explosion
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (this.mode === 'spring') {
      // Critically damped spring constants: crisp, snappy, zero overshoot wobble
      const stiffness = 240;
      const damping = 30.5;

      const ax = (this.target.x - this.current.x) * stiffness - this.vx * damping;
      const ay = (this.target.y - this.current.y) * stiffness - this.vy * damping;
      const as = (this.target.scale - this.current.scale) * stiffness - this.vScale * damping;

      this.vx += ax * dt;
      this.vy += ay * dt;
      this.vScale += as * dt;

      this.current.x += this.vx * dt;
      this.current.y += this.vy * dt;
      this.current.scale = clampScale(this.current.scale + this.vScale * dt);

      const posDiff = Math.hypot(this.target.x - this.current.x, this.target.y - this.current.y);
      const scaleDiff = Math.abs(this.target.scale - this.current.scale);
      const speed = Math.hypot(this.vx, this.vy);

      if (posDiff < 0.35 && scaleDiff < 0.0008 && speed < 4 && Math.abs(this.vScale) < 0.005) {
        this.current = { ...this.target };
        this.vx = 0;
        this.vy = 0;
        this.vScale = 0;
        this.mode = 'idle';
        this.callbacks.onFrame({ ...this.current });
        this.callbacks.onSettle?.({ ...this.current });
        return;
      }

      this.callbacks.onFrame({ ...this.current });
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    if (this.mode === 'coast') {
      // Frame-rate independent exponential friction
      const decay = Math.exp(-7.2 * dt);
      this.current.x += this.vx * dt;
      this.current.y += this.vy * dt;
      this.target = { ...this.current };
      this.vx *= decay;
      this.vy *= decay;

      if (Math.hypot(this.vx, this.vy) < 12) {
        this.vx = 0;
        this.vy = 0;
        this.mode = 'idle';
        this.callbacks.onFrame({ ...this.current });
        this.callbacks.onSettle?.({ ...this.current });
        return;
      }

      this.callbacks.onFrame({ ...this.current });
      this.rafId = requestAnimationFrame(this.tick);
    }
  };
}
