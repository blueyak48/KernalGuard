import type { LaneDefinition, Vec2 } from '../types/game';

export interface CompiledLane {
  id: string;
  entryLabel: string;
  color: string;
  points: Vec2[];
  segmentLengths: number[];
  cumulativeLengths: number[];
  totalLength: number;
}

export interface PathSample {
  pos: Vec2;
  angle: number;
  progress: number;
  reachedEnd: boolean;
}

export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function compileLane(lane: LaneDefinition): CompiledLane {
  const segmentLengths: number[] = [];
  const cumulativeLengths: number[] = [0];
  let total = 0;

  for (let i = 0; i < lane.points.length - 1; i++) {
    const len = dist(lane.points[i], lane.points[i + 1]);
    segmentLengths.push(len);
    total += len;
    cumulativeLengths.push(total);
  }

  return {
    id: lane.id,
    entryLabel: lane.entryLabel,
    color: lane.color,
    points: lane.points,
    segmentLengths,
    cumulativeLengths,
    totalLength: total,
  };
}

export function sampleLane(lane: CompiledLane, distance: number): PathSample {
  if (lane.points.length === 0) {
    return { pos: { x: 0, y: 0 }, angle: 0, progress: 1, reachedEnd: true };
  }
  if (lane.points.length === 1 || lane.totalLength <= 0) {
    return { pos: { ...lane.points[0] }, angle: 0, progress: 1, reachedEnd: true };
  }

  if (distance <= 0) {
    const p0 = lane.points[0];
    const p1 = lane.points[1];
    return {
      pos: { x: p0.x, y: p0.y },
      angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
      progress: 0,
      reachedEnd: false,
    };
  }

  if (distance >= lane.totalLength) {
    const last = lane.points[lane.points.length - 1];
    const prev = lane.points[lane.points.length - 2];
    return {
      pos: { x: last.x, y: last.y },
      angle: Math.atan2(last.y - prev.y, last.x - prev.x),
      progress: 1,
      reachedEnd: true,
    };
  }

  // Binary search over cumulativeLengths
  let lo = 0;
  let hi = lane.segmentLengths.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lane.cumulativeLengths[mid + 1] < distance) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const segIndex = lo;
  const segStartDist = lane.cumulativeLengths[segIndex];
  const segLen = lane.segmentLengths[segIndex];
  const t = segLen > 0 ? (distance - segStartDist) / segLen : 0;
  const a = lane.points[segIndex];
  const b = lane.points[segIndex + 1];

  return {
    pos: {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    },
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    progress: distance / lane.totalLength,
    reachedEnd: false,
  };
}

export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return dist(p, a);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return dist(p, b);
  const t = c1 / c2;
  return dist(p, { x: a.x + t * vx, y: a.y + t * vy });
}

export function minDistanceToLane(p: Vec2, lane: LaneDefinition): number {
  let best = Infinity;
  for (let i = 0; i < lane.points.length - 1; i++) {
    const d = distanceToSegment(p, lane.points[i], lane.points[i + 1]);
    if (d < best) best = d;
  }
  return best;
}
