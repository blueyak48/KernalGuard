import { describe, expect, it } from 'vitest';
import { MAPS_BY_ID } from '../src/data/maps';
import { ENEMY_THREAT_COST, WaveDirector } from '../src/engine/WaveDirector';

describe('WaveDirector (Tutorial Fixed W1–10 + Seeded Threat-Budget Variety)', () => {
  it('keeps Tutorial NIC-01 Waves 1–10 fixed with W5 Mini-Boss, W6/W8 non-stealth anomalies, and W10 Stux + Rootkit', () => {
    const dirA = new WaveDirector(MAPS_BY_ID.nic01, { seed: 11111, isTutorialRun: true });
    const dirB = new WaveDirector(MAPS_BY_ID.nic01, { seed: 99999, isTutorialRun: true });

    const w1 = dirA.getPreview(1);
    expect(w1.items[0]).toMatchObject({ enemyId: 'adware', count: 8, isBoss: false });
    expect(w1.anomalyId).toBeUndefined();

    const w5 = dirA.getPreview(5);
    expect(w5.isMiniBossWave).toBe(true);
    expect(w5.items[0]).toMatchObject({ enemyId: 'trojan', isMiniBoss: true });

    const w6 = dirA.getPreview(6);
    expect(w6.anomalyId).toBeDefined();
    expect(w6.anomalyId).not.toBe('stealth_surge');

    const w10 = dirA.getPreview(10);
    expect(w10.isBossWave).toBe(true);
    expect(w10.items[0]).toMatchObject({ enemyId: 'boss_stux', count: 1, isBoss: true });
    expect(w10.items.some((i) => i.enemyId === 'rootkit' && i.count === 1)).toBe(true);

    // Tutorial Waves 1–10 remain identical regardless of runSeed
    for (let w = 1; w <= 10; w++) {
      expect(dirA.getWaveDefinition(w).groups).toEqual(dirB.getWaveDefinition(w).groups);
    }
    expect(dirA.getSectorForecast(1).bossId).toBe('boss_stux');
  });

  it('shuffles Sector Bosses per 3-sector cycle without consecutive repeats and scales endlessly', () => {
    const dir = new WaveDirector(MAPS_BY_ID.mb02, { seed: 424242, isTutorialRun: false });

    const s1 = dir.getSectorForecast(1).bossId;
    const s2 = dir.getSectorForecast(2).bossId;
    const s3 = dir.getSectorForecast(3).bossId;
    const s4 = dir.getSectorForecast(4).bossId;

    // All 3 unique Apex Bosses appear once per 3-sector cycle
    expect(new Set([s1, s2, s3]).size).toBe(3);
    // Cycle boundary never repeats the exact same Apex Boss back-to-back
    expect(s4).not.toBe(s3);

    // Forecast matches actual Wave 10/20/30 boss spawns; Wave 40 spawns Dual Apex Bosses
    expect(dir.getPreview(10).items[0].enemyId).toBe(s1);
    expect(dir.getPreview(20).items[0].enemyId).toBe(s2);
    expect(dir.getPreview(30).items[0].enemyId).toBe(s3);
    expect(dir.getPreview(40).items[0].count).toBe(2);

    // Across multiple seeds, Sector 1 boss order genuinely varies
    const sector1Bosses = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const d = new WaveDirector(MAPS_BY_ID.nic01, { seed: seed * 7919, isTutorialRun: false });
      sector1Bosses.add(d.getSectorForecast(1).bossId);
    }
    expect(sector1Bosses.size).toBe(3);

    const s10 = dir.getScalingForWave(10);
    const s25 = dir.getScalingForWave(25);
    expect(s25.hpMult).toBeGreaterThan(s10.hpMult * 4);
    expect(s25.speedMult).toBeLessThanOrEqual(1.4);
  });

  it('produces varied waves and seeded anomalies across seeds while keeping Threat Budgets balanced', () => {
    const dirA = new WaveDirector(MAPS_BY_ID.nic01, { seed: 1001, isTutorialRun: false });
    const dirB = new WaveDirector(MAPS_BY_ID.nic01, { seed: 777777, isTutorialRun: false });

    // Compare W11–W19 compositions across two seeds: they must differ
    const sigA = Array.from({ length: 9 }, (_, i) => {
      const d = dirA.getWaveDefinition(11 + i);
      return `${d.title}:${d.anomalyId ?? 'none'}:${d.groups.map((g) => `${g.enemyId}x${g.count}`).join(',')}`;
    });
    const sigB = Array.from({ length: 9 }, (_, i) => {
      const d = dirB.getWaveDefinition(11 + i);
      return `${d.title}:${d.anomalyId ?? 'none'}:${d.groups.map((g) => `${g.enemyId}x${g.count}`).join(',')}`;
    });
    expect(sigA).not.toEqual(sigB);

    // Sector 1 has 2 non-stealth anomalies in W6–W9; Sector 2 has 2–3 distinct anomalies
    const s1Anoms = [6, 7, 8, 9].map((w) => dirA.getWaveDefinition(w).anomalyId).filter(Boolean);
    expect(s1Anoms.length).toBe(2);
    expect(s1Anoms).not.toContain('stealth_surge');
    expect(new Set(s1Anoms).size).toBe(2);

    const s2Anoms = [11, 12, 13, 14, 16, 17, 18, 19]
      .map((w) => dirA.getWaveDefinition(w).anomalyId)
      .filter(Boolean);
    expect(s2Anoms.length).toBeGreaterThanOrEqual(2);
    expect(s2Anoms.length).toBeLessThanOrEqual(3);
    expect(new Set(s2Anoms).size).toBe(s2Anoms.length);

    // Threat Budget balance: non-boss W11–W19 spent threat stays tightly around target budget
    for (const w of [11, 12, 13, 14, 16, 17, 18, 19]) {
      const target = dirA.getWaveThreatBudget(w);
      for (const dir of [dirA, dirB]) {
        const spent = dir
          .getWaveDefinition(w)
          .groups.reduce((acc, g) => acc + g.count * ENEMY_THREAT_COST[g.enemyId], 0);
        expect(spent).toBeGreaterThanOrEqual(target * 0.72);
        expect(spent).toBeLessThanOrEqual(target * 1.28);
      }
    }
  });

  it('emits scheduled spawns over elapsed time and returns both CLK and Threat Data rewards', () => {
    const dir = new WaveDirector(MAPS_BY_ID.nic01, { seed: 12345, isTutorialRun: true });
    const def = dir.enqueueWave(1);
    expect(def.isBossWave).toBe(false);

    let spawned = 0;
    for (let i = 0; i < 200; i++) {
      spawned += dir.step(0.1).length;
    }
    expect(spawned).toBe(8);
    expect(dir.hasPendingSpawns()).toBe(false);

    const rewards = dir.consumePendingRewards();
    expect(rewards.clk).toBeGreaterThan(0);
    expect(rewards.data).toBeGreaterThan(0);
  });
});
