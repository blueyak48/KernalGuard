import { BOARD_HEIGHT, BOARD_WIDTH } from '../types/game';
import type { Vec2 } from '../types/game';

export const MIN_CAMERA_ZOOM = 1.0;
export const MAX_CAMERA_ZOOM = 2.25;

export class ViewportCamera {
  public cssW = BOARD_WIDTH;
  public cssH = BOARD_HEIGHT;
  public baseScale = 1;
  public zoom = 1;
  public panX = 0;
  public panY = 0;

  public setViewport(cssW: number, cssH: number): void {
    this.cssW = Math.max(240, cssW);
    this.cssH = Math.max(160, cssH);
    this.baseScale = Math.min(this.cssW / BOARD_WIDTH, this.cssH / BOARD_HEIGHT);
    this.clampPan();
  }

  public getEffectiveScale(): number {
    return this.baseScale * this.zoom;
  }

  public getOffset(): Vec2 {
    const effScale = this.getEffectiveScale();
    const baseOffX = (this.cssW - BOARD_WIDTH * effScale) / 2;
    const baseOffY = (this.cssH - BOARD_HEIGHT * effScale) / 2;
    return {
      x: baseOffX + this.panX,
      y: baseOffY + this.panY,
    };
  }

  public localToBoard(localX: number, localY: number): Vec2 {
    const effScale = this.getEffectiveScale();
    const offset = this.getOffset();
    return {
      x: (localX - offset.x) / effScale,
      y: (localY - offset.y) / effScale,
    };
  }

  public boardToLocal(boardX: number, boardY: number): Vec2 {
    const effScale = this.getEffectiveScale();
    const offset = this.getOffset();
    return {
      x: boardX * effScale + offset.x,
      y: boardY * effScale + offset.y,
    };
  }

  public zoomAtLocalPoint(targetZoom: number, localX: number, localY: number): void {
    const anchorBoard = this.localToBoard(localX, localY);
    this.zoom = Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, targetZoom));

    const newEffScale = this.getEffectiveScale();
    const newBaseOffX = (this.cssW - BOARD_WIDTH * newEffScale) / 2;
    const newBaseOffY = (this.cssH - BOARD_HEIGHT * newEffScale) / 2;

    this.panX = localX - newBaseOffX - anchorBoard.x * newEffScale;
    this.panY = localY - newBaseOffY - anchorBoard.y * newEffScale;
    this.clampPan();
  }

  public panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.clampPan();
  }

  public reset(): void {
    this.zoom = MIN_CAMERA_ZOOM;
    this.panX = 0;
    this.panY = 0;
  }

  private clampPan(): void {
    const effScale = this.getEffectiveScale();
    const maxPanX = Math.max(0, (BOARD_WIDTH * effScale - this.cssW) / 2);
    const maxPanY = Math.max(0, (BOARD_HEIGHT * effScale - this.cssH) / 2);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX)) || 0;
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY)) || 0;
  }
}
