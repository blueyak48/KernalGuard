import { describe, expect, it } from 'vitest';
import { MAP_LIST } from '../src/data/maps';
import { compileLane, dist, minDistanceToLane, sampleLane } from '../src/engine/PathUtils';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../src/types/game';

describe('PathUtils & Hardware Map Geometry', () => {
  it('samples polyline uniformly across orthogonal and 45-degree bends', () => {
    const lane = compileLane({
      id: 'test',
      entryLabel: 'IN',
      color: '#22d3ee',
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
    });

    expect(lane.totalLength).toBeCloseTo(200, 5);

    const s0 = sampleLane(lane, 0);
    expect(s0.pos).toEqual({ x: 0, y: 0 });
    expect(s0.progress).toBe(0);
    expect(s0.reachedEnd).toBe(false);

    const sMid = sampleLane(lane, 100);
    expect(sMid.pos.x).toBeCloseTo(100, 5);
    expect(sMid.pos.y).toBeCloseTo(0, 5);
    expect(sMid.progress).toBeCloseTo(0.5, 5);

    const sTurn = sampleLane(lane, 150);
    expect(sTurn.pos.x).toBeCloseTo(100, 5);
    expect(sTurn.pos.y).toBeCloseTo(50, 5);
    expect(sTurn.angle).toBeCloseTo(Math.PI / 2, 5);

    const sEnd = sampleLane(lane, 999);
    expect(sEnd.pos).toEqual({ x: 100, y: 100 });
    expect(sEnd.progress).toBe(1);
    expect(sEnd.reachedEnd).toBe(true);
  });

  it('validates all 3 PCB maps have clean pad clearances, valid bounds, and CPU convergence', () => {
    for (const map of MAP_LIST) {
      expect(map.lanes.length).toBeGreaterThanOrEqual(1);
      expect(map.pads.length).toBeGreaterThanOrEqual(15);

      // Every lane terminates at the map's CPU socket
      for (const lane of map.lanes) {
        const last = lane.points[lane.points.length - 1];
        expect(dist(last, map.cpuPos), `${map.id}/${lane.id} end point`).toBeLessThanOrEqual(2);
      }

      // Every pad stays inside PCB bounds and maintains clearance from buses, chips, and other pads
      for (let i = 0; i < map.pads.length; i++) {
        const pad = map.pads[i];
        expect(pad.x, `${map.id}/${pad.id} x`).toBeGreaterThanOrEqual(35);
        expect(pad.x, `${map.id}/${pad.id} x`).toBeLessThanOrEqual(BOARD_WIDTH - 35);
        expect(pad.y, `${map.id}/${pad.id} y`).toBeGreaterThanOrEqual(35);
        expect(pad.y, `${map.id}/${pad.id} y`).toBeLessThanOrEqual(BOARD_HEIGHT - 35);

        for (const lane of map.lanes) {
          const d = minDistanceToLane(pad, lane);
          expect(d, `${map.id}/${pad.id} clearance to ${lane.id}`).toBeGreaterThanOrEqual(48);
        }

        for (let j = i + 1; j < map.pads.length; j++) {
          const other = map.pads[j];
          expect(dist(pad, other), `${map.id} pad overlap ${pad.id}/${other.id}`).toBeGreaterThanOrEqual(52);
        }

        for (const chip of map.chips) {
          const cx = Math.max(chip.x, Math.min(pad.x, chip.x + chip.w));
          const cy = Math.max(chip.y, Math.min(pad.y, chip.y + chip.h));
          const dChip = dist(pad, { x: cx, y: cy });
          expect(dChip, `${map.id}/${pad.id} clearance to chip ${chip.label}`).toBeGreaterThanOrEqual(24);
        }
      }
    }
  });
});
