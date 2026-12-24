import { describe, expect, it, vi } from 'vitest';
import { CameraController, clampScale, MAX_SCALE, MIN_SCALE } from './cameraEngine';

describe('CameraController physics', () => {
  it('clamps scale safely within bounds', () => {
    expect(clampScale(0.01)).toBe(MIN_SCALE);
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(Number.NaN)).toBe(1);
  });

  it('keeps viewport anchor point invariant when zooming immediately', () => {
    const frames: { x: number; y: number; scale: number }[] = [];
    const cam = new CameraController({ x: 100, y: 50, scale: 1 }, {
      onFrame: (v) => frames.push(v),
    });

    const anchorX = 400;
    const anchorY = 300;
    const worldBeforeX = (anchorX - 100) / 1;
    const worldBeforeY = (anchorY - 50) / 1;

    cam.zoomAround(2, anchorX, anchorY, true);
    const after = cam.getView();

    expect(after.scale).toBe(2);
    expect((anchorX - after.x) / after.scale).toBeCloseTo(worldBeforeX, 5);
    expect((anchorY - after.y) / after.scale).toBeCloseTo(worldBeforeY, 5);
    expect(frames.length).toBe(1);
    cam.destroy();
  });

  it('handles immediate pan and calls onSettle when coast velocity is tiny', () => {
    const onSettle = vi.fn();
    const cam = new CameraController({ x: 0, y: 0, scale: 1 }, {
      onFrame: () => {},
      onSettle,
    });

    cam.panBy(42, -18, true);
    expect(cam.getView()).toEqual({ x: 42, y: -18, scale: 1 });

    cam.startCoast(10, 10);
    expect(onSettle).toHaveBeenCalledTimes(1);
    cam.destroy();
  });
});
