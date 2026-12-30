import { BOARD_HEIGHT, BOARD_WIDTH } from '../types/game';
import type { ChipDecoration, LaneDefinition, MapDefinition } from '../types/game';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0xffffffff;
  };
}

export class PcbRenderer {
  private cacheCanvas: HTMLCanvasElement;
  private cachedMapId: string | null = null;
  private cachedScale = 0;

  constructor() {
    this.cacheCanvas = document.createElement('canvas');
  }

  public getBoardCanvas(map: MapDefinition, dpr: number): HTMLCanvasElement {
    const scale = Math.min(2, Math.max(1, dpr));
    if (this.cachedMapId === map.id && Math.abs(this.cachedScale - scale) < 0.01) {
      return this.cacheCanvas;
    }

    this.cachedMapId = map.id;
    this.cachedScale = scale;
    this.cacheCanvas.width = Math.round(BOARD_WIDTH * scale);
    this.cacheCanvas.height = Math.round(BOARD_HEIGHT * scale);

    const ctx = this.cacheCanvas.getContext('2d');
    if (!ctx) return this.cacheCanvas;

    ctx.save();
    ctx.scale(scale, scale);
    this.renderStaticBoard(ctx, map);
    ctx.restore();

    return this.cacheCanvas;
  }

  private renderStaticBoard(ctx: CanvasRenderingContext2D, map: MapDefinition): void {
    // 1. PCB Substrate Base
    const bgGrad = ctx.createRadialGradient(
      BOARD_WIDTH * 0.52,
      BOARD_HEIGHT * 0.48,
      80,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.5,
      BOARD_WIDTH * 0.72
    );
    bgGrad.addColorStop(0, map.themeTint);
    bgGrad.addColorStop(0.65, '#07131a');
    bgGrad.addColorStop(1, '#04090d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // 2. Engineering PCB Grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.045)';
    ctx.beginPath();
    for (let x = 20; x < BOARD_WIDTH; x += 20) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, BOARD_HEIGHT);
    }
    for (let y = 20; y < BOARD_HEIGHT; y += 20) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(BOARD_WIDTH, y + 0.5);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.09)';
    ctx.beginPath();
    for (let x = 80; x < BOARD_WIDTH; x += 80) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, BOARD_HEIGHT);
    }
    for (let y = 80; y < BOARD_HEIGHT; y += 80) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(BOARD_WIDTH, y + 0.5);
    }
    ctx.stroke();

    // 3. Decorative Ambient Copper Micro-Traces & Vias
    this.drawAmbientTraces(ctx, map);

    // 4. Outer PCB Board Silkscreen Border & Corner Mounting Holes
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, BOARD_WIDTH - 24, BOARD_HEIGHT - 24);
    this.drawMountingHoles(ctx);

    // Board revision silkscreen
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fillText(`REV 4.2 // ${map.code} // ${map.name} // ESD PROTECTED`, 54, BOARD_HEIGHT - 20);

    // 5. Decorative IC Packages
    for (const chip of map.chips) {
      this.drawChip(ctx, chip);
    }

    // 6. Data Bus Lanes (multi-pass copper traces)
    for (const lane of map.lanes) {
      this.drawBusChannel(ctx, lane);
    }
    for (const lane of map.lanes) {
      this.drawBusInnerTraces(ctx, lane);
    }

    // 7. Edge Port Connectors for each lane
    for (const lane of map.lanes) {
      this.drawEntryConnector(ctx, lane);
    }

    // 8. Static CPU Socket Frame
    this.drawCpuSocketFrame(ctx, map);
  }

  private drawAmbientTraces(ctx: CanvasRenderingContext2D, map: MapDefinition): void {
    const seed = map.id === 'nic01' ? 104729 : map.id === 'mb02' ? 224737 : 350377;
    const rand = seededRng(seed);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < 42; i++) {
      const startX = 40 + Math.floor(rand() * 55) * 20;
      const startY = 40 + Math.floor(rand() * 32) * 20;
      const len1 = (2 + Math.floor(rand() * 6)) * 20;
      const dirX = rand() > 0.5 ? 1 : -1;
      const dirY = rand() > 0.5 ? 1 : -1;
      const midX = startX + len1 * dirX;
      const diag = 20 * (1 + Math.floor(rand() * 2));
      const endX = midX + diag * dirX;
      const endY = startY + diag * dirY;

      ctx.strokeStyle = 'rgba(45, 212, 191, 0.08)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(midX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Gold micro-vias at ends
      for (const [vx, vy] of [
        [startX, startY],
        [endX, endY],
      ]) {
        ctx.fillStyle = 'rgba(217, 169, 78, 0.25)';
        ctx.beginPath();
        ctx.arc(vx, vy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#050c11';
        ctx.beginPath();
        ctx.arc(vx, vy, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawMountingHoles(ctx: CanvasRenderingContext2D): void {
    const corners = [
      { x: 28, y: 28 },
      { x: BOARD_WIDTH - 28, y: 28 },
      { x: 28, y: BOARD_HEIGHT - 28 },
      { x: BOARD_WIDTH - 28, y: BOARD_HEIGHT - 28 },
    ];
    for (const c of corners) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#b48a3e';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#04090d';
      ctx.fill();
      ctx.restore();
    }
  }

  private drawChip(ctx: CanvasRenderingContext2D, chip: ChipDecoration): void {
    const { x, y, w, h, label, sublabel, pins = 6 } = chip;
    ctx.save();

    // Metallic IC pins along top and bottom
    ctx.fillStyle = '#94a3b8';
    const pinSpacing = w / (pins + 1);
    for (let i = 1; i <= pins; i++) {
      const px = x + i * pinSpacing - 3;
      ctx.fillRect(px, y - 6, 6, 7);
      ctx.fillRect(px, y + h - 1, 6, 7);
    }

    // Epoxy package body
    const bodyGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    bodyGrad.addColorStop(0, '#131d26');
    bodyGrad.addColorStop(1, '#091017');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, x, y, w, h, 5);
    ctx.fill();
    ctx.stroke();

    // Inner chamfer outline
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);

    // Pin 1 index dot
    ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.beginPath();
    ctx.arc(x + 14, y + 14, 3, 0, Math.PI * 2);
    ctx.fill();

    // Silkscreen text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.fillText(label, x + w / 2, y + h / 2 - (sublabel ? 7 : 0));

    if (sublabel) {
      ctx.font = '500 9.5px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.fillText(sublabel, x + w / 2, y + h / 2 + 10);
    }
    ctx.restore();
  }

  private tracePath(ctx: CanvasRenderingContext2D, lane: LaneDefinition): void {
    if (lane.points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(lane.points[0].x, lane.points[0].y);
    for (let i = 1; i < lane.points.length; i++) {
      ctx.lineTo(lane.points[i].x, lane.points[i].y);
    }
  }

  private drawBusChannel(ctx: CanvasRenderingContext2D, lane: LaneDefinition): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer glow aura
    this.tracePath(ctx, lane);
    ctx.strokeStyle = lane.color;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 42;
    ctx.stroke();

    // Dark bus channel trench
    ctx.globalAlpha = 1;
    this.tracePath(ctx, lane);
    ctx.strokeStyle = '#08151d';
    ctx.lineWidth = 34;
    ctx.stroke();

    // Copper edge rails
    this.tracePath(ctx, lane);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 30;
    ctx.stroke();

    this.tracePath(ctx, lane);
    ctx.strokeStyle = '#0a1b24';
    ctx.lineWidth = 26;
    ctx.stroke();

    ctx.restore();
  }

  private drawBusInnerTraces(ctx: CanvasRenderingContext2D, lane: LaneDefinition): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Parallel differential copper lines
    this.tracePath(ctx, lane);
    ctx.strokeStyle = lane.color;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 10;
    ctx.stroke();

    this.tracePath(ctx, lane);
    ctx.strokeStyle = '#0a1b24';
    ctx.globalAlpha = 1;
    ctx.lineWidth = 6;
    ctx.stroke();

    this.tracePath(ctx, lane);
    ctx.strokeStyle = lane.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle directional chevrons every ~120px
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = lane.color;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < lane.points.length - 1; i++) {
      const a = lane.points[i];
      const b = lane.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const count = Math.floor(len / 115);
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1);
        const cx = a.x + (b.x - a.x) * t;
        const cy = a.y + (b.y - a.y) * t;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-4, -5);
        ctx.lineTo(3, 0);
        ctx.lineTo(-4, 5);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawEntryConnector(ctx: CanvasRenderingContext2D, lane: LaneDefinition): void {
    if (lane.points.length === 0) return;
    const p = lane.points[0];
    ctx.save();

    // Edge connector metallic shroud
    ctx.fillStyle = '#182430';
    ctx.strokeStyle = lane.color;
    ctx.lineWidth = 2;
    this.roundRect(ctx, p.x - 32, p.y - 22, 42, 44, 4);
    ctx.fill();
    ctx.stroke();

    // Gold contact fingers
    ctx.fillStyle = '#eab308';
    for (let i = -14; i <= 14; i += 7) {
      ctx.fillRect(p.x - 28, p.y + i - 1.5, 16, 3);
    }

    // Silkscreen port label
    ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = lane.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(lane.entryLabel, p.x - 24, p.y - 26);
    ctx.restore();
  }

  private drawCpuSocketFrame(ctx: CanvasRenderingContext2D, map: MapDefinition): void {
    const { x, y } = map.cpuPos;
    const size = 78;
    const half = size / 2;

    ctx.save();
    // Perimeter gold socket pins
    ctx.fillStyle = '#d4a13e';
    for (let offset = -28; offset <= 28; offset += 8) {
      ctx.fillRect(x + offset - 2, y - half - 7, 4, 8);
      ctx.fillRect(x + offset - 2, y + half - 1, 4, 8);
      ctx.fillRect(x - half - 7, y + offset - 2, 8, 4);
      ctx.fillRect(x + half - 1, y + offset - 2, 8, 4);
    }

    // Socket retention frame
    ctx.fillStyle = '#0f1b24';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, x - half, y - half, size, size, 8);
    ctx.fill();
    ctx.stroke();

    // Silkscreen label above socket
    ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`U1 // ${map.cpuLabel}`, x, y - half - 10);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
