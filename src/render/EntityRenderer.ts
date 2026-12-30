import { ENEMIES_BY_ID } from '../data/enemies';
import { PAD_MODIFIERS_BY_ID } from '../data/padModifiers';
import { getTowerTierStats, TOWERS_BY_ID } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import { isEnemyTargetable } from '../engine/CombatSystem';
import { sampleLane } from '../engine/PathUtils';
import type { EnemyInstance, PadDefinition, TowerInstance, TowerTypeId } from '../types/game';

export class EntityRenderer {
  public drawDataBusPulses(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    const bossActive = engine.enemies.some((e) => e.isBoss);
    const lowIntegrity = engine.integrity / Math.max(1, engine.maxIntegrity) <= 0.35;

    ctx.save();
    for (const lane of engine.compiledLanes) {
      const pulseColor = bossActive || lowIntegrity ? '#f43f5e' : lane.color;
      const spacing = 190;
      const speed = bossActive ? 140 : 95;
      const offset = (time * speed) % spacing;

      for (let d = offset; d < lane.totalLength; d += spacing) {
        const s = sampleLane(lane, d);
        ctx.save();
        ctx.translate(s.pos.x, s.pos.y);
        ctx.rotate(s.angle);
        const grad = ctx.createLinearGradient(-16, 0, 10, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, pulseColor);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(8, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  public drawNextWaveIndicators(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    const preview = engine.getNextWavePreview();
    if (!preview) return;
    const pulse = 0.55 + 0.45 * Math.sin(time * 5.2);

    ctx.save();
    for (const laneIdx of preview.activeLanes) {
      const lane = engine.compiledLanes[laneIdx];
      if (!lane) continue;
      const sample = sampleLane(lane, 34);
      ctx.save();
      ctx.translate(sample.pos.x, sample.pos.y);
      ctx.rotate(sample.angle);
      ctx.globalAlpha = 0.35 + pulse * 0.55;
      ctx.strokeStyle = preview.items.some((i) => i.isBoss) ? '#f43f5e' : '#facc15';
      ctx.lineWidth = 2.5;
      for (const ox of [-6, 4]) {
        ctx.beginPath();
        ctx.moveTo(ox - 6, -8);
        ctx.lineTo(ox + 2, 0);
        ctx.lineTo(ox - 6, 8);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  public drawCpuCore(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    const { x, y } = engine.map.cpuPos;
    const ratio = engine.integrity / Math.max(1, engine.maxIntegrity);
    const coreColor = ratio > 0.55 ? '#22d3ee' : ratio > 0.25 ? '#f59e0b' : '#f43f5e';
    const pulse = 0.6 + 0.4 * Math.sin(time * (ratio <= 0.25 ? 8 : 3));

    ctx.save();
    // Heat-spreader inner die
    const grad = ctx.createRadialGradient(x, y, 4, x, y, 36);
    grad.addColorStop(0, coreColor);
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.9)');
    grad.addColorStop(1, '#09131c');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.25 + pulse * 0.25;
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, Math.PI * 2);
    ctx.fill();

    // Rotating core circuit ring
    ctx.globalAlpha = 0.9;
    ctx.translate(x, y);
    ctx.rotate(time * 0.6);
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-time * 0.6);

    // Center integrity percent
    ctx.font = '700 13px "JetBrains Mono", Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(ratio * 100)}%`, 0, 1);
    ctx.restore();
  }

  public drawPads(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    hoveredPad: PadDefinition | null,
    buildTowerId: TowerTypeId | null,
    time: number,
    highlightedPadIds: string[] = [],
    armedUnlockPadId: string | null = null
  ): void {
    const occupied = new Set(engine.towers.map((t) => t.padId));
    const highlighted = new Set(highlightedPadIds);
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
    const nextUnlockCost = engine.getNextPadUnlockCost();
    const canAffordUnlock = engine.clk >= nextUnlockCost;

    for (const pad of engine.map.pads) {
      if (occupied.has(pad.id)) continue;

      if (engine.isPadDisabled(pad.id)) {
        ctx.save();
        ctx.translate(pad.x, pad.y);
        this.octPath(ctx, 21);
        ctx.fillStyle = 'rgba(28, 9, 14, 0.9)';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Shorted circuit X
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();

        ctx.font = '700 8px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = 'rgba(253, 164, 175, 0.75)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('SHORT', 0, 11);
        ctx.restore();
        continue;
      }

      if (engine.isPadLocked(pad.id)) {
        const isHovered = hoveredPad?.id === pad.id;
        const isArmed = armedUnlockPadId === pad.id;
        const padModId = engine.getPadModifier(pad.id);
        const padMod = padModId ? PAD_MODIFIERS_BY_ID[padModId] : undefined;

        ctx.save();
        ctx.translate(pad.x, pad.y);

        // Armed confirm halo or subtle overclock trait indicator ring
        if (isArmed) {
          ctx.beginPath();
          ctx.arc(0, 0, 26 + pulse * 5, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.45})`;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        } else if (padMod) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, 24.5, 0, Math.PI * 2);
          ctx.strokeStyle = padMod.color;
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Sealed octagonal IC shield cover
        this.octPath(ctx, 21);
        ctx.fillStyle = isArmed
          ? 'rgba(42, 34, 12, 0.94)'
          : isHovered
            ? 'rgba(28, 38, 52, 0.92)'
            : 'rgba(11, 18, 28, 0.92)';
        ctx.fill();

        ctx.lineWidth = isArmed ? 2.4 : isHovered ? 2.0 : 1.5;
        ctx.strokeStyle = isArmed
          ? '#facc15'
          : padMod
            ? padMod.color
            : canAffordUnlock
              ? 'rgba(250, 204, 21, 0.58)'
              : 'rgba(100, 116, 139, 0.5)';
        ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp vector padlock emblem
        const lockColor = isArmed
          ? '#facc15'
          : canAffordUnlock
            ? '#fbbf24'
            : '#94a3b8';
        ctx.strokeStyle = lockColor;
        ctx.fillStyle = lockColor;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, -4, 4.5, Math.PI, 0);
        ctx.stroke();
        ctx.fillRect(-6, -4, 12, 9);
        ctx.fillStyle = '#0b121c';
        ctx.beginPath();
        ctx.arc(0, 0.5, 1.7, 0, Math.PI * 2);
        ctx.fill();

        // If this sealed socket also holds an Overclocked +20% trait, show it above the pad!
        if (padMod) {
          const tagW = 48;
          const tagH = 12;
          const tagY = -36;
          ctx.fillStyle = 'rgba(4, 10, 18, 0.92)';
          ctx.fillRect(-tagW / 2, tagY, tagW, tagH);
          ctx.strokeStyle = padMod.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(-tagW / 2, tagY, tagW, tagH);
          ctx.font = '700 8px "JetBrains Mono", Consolas, monospace';
          ctx.fillStyle = padMod.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(padMod.shortTag, 0, tagY + tagH / 2 + 0.5);
        }

        // Unlock CLK price pill underneath pad
        const costTag = isArmed ? `TAP ⚡${nextUnlockCost}` : `⚡${nextUnlockCost}`;
        const pillW = isArmed ? 54 : 38;
        const pillH = 13;
        const pillY = 23;
        ctx.fillStyle = isArmed ? 'rgba(66, 48, 8, 0.96)' : 'rgba(6, 12, 20, 0.92)';
        ctx.fillRect(-pillW / 2, pillY, pillW, pillH);
        ctx.strokeStyle = isArmed
          ? '#facc15'
          : canAffordUnlock
            ? 'rgba(250, 204, 21, 0.65)'
            : 'rgba(100, 116, 139, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-pillW / 2, pillY, pillW, pillH);
        ctx.font = '700 8px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = isArmed ? '#fef08a' : canAffordUnlock ? '#facc15' : '#94a3b8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(costTag, 0, pillY + pillH / 2 + 0.5);

        ctx.restore();
        continue;
      }

      const isHovered = hoveredPad?.id === pad.id;
      const isTutorialTarget = highlighted.has(pad.id);
      const padModId = engine.getPadModifier(pad.id);
      const padMod = padModId ? PAD_MODIFIERS_BY_ID[padModId] : undefined;
      const buildAccent = buildTowerId ? TOWERS_BY_ID[buildTowerId].accentColor : '#eab308';

      ctx.save();
      ctx.translate(pad.x, pad.y);

      if (padMod) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 24.5 + pulse * 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = padMod.color;
        ctx.globalAlpha = 0.32 + pulse * 0.35;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      if (isTutorialTarget) {
        ctx.beginPath();
        ctx.arc(0, 0, 26 + pulse * 8, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(52, 211, 153, ${0.45 + pulse * 0.5})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      // Octagonal SMD mounting pad
      this.octPath(ctx, 21);
      ctx.fillStyle = isHovered
        ? 'rgba(34, 211, 238, 0.18)'
        : isTutorialTarget
          ? 'rgba(16, 185, 129, 0.22)'
          : padMod
            ? 'rgba(14, 28, 42, 0.92)'
            : 'rgba(12, 24, 34, 0.85)';
      ctx.fill();

      ctx.lineWidth = isHovered || isTutorialTarget || padMod ? 2.2 : buildTowerId ? 1.8 : 1.4;
      ctx.strokeStyle = isHovered
        ? buildAccent
        : isTutorialTarget
          ? '#34d399'
          : padMod
            ? padMod.color
            : buildTowerId
              ? `rgba(250, 204, 21, ${0.45 + pulse * 0.45})`
              : 'rgba(217, 169, 78, 0.55)';
      ctx.stroke();

      // Inner gold solder ring (or overclocked trait ring)
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.strokeStyle = isHovered ? buildAccent : padMod ? padMod.color : 'rgba(217, 169, 78, 0.35)';
      ctx.globalAlpha = padMod && !isHovered ? 0.65 : 1;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Crosshair solder points
      ctx.fillStyle = padMod ? padMod.color : 'rgba(250, 204, 21, 0.45)';
      ctx.fillRect(-2, -16, 4, 3);
      ctx.fillRect(-2, 13, 4, 3);
      ctx.fillRect(-16, -2, 3, 4);
      ctx.fillRect(13, -2, 3, 4);

      // Pad silkscreen label
      ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = isHovered ? '#f8fafc' : padMod ? '#f8fafc' : 'rgba(226, 232, 240, 0.5)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad.label, 0, 0.5);

      // Overclocked socket bonus tag underneath pad
      if (padMod) {
        const tagW = 48;
        const tagH = 13;
        const tagY = 23;
        ctx.fillStyle = 'rgba(4, 10, 18, 0.92)';
        ctx.fillRect(-tagW / 2, tagY, tagW, tagH);
        ctx.strokeStyle = padMod.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(-tagW / 2, tagY, tagW, tagH);
        ctx.font = '700 8px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = padMod.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(padMod.shortTag, 0, tagY + tagH / 2 + 0.5);
      }

      ctx.restore();
    }
  }

  public drawOverclockLinks(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    const relays = engine.towers.filter((t) => t.typeId === 'overclock' && t.jammedTimer <= 0);
    if (relays.length === 0) return;

    ctx.save();
    for (const tower of engine.towers) {
      if (tower.buffedByIds.length === 0) continue;
      for (const relayId of tower.buffedByIds) {
        const relay = relays.find((r) => r.id === relayId);
        if (!relay) continue;

        ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -time * 28;
        ctx.beginPath();
        ctx.moveTo(relay.pos.x, relay.pos.y);
        ctx.lineTo(tower.pos.x, tower.pos.y);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  public drawTowers(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    selectedTowerId: string | null,
    time: number
  ): void {
    for (const tower of engine.towers) {
      const padModId = engine.getPadModifier(tower.padId);
      const padModColor = padModId ? PAD_MODIFIERS_BY_ID[padModId].color : undefined;
      this.drawSingleTower(
        ctx,
        tower,
        tower.id === selectedTowerId,
        engine.isGlobalOverclockActive(),
        time,
        padModColor
      );
    }
  }

  public drawGhostTower(
    ctx: CanvasRenderingContext2D,
    typeId: TowerTypeId,
    x: number,
    y: number,
    canAfford: boolean,
    rangeMult = 1
  ): void {
    const def = TOWERS_BY_ID[typeId];
    const stats = def.tier1;
    ctx.save();
    // Range preview
    ctx.beginPath();
    ctx.arc(x, y, stats.range * rangeMult, 0, Math.PI * 2);
    ctx.fillStyle = canAfford ? 'rgba(34, 211, 238, 0.08)' : 'rgba(244, 63, 94, 0.08)';
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = canAfford ? def.accentColor : '#f43f5e';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = canAfford ? 0.78 : 0.4;
    const dummy: TowerInstance = {
      id: 'ghost',
      typeId,
      padId: 'ghost',
      pos: { x, y },
      tier: 1,
      priority: 'first',
      totalInvested: stats.cost,
      cooldown: 0,
      angle: 0,
      recoil: 0,
      jammedTimer: 0,
      kills: 0,
      totalDamage: 0,
      effectiveFireRateMult: 1,
      effectiveRangeMult: 1,
      effectiveBountyMult: 1,
      buffedByIds: [],
    };
    this.drawSingleTower(ctx, dummy, false, false, 0);
    ctx.restore();
  }

  private drawSingleTower(
    ctx: CanvasRenderingContext2D,
    tower: TowerInstance,
    selected: boolean,
    globalOverclock: boolean,
    time: number,
    padModColor?: string
  ): void {
    const def = TOWERS_BY_ID[tower.typeId];
    const accent = def.accentColor;
    const { x, y } = tower.pos;
    const isBuffed = tower.buffedByIds.length > 0 || globalOverclock;

    ctx.save();
    ctx.translate(x, y);

    // Overclocked Socket Pad persistent indicator ring
    if (padModColor) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 25.5, 0, Math.PI * 2);
      ctx.strokeStyle = padModColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = padModColor;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(18, -22);
      ctx.lineTo(22, -18);
      ctx.lineTo(18, -14);
      ctx.lineTo(14, -18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Selection or overclock aura halo
    if (selected) {
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (isBuffed && tower.typeId !== 'overclock') {
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Common PCB IC base chassis
    this.octPath(ctx, 21);
    ctx.fillStyle = '#0c1923';
    ctx.fill();
    ctx.lineWidth = tower.tier === 3 ? 2.4 : 1.7;
    ctx.strokeStyle = tower.jammedTimer > 0 ? '#f43f5e' : accent;
    ctx.stroke();

    // Inner tier accent ring
    if (tower.tier >= 2) {
      this.octPath(ctx, 16.5);
      ctx.strokeStyle = tower.tier === 3 && tower.branch === 'B' ? '#f8fafc' : accent;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Tower-specific procedural weapon geometry
    const recoilOffset = tower.recoil * 4;
    switch (tower.typeId) {
      case 'firewall': {
        ctx.save();
        ctx.rotate(tower.angle);
        ctx.fillStyle = '#152a38';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (tower.tier === 3 && tower.branch === 'A') {
          // Triple Gatling barrels
          ctx.fillStyle = accent;
          ctx.fillRect(6 - recoilOffset, -6.5, 16, 2.8);
          ctx.fillRect(8 - recoilOffset, -1.4, 17, 2.8);
          ctx.fillRect(6 - recoilOffset, 3.7, 16, 2.8);
        } else if (tower.tier === 3 && tower.branch === 'B') {
          // Railgun twin long rails
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(4 - recoilOffset, -5.5, 22, 3);
          ctx.fillRect(4 - recoilOffset, 2.5, 22, 3);
          ctx.fillStyle = accent;
          ctx.fillRect(6 - recoilOffset, -1.5, 18, 3);
        } else {
          // Standard / v2 twin pulse cannons
          ctx.fillStyle = accent;
          ctx.fillRect(5 - recoilOffset, -4.5, 14 + tower.tier * 2, 3);
          ctx.fillRect(5 - recoilOffset, 1.5, 14 + tower.tier * 2, 3);
        }
        ctx.restore();
        break;
      }

      case 'quarantine': {
        ctx.save();
        ctx.rotate(time * (tower.tier === 3 ? 1.8 : 1.0));
        const ringColor = tower.tier === 3 && tower.branch === 'B' ? '#34d399' : accent;
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11 + tower.recoil * 2, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillStyle = ringColor;
          ctx.fillRect(9, -2, 6, 4);
        }
        ctx.restore();
        ctx.fillStyle = '#e0e7ff';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'capacitor': {
        const coils = tower.tier === 3 && tower.branch === 'A' ? 4 : tower.tier >= 2 ? 3 : 2;
        ctx.save();
        ctx.rotate(time * 2.2);
        for (let i = 0; i < coils; i++) {
          const a = (i * Math.PI * 2) / coils;
          const cx = Math.cos(a) * 10;
          const cy = Math.sin(a) * 10;
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f5d0fe';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'mortar': {
        ctx.save();
        ctx.rotate(tower.angle);
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -9, 20, 18);
        ctx.strokeRect(-10, -9, 20, 18);
        // Wide mortar muzzle
        ctx.fillStyle = tower.tier === 3 && tower.branch === 'A' ? '#ef4444' : accent;
        ctx.fillRect(2 - recoilOffset, -6, 15, 12);
        ctx.fillStyle = '#090d16';
        ctx.fillRect(11 - recoilOffset, -4, 5, 8);
        ctx.restore();
        break;
      }

      case 'scanner': {
        // Subtle sweep radar beam
        ctx.save();
        ctx.rotate(time * 1.4);
        const sweepGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 20);
        sweepGrad.addColorStop(0, 'rgba(52, 211, 153, 0.35)');
        sweepGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
        ctx.fillStyle = sweepGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 20, -0.35, 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.rotate(tower.angle);
        // Sniper rail optic
        ctx.fillStyle = '#0f2922';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-10, -8);
        ctx.lineTo(8, -5);
        ctx.lineTo(8, 5);
        ctx.lineTo(-10, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = tower.tier === 3 && tower.branch === 'A' ? '#facc15' : accent;
        ctx.fillRect(6 - recoilOffset, -2, 18, 4);
        ctx.restore();
        break;
      }

      case 'overclock': {
        ctx.save();
        ctx.rotate(time * (tower.tier === 3 && tower.branch === 'A' ? 3.5 : 1.6));
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        this.hexPath(ctx, 12);
        ctx.stroke();
        ctx.rotate(-time * 3.2);
        ctx.fillStyle = tower.tier === 3 && tower.branch === 'B' ? '#34d399' : '#fef08a';
        this.hexPath(ctx, 6);
        ctx.fill();
        ctx.restore();
        break;
      }
    }

    // Tier indicator pips along bottom edge
    const pipCount = tower.tier;
    for (let i = 0; i < pipCount; i++) {
      const px = (i - (pipCount - 1) / 2) * 6;
      ctx.fillStyle = tower.tier === 3 ? (tower.branch === 'B' ? '#38bdf8' : '#facc15') : '#e2e8f0';
      ctx.beginPath();
      ctx.arc(px, 15.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jammed EMP visual overlay
    if (tower.jammedTimer > 0) {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -12);
      ctx.lineTo(12, 12);
      ctx.moveTo(12, -12);
      ctx.lineTo(-12, 12);
      ctx.stroke();
    }

    ctx.restore();
  }

  public drawEnemies(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    // Draw non-bosses first, bosses on top
    const sorted = [...engine.enemies].sort((a, b) => Number(a.isBoss) - Number(b.isBoss));
    for (const enemy of sorted) {
      if (enemy.hp <= 0) continue;
      this.drawSingleEnemy(ctx, enemy, time);
    }
  }

  private drawSingleEnemy(ctx: CanvasRenderingContext2D, enemy: EnemyInstance, time: number): void {
    const def = ENEMIES_BY_ID[enemy.typeId];
    const { x, y } = enemy.pos;
    const r = enemy.isMiniBoss ? Math.round(def.radius * 1.28) : def.radius;
    const targetable = isEnemyTargetable(enemy);

    ctx.save();
    ctx.translate(x, y);

    // Mini-boss golden perimeter halo
    if (enemy.isMiniBoss) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Stealthed enemies fade down with subtle glitch flicker
    if (!targetable) {
      ctx.globalAlpha = 0.24 + 0.08 * Math.sin(time * 22);
    }

    // Glow halo
    ctx.fillStyle = def.glowColor;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Main silhouette oriented along travel direction
    ctx.save();
    ctx.rotate(enemy.angle);
    const fill = enemy.hitFlash > 0 ? '#ffffff' : def.color;
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.6;

    switch (enemy.typeId) {
      case 'adware': {
        // Sharp blinking chevron
        ctx.beginPath();
        ctx.moveTo(r + 2, 0);
        ctx.lineTo(-r, -r * 0.85);
        ctx.lineTo(-r * 0.45, 0);
        ctx.lineTo(-r, r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'worm': {
        // 3 articulated undulating segments
        for (let s = 2; s >= 0; s--) {
          const sx = -s * 8;
          const sy = s === 0 ? 0 : Math.sin(time * 12 + s * 1.6) * 3;
          ctx.beginPath();
          ctx.arc(sx, sy, r * (1 - s * 0.16), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'spyware': {
        // Sleek elongated diamond
        ctx.beginPath();
        ctx.moveTo(r * 1.35, 0);
        ctx.lineTo(0, -r * 0.78);
        ctx.lineTo(-r * 1.2, 0);
        ctx.lineTo(0, r * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'trojan': {
        // Heavy armored hexagon with internal hazard bar
        this.hexPath(ctx, r);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.35);
        ctx.lineTo(r * 0.5, -r * 0.35);
        ctx.moveTo(-r * 0.5, r * 0.35);
        ctx.lineTo(r * 0.5, r * 0.35);
        ctx.stroke();
        break;
      }

      case 'ransomware': {
        // Crimson armored octagon + padlock emblem
        this.octPath(ctx, r);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(-enemy.angle);
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 2;
        ctx.strokeRect(-5, -2, 10, 8);
        ctx.beginPath();
        ctx.arc(0, -2, 3.8, Math.PI, 0);
        ctx.stroke();
        break;
      }

      case 'rootkit': {
        // Glitching violet phantom wedge
        ctx.beginPath();
        ctx.moveTo(r * 1.2, 0);
        ctx.lineTo(-r * 0.9, -r * 0.95);
        ctx.lineTo(-r * 0.3, 0);
        ctx.lineTo(-r * 0.9, r * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        break;
      }

      case 'polymorph': {
        // Rotating dual-layer prism
        ctx.rotate(time * 2.5);
        ctx.beginPath();
        ctx.rect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
        break;
      }

      case 'ddos': {
        // Tiny aggressive shard
        ctx.beginPath();
        ctx.moveTo(r + 2, 0);
        ctx.lineTo(-r, -r * 0.7);
        ctx.lineTo(-r, r * 0.7);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'boss_stux': {
        // Multi-segment dreadnought worm
        for (let s = 3; s >= 0; s--) {
          const sx = -s * 14;
          const sy = s === 0 ? 0 : Math.sin(time * 6 + s * 1.4) * 5;
          const sr = r * (1 - s * 0.14);
          this.hexPathAt(ctx, sx, sy, sr);
          ctx.fillStyle = s === 0 ? fill : '#15803d';
          ctx.fill();
          ctx.strokeStyle = '#bbf7d0';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(4, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'boss_crypto': {
        ctx.rotate(time * 0.7);
        this.octPath(ctx, r);
        ctx.fill();
        ctx.strokeStyle = '#fecdd3';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        this.octPath(ctx, r * 0.62);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.rotate(-time * 0.7 - enemy.angle);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-7, -2, 14, 11);
        ctx.beginPath();
        ctx.arc(0, -2, 5.5, Math.PI, 0);
        ctx.stroke();
        break;
      }

      case 'boss_hydra': {
        ctx.rotate(time * 1.6);
        this.hexPath(ctx, r);
        ctx.fill();
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 - time * 3;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5), 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }
    ctx.restore();

    // Shield hex ring
    if (enemy.shield > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Status overlays
    if (enemy.slowTimer > 0) {
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (enemy.vulnTimer > 0) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r - 5, 0);
      ctx.lineTo(-r - 1, 0);
      ctx.moveTo(r + 1, 0);
      ctx.lineTo(r + 5, 0);
      ctx.moveTo(0, -r - 5);
      ctx.lineTo(0, -r - 1);
      ctx.moveTo(0, r + 1);
      ctx.lineTo(0, r + 5);
      ctx.stroke();
    }
    if (enemy.stealthed && enemy.revealedTimer > 0) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-r - 3, -r - 3, (r + 3) * 2, (r + 3) * 2);
    }
    if (enemy.stunTimer > 0) {
      ctx.fillStyle = '#facc15';
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡', 0, -r - 10);
    }

    // Health & Shield bars (always shown for bosses, mini-bosses, or damaged units)
    if (enemy.isBoss || enemy.isMiniBoss || enemy.hp < enemy.maxHp || enemy.shield < enemy.maxShield) {
      ctx.globalAlpha = 1;
      const bw = enemy.isBoss ? 54 : enemy.isMiniBoss ? 42 : Math.max(24, r * 2.1);
      const bh = enemy.isBoss ? 6 : enemy.isMiniBoss ? 5 : 4;
      const by = -r - (enemy.isBoss ? 16 : enemy.isMiniBoss ? 14 : 10);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, bh + 2);

      const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);
      ctx.fillStyle =
        enemy.isBoss
          ? '#f43f5e'
          : enemy.isMiniBoss
            ? '#facc15'
            : hpRatio > 0.5
              ? '#22c55e'
              : hpRatio > 0.25
                ? '#f59e0b'
                : '#ef4444';
      ctx.fillRect(-bw / 2, by, bw * hpRatio, bh);

      if (enemy.maxShield > 0 && enemy.shield > 0) {
        const shRatio = Math.max(0, enemy.shield / enemy.maxShield);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-bw / 2, by - 3.5, bw * shRatio, 2.5);
      }
    }

    ctx.restore();
  }

  public drawRangeOverlay(ctx: CanvasRenderingContext2D, tower: TowerInstance): void {
    const stats = getTowerTierStats(tower.typeId, tower.tier, tower.branch);
    const def = TOWERS_BY_ID[tower.typeId];
    const effRange = stats.range * tower.effectiveRangeMult;

    ctx.save();
    ctx.beginPath();
    ctx.arc(tower.pos.x, tower.pos.y, effRange, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.07)';
    ctx.fill();
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = def.accentColor;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private octPath(ctx: CanvasRenderingContext2D, r: number): void {
    const k = r * 0.42;
    ctx.beginPath();
    ctx.moveTo(-k, -r);
    ctx.lineTo(k, -r);
    ctx.lineTo(r, -k);
    ctx.lineTo(r, k);
    ctx.lineTo(k, r);
    ctx.lineTo(-k, r);
    ctx.lineTo(-r, k);
    ctx.lineTo(-r, -k);
    ctx.closePath();
  }

  private hexPath(ctx: CanvasRenderingContext2D, r: number): void {
    this.hexPathAt(ctx, 0, 0, r);
  }

  private hexPathAt(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
