import { describe, expect, it } from 'vitest';
import { MAX_CAMERA_ZOOM, MIN_CAMERA_ZOOM, ViewportCamera } from '../src/render/ViewportCamera';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../src/types/game';

describe('ViewportCamera (Phone Landscape & Pinch-Zoom)', () => {
  it('round-trips screen-to-board coordinates accurately across zoom levels and pan offsets', () => {
    const cam = new ViewportCamera();
    cam.setViewport(668, 354); // Phone landscape stage area beside 178px command rail

    // At 1x zoom, board fits centered and pan is locked to 0
    expect(cam.zoom).toBe(1);
    cam.panBy(50, -50);
    expect(cam.panX).toBe(0);
    expect(cam.panY).toBe(0);

    const centerBoard = cam.localToBoard(334, 177);
    expect(centerBoard.x).toBeCloseTo(BOARD_WIDTH / 2, 2);
    expect(centerBoard.y).toBeCloseTo(BOARD_HEIGHT / 2, 2);

    // Pinch-zoom anchored at (420, 210) preserves exact board point underneath fingers
    const anchorBefore = cam.localToBoard(420, 210);
    cam.zoomAtLocalPoint(1.8, 420, 210);
    expect(cam.zoom).toBeCloseTo(1.8, 4);
    const anchorAfter = cam.localToBoard(420, 210);
    expect(anchorAfter.x).toBeCloseTo(anchorBefore.x, 2);
    expect(anchorAfter.y).toBeCloseTo(anchorBefore.y, 2);

    // Zoom clamps safely within [MIN_CAMERA_ZOOM, MAX_CAMERA_ZOOM]
    cam.zoomAtLocalPoint(9.9, 334, 177);
    expect(cam.zoom).toBe(MAX_CAMERA_ZOOM);
    cam.zoomAtLocalPoint(0.2, 334, 177);
    expect(cam.zoom).toBe(MIN_CAMERA_ZOOM);
    expect(cam.panX).toBe(0);
    expect(cam.panY).toBe(0);
  });

  it('clamps panning within PCB bounds when zoomed in and resets cleanly', () => {
    const cam = new ViewportCamera();
    cam.setViewport(800, 400);
    cam.zoomAtLocalPoint(2.0, 400, 200);

    // Massive drag cannot pan PCB edges off-center past viewport bounds
    cam.panBy(5000, 5000);
    const topLeft = cam.boardToLocal(0, 0);
    expect(topLeft.x).toBeLessThanOrEqual(0.01);
    expect(topLeft.y).toBeLessThanOrEqual(0.01);

    cam.panBy(-10000, -10000);
    const bottomRight = cam.boardToLocal(BOARD_WIDTH, BOARD_HEIGHT);
    expect(bottomRight.x).toBeGreaterThanOrEqual(799.99);
    expect(bottomRight.y).toBeGreaterThanOrEqual(399.99);

    cam.reset();
    expect(cam.zoom).toBe(1);
    expect(cam.panX).toBe(0);
    expect(cam.panY).toBe(0);
  });
});
