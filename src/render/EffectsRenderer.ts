import type { GameEngine } from '../engine/GameEngine';
import type { GameEvent, Vec2 } from '../types/game';

interface BeamEffect {
  from: Vec2;
  to: Vec2;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

interface ArcEffect {
  points: Vec2[];
  color: string;
  life: number;
  maxLife: number;
}

interface RingEffect {
  pos: Vec2;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  square: boolean;
}

interface FloatingLabel {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 280;

export class EffectsRenderer {
  private beams: BeamEffect[] = [];
  private arcs: ArcEffect[] = [];
  private rings: RingEffect[] = [];
  private particles: Particle[] = [];
  private labels: FloatingLabel[] = [];
  public shakeIntensity = 0;

  public clear(): void {
    this.beams = [];
    this.arcs = [];
    this.rings = [];
    this.particles = [];
    this.labels = [];
    this.shakeIntensity = 0;
  }

  public handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'shotFired':
        if (event.isBeam) {
          this.beams.push({
            from: event.from,
            to: event.to,
            color: event.color,
            life: 0.22,
            maxLife: 0.22,
            width: event.towerType === 'scanner' ? 3.5 : 4.2,
          });
          this.spawnBurst(event.to, event.color, 6, 110);
        }
        break;

      case 'pulseWave':
        this.rings.push({
          pos: event.pos,
          maxRadius: event.radius,
          color: event.color,
          life: 0.42,
          maxLife: 0.42,
          lineWidth: 3,
        });
        break;

      case 'lightningArc':
        this.arcs.push({
          points: event.points,
          color: event.color,
          life: 0.22,
          maxLife: 0.22,
        });
        for (let i = 1; i < event.points.length; i++) {
          this.spawnBurst(event.points[i], '#e9d5ff', 4, 95);
        }
        break;

      case 'explosion':
        this.rings.push({
          pos: event.pos,
          maxRadius: event.radius,
          color: event.color,
          life: event.heavy ? 0.52 : 0.34,
          maxLife: event.heavy ? 0.52 : 0.34,
          lineWidth: event.heavy ? 4.5 : 3,
        });
        this.spawnBurst(event.pos, event.color, event.heavy ? 28 : 14, event.heavy ? 220 : 150);
        if (event.heavy) {
          this.shakeIntensity = Math.max(this.shakeIntensity, 10);
        } else {
          this.shakeIntensity = Math.max(this.shakeIntensity, 2.5);
        }
        break;

      case 'enemyKilled':
        this.spawnBurst(
          event.enemy.pos,
          event.enemy.isBoss ? '#facc15' : '#34d399',
          event.enemy.isBoss ? 42 : 10,
          event.enemy.isBoss ? 250 : 120
        );
        if (event.enemy.isBoss) {
          this.rings.push({
            pos: event.enemy.pos,
            maxRadius: 140,
            color: '#facc15',
            life: 0.6,
            maxLife: 0.6,
            lineWidth: 5,
          });
          this.shakeIntensity = Math.max(this.shakeIntensity, 12);
        }
        break;

      case 'enemySplit':
        this.rings.push({
          pos: event.pos,
          maxRadius: 42,
          color: '#fb923c',
          life: 0.3,
          maxLife: 0.3,
          lineWidth: 2.5,
        });
        break;

      case 'enemyBreached':
        this.rings.push({
          pos: event.enemy.pos,
          maxRadius: 68,
          color: '#f43f5e',
          life: 0.45,
          maxLife: 0.45,
          lineWidth: 4,
        });
        this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(14, 5 + event.damage * 1.4));
        break;

      case 'towerPlaced':
      case 'towerUpgraded':
        this.rings.push({
          pos: event.tower.pos,
          maxRadius: 46,
          color: event.type === 'towerUpgraded' ? '#facc15' : '#22d3ee',
          life: 0.36,
          maxLife: 0.36,
          lineWidth: 2.5,
        });
        this.spawnBurst(event.tower.pos, '#38bdf8', 10, 95);
        break;

      case 'padUnlocked':
        this.rings.push({
          pos: event.pos,
          maxRadius: 54,
          color: '#facc15',
          life: 0.42,
          maxLife: 0.42,
          lineWidth: 3,
        });
        this.spawnBurst(event.pos, '#22d3ee', 16, 120);
        break;

      case 'towerJammed':
        this.arcs.push({
          points: [event.from, event.tower.pos],
          color: '#f43f5e',
          life: 0.35,
          maxLife: 0.35,
        });
        this.spawnBurst(event.tower.pos, '#f43f5e', 12, 110);
        break;

      case 'floatingText':
        this.labels.push({
          x: event.pos.x,
          y: event.pos.y,
          text: event.text,
          color: event.color,
          life: 0.95,
          maxLife: 0.95,
        });
        break;
    }
  }

  private spawnBurst(pos: Vec2, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * maxSpeed;
      const maxLife = 0.25 + Math.random() * 0.38;
      this.particles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2 + Math.random() * 3,
        color,
        life: maxLife,
        maxLife,
        square: Math.random() > 0.45,
      });
    }
  }

  public update(dt: number): void {
    const step = Math.min(0.05, dt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - step * 28);

    this.beams = this.beams.filter((b) => {
      b.life -= step;
      return b.life > 0;
    });
    this.arcs = this.arcs.filter((a) => {
      a.life -= step;
      return a.life > 0;
    });
    this.rings = this.rings.filter((r) => {
      r.life -= step;
      return r.life > 0;
    });
    this.particles = this.particles.filter((p) => {
      p.life -= step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vx *= 0.94;
      p.vy *= 0.94;
      return p.life > 0;
    });
    this.labels = this.labels.filter((l) => {
      l.life -= step;
      l.y -= 28 * step;
      return l.life > 0;
    });
  }

  public drawHazards(ctx: CanvasRenderingContext2D, engine: GameEngine, time: number): void {
    for (const hz of engine.hazards) {
      const fade = Math.min(1, hz.remaining / 0.5);
      ctx.save();
      ctx.globalAlpha = fade;

      if (hz.kind === 'burn') {
        const grad = ctx.createRadialGradient(hz.pos.x, hz.pos.y, 4, hz.pos.x, hz.pos.y, hz.radius);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
        grad.addColorStop(0.65, 'rgba(239, 68, 68, 0.24)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hz.pos.x, hz.pos.y, hz.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(251, 146, 60, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([8, 6]);
        ctx.lineDashOffset = time * 24;
        ctx.beginPath();
        ctx.arc(hz.pos.x, hz.pos.y, hz.radius * 0.92, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Quarantine Sandbox containment dome
        const grad = ctx.createRadialGradient(hz.pos.x, hz.pos.y, 10, hz.pos.x, hz.pos.y, hz.radius);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
        grad.addColorStop(0.85, 'rgba(56, 189, 248, 0.28)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hz.pos.x, hz.pos.y, hz.radius, 0, Math.PI * 2);
        ctx.fill();

        // Containment ring + remaining time arc
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(hz.pos.x, hz.pos.y, hz.radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (hz.remaining / hz.duration));
        ctx.stroke();

        ctx.font = '700 10px "JetBrains Mono", Consolas, monospace';
        ctx.fillStyle = '#bae6fd';
        ctx.textAlign = 'center';
        ctx.fillText('SANDBOX ISOLATED', hz.pos.x, hz.pos.y - hz.radius + 16);
      }

      ctx.restore();
    }
  }

  public drawProjectiles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const p of engine.projectiles) {
      ctx.save();
      if (p.isMortar) {
        // Parabolic height arc + shadow on board
        const arcHeight = Math.sin(p.progress * Math.PI) * 52;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.ellipse(p.pos.x, p.pos.y, 6, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();

        const sy = p.pos.y - arcHeight;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.pos.x, sy, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff7ed';
        ctx.beginPath();
        ctx.arc(p.pos.x, sy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const angle = Math.atan2(p.targetPos.y - p.pos.y, p.targetPos.x - p.pos.x);
        ctx.translate(p.pos.x, p.pos.y);
        ctx.rotate(angle);
        ctx.strokeStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.lineWidth = p.crit ? 3.5 : 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(5, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(4, 0, p.crit ? 2.4 : 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  public drawOverlays(ctx: CanvasRenderingContext2D): void {
    // Pulse & Shockwave rings
    for (const r of this.rings) {
      const t = 1 - r.life / r.maxLife;
      const rad = Math.max(4, r.maxRadius * t);
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(r.pos.x, r.pos.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Laser Beams
    for (const b of this.beams) {
      const alpha = b.life / b.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.strokeStyle = b.color;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = b.width * alpha + 1.5;
      ctx.beginPath();
      ctx.moveTo(b.from.x, b.from.y);
      ctx.lineTo(b.to.x, b.to.y);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, b.width * 0.4 * alpha);
      ctx.beginPath();
      ctx.moveTo(b.from.x, b.from.y);
      ctx.lineTo(b.to.x, b.to.y);
      ctx.stroke();
      ctx.restore();
    }

    // Jagged Chain Lightning Arcs
    for (const arc of this.arcs) {
      const alpha = arc.life / arc.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const jagged = this.buildJaggedPath(arc.points);
      ctx.strokeStyle = arc.color;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 4;
      ctx.beginPath();
      jagged.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.square) {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating Telemetry Popups
    for (const l of this.labels) {
      const alpha = Math.min(1, (l.life / l.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 12px "JetBrains Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillText(l.text, l.x + 1, l.y + 1);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
      ctx.restore();
    }
  }

  private buildJaggedPath(points: Vec2[]): Vec2[] {
    if (points.length < 2) return points;
    const out: Vec2[] = [points[0]];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const steps = Math.max(2, Math.min(6, Math.floor(len / 28)));
      const nx = len > 0 ? -dy / len : 0;
      const ny = len > 0 ? dx / len : 0;

      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const jitter = (Math.random() - 0.5) * 16;
        out.push({
          x: a.x + dx * t + nx * jitter,
          y: a.y + dy * t + ny * jitter,
        });
      }
      out.push(b);
    }
    return out;
  }
}
