import { ABILITIES_BY_ID } from '../data/abilities';
import { TOWERS_BY_ID } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../types/game';
import type { AbilityId, PadDefinition, TowerTypeId, Vec2 } from '../types/game';
import { EffectsRenderer } from './EffectsRenderer';
import { EntityRenderer } from './EntityRenderer';
import { PcbRenderer } from './PcbRenderer';
import { ViewportCamera } from './ViewportCamera';

export interface RenderUIState {
  selectedTowerId: string | null;
  buildTowerId: TowerTypeId | null;
  targetingAbilityId: AbilityId | null;
  hoveredPad: PadDefinition | null;
  pointerBoardPos: Vec2 | null;
  highlightedPadIds?: string[];
  armedUnlockPadId?: string | null;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pcbRenderer = new PcbRenderer();
  private entityRenderer = new EntityRenderer();
  public effects = new EffectsRenderer();

  private camera = new ViewportCamera();
  private dpr = 1;
  private animTime = 0;
  private isCoarsePointer = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const cssW = Math.max(240, rect.width);
    const cssH = Math.max(160, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    this.camera.setViewport(cssW, cssH);
  }

  public getZoom(): number {
    return this.camera.zoom;
  }

  public resetCamera(): void {
    this.camera.reset();
  }

  public panBy(dx: number, dy: number): void {
    this.camera.panBy(dx, dy);
  }

  public zoomAtClientPoint(targetZoom: number, clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.camera.zoomAtLocalPoint(targetZoom, clientX - rect.left, clientY - rect.top);
  }

  public clientToBoard(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return this.camera.localToBoard(clientX - rect.left, clientY - rect.top);
  }

  public render(engine: GameEngine, ui: RenderUIState, frameDt: number): void {
    if (!engine.paused) {
      this.animTime += frameDt * (engine.phase === 'playing' ? engine.speed : 1);
      this.effects.update(frameDt * (engine.phase === 'playing' ? engine.speed : 1));
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Clear letterbox background
    const cssW = this.canvas.width / this.dpr;
    const cssH = this.canvas.height / this.dpr;
    ctx.fillStyle = '#03070b';
    ctx.fillRect(0, 0, cssW, cssH);

    // Transform into 1200x720 board space with optional impact shake & pinch-zoom camera
    const shakeX = this.effects.shakeIntensity > 0 ? (Math.random() - 0.5) * this.effects.shakeIntensity : 0;
    const shakeY = this.effects.shakeIntensity > 0 ? (Math.random() - 0.5) * this.effects.shakeIntensity : 0;
    const offset = this.camera.getOffset();
    const effScale = this.camera.getEffectiveScale();
    ctx.translate(offset.x + shakeX, offset.y + shakeY);
    ctx.scale(effScale, effScale);

    // Clip cleanly to PCB bounds
    ctx.beginPath();
    ctx.rect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    ctx.clip();

    // 1. Static cached motherboard substrate + traces + chips
    const pcbCanvas = this.pcbRenderer.getBoardCanvas(engine.map, this.dpr);
    ctx.drawImage(pcbCanvas, 0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // 2. Animated bus data pulses & upcoming lane arrows
    this.entityRenderer.drawDataBusPulses(ctx, engine, this.animTime);
    this.entityRenderer.drawNextWaveIndicators(ctx, engine, this.animTime);

    // 3. Active ground hazards (Thermal Purge burn / Quarantine Sandbox)
    this.effects.drawHazards(ctx, engine, this.animTime);

    // 4. CPU Core animated heart
    this.entityRenderer.drawCpuCore(ctx, engine, this.animTime);

    // 5. Unoccupied SMD socket pads
    this.entityRenderer.drawPads(
      ctx,
      engine,
      ui.hoveredPad,
      ui.buildTowerId,
      this.animTime,
      ui.highlightedPadIds ?? [],
      ui.armedUnlockPadId ?? null
    );

    // 6. Selected tower range ring (under towers)
    if (ui.selectedTowerId) {
      const sel = engine.getTowerById(ui.selectedTowerId);
      if (sel) this.entityRenderer.drawRangeOverlay(ctx, sel);
    }

    // 7. Overclock relay links & active towers
    this.entityRenderer.drawOverclockLinks(ctx, engine, this.animTime);
    this.entityRenderer.drawTowers(ctx, engine, ui.selectedTowerId, this.animTime);

    // 8. Build ghost preview on hovered pad
    if (
      ui.buildTowerId &&
      ui.hoveredPad &&
      !engine.getTowerAtPad(ui.hoveredPad.id) &&
      !engine.isPadDisabled(ui.hoveredPad.id) &&
      !engine.isPadLocked(ui.hoveredPad.id)
    ) {
      const cost = TOWERS_BY_ID[ui.buildTowerId].tier1.cost;
      const rangeMult = engine.getPadModifier(ui.hoveredPad.id) === 'range' ? 1.2 : 1.0;
      this.entityRenderer.drawGhostTower(
        ctx,
        ui.buildTowerId,
        ui.hoveredPad.x,
        ui.hoveredPad.y,
        engine.clk >= cost,
        rangeMult
      );
    }

    // 9. Malware & bosses
    this.entityRenderer.drawEnemies(ctx, engine, this.animTime);

    // 10. Projectiles, beams, arcs, explosions, particles & floating text
    this.effects.drawProjectiles(ctx, engine);
    this.effects.drawOverlays(ctx);

    // 11. Active ability targeting reticle
    if (ui.targetingAbilityId && ui.pointerBoardPos) {
      this.drawAbilityReticle(ctx, ui.targetingAbilityId, ui.pointerBoardPos, this.animTime);
    }

    // 12. Global Turbo Overclock visual border glow
    if (engine.isGlobalOverclockActive()) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, BOARD_WIDTH - 6, BOARD_HEIGHT - 6);
    }

    // 13. Pause veil
    if (engine.paused && engine.phase === 'playing') {
      ctx.fillStyle = 'rgba(2, 6, 14, 0.45)';
      ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
      ctx.font = '700 28px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        this.isCoarsePointer ? 'EXECUTION PAUSED // TAP ▶ TO RESUME' : 'EXECUTION PAUSED // [SPACE] TO RESUME',
        BOARD_WIDTH / 2,
        BOARD_HEIGHT / 2
      );
    }

    ctx.restore();
  }

  private drawAbilityReticle(
    ctx: CanvasRenderingContext2D,
    abilityId: AbilityId,
    pos: Vec2,
    time: number
  ): void {
    const def = ABILITIES_BY_ID[abilityId];
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.beginPath();
    ctx.arc(0, 0, def.radius, 0, Math.PI * 2);
    ctx.fillStyle = abilityId === 'purge' ? 'rgba(244, 63, 94, 0.14)' : 'rgba(56, 189, 248, 0.14)';
    ctx.fill();

    ctx.strokeStyle = def.accentColor;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -time * 40;
    ctx.stroke();
    ctx.setLineDash([]);

    // Center crosshair
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 14);
    ctx.stroke();

    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = def.accentColor;
    ctx.textAlign = 'center';
    ctx.fillText(`${def.code} · ⚡${def.clkCost}`, 0, -def.radius - 10);
    ctx.restore();
  }
}
