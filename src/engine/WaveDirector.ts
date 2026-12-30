import { ANOMALIES_BY_ID, ANOMALY_LIST } from '../data/anomalies';
import { ENEMIES_BY_ID } from '../data/enemies';
import type {
  AnomalyId,
  EnemyTypeId,
  MapDefinition,
  SectorForecast,
  WaveDefinition,
  WaveGroup,
  WavePreview,
  WavePreviewItem,
} from '../types/game';

interface ScheduledSpawn {
  timeRemaining: number;
  enemyId: EnemyTypeId;
  laneIndex: number;
  hpMult: number;
  shieldMult: number;
  speedMult: number;
  waveNumber: number;
  isMiniBoss: boolean;
  anomalyId?: AnomalyId;
}

export interface SpawnInstruction {
  enemyId: EnemyTypeId;
  laneIndex: number;
  hpMult: number;
  shieldMult: number;
  speedMult: number;
  waveNumber: number;
  isMiniBoss: boolean;
  anomalyId?: AnomalyId;
}

export interface WaveDirectorResetOptions {
  seed?: number;
  isTutorialRun?: boolean;
}

type ApexBossId = 'boss_stux' | 'boss_crypto' | 'boss_hydra';
type ArchetypeId =
  | 'swarm_flood'
  | 'fast_skirmish'
  | 'armored_column'
  | 'shield_phalanx'
  | 'trojan_drop'
  | 'phantom_ops'
  | 'mixed_assault';

const APEX_BOSS_POOL: readonly ApexBossId[] = ['boss_stux', 'boss_crypto', 'boss_hydra'];

const BOSS_FACTION_INFO: Record<
  ApexBossId,
  { factionLabel: string; favored: ArchetypeId[]; hpNorm: number; shieldNorm: number }
> = {
  boss_stux: {
    factionLabel: 'SWARM & TROJAN BIAS',
    favored: ['swarm_flood', 'trojan_drop'],
    hpNorm: 1.0,
    shieldNorm: 1.0,
  },
  boss_crypto: {
    factionLabel: 'ARMOR & SHIELD BIAS',
    favored: ['armored_column', 'shield_phalanx'],
    hpNorm: 0.62,
    shieldNorm: 0.55,
  },
  boss_hydra: {
    factionLabel: 'STEALTH & PHASE BIAS',
    favored: ['phantom_ops', 'shield_phalanx'],
    hpNorm: 0.44,
    shieldNorm: 0.42,
  },
};

const MINI_BOSS_POOL: readonly EnemyTypeId[] = ['trojan', 'ransomware', 'polymorph'];

const MINI_BOSS_META: Record<
  string,
  { title: string; hpFactor: number; shieldFactor: number }
> = {
  trojan: { title: 'MINI-BOSS // TROJAN ALPHA', hpFactor: 2.1, shieldFactor: 1.5 },
  ransomware: { title: 'MINI-BOSS // VAULT WARDEN', hpFactor: 1.4, shieldFactor: 1.25 },
  polymorph: { title: 'MINI-BOSS // POLY-PRIME', hpFactor: 1.85, shieldFactor: 1.35 },
};

export const ENEMY_THREAT_COST: Record<EnemyTypeId, number> = {
  ddos: 0.9,
  adware: 1.0,
  worm: 1.5,
  spyware: 2.2,
  rootkit: 3.2,
  trojan: 4.8,
  polymorph: 4.8,
  ransomware: 5.6,
  boss_stux: 50,
  boss_crypto: 50,
  boss_hydra: 50,
};

const SECTOR1_THREAT_BUDGETS = [0, 8, 13.5, 18.5, 22, 0, 24, 26, 28, 30];

function hash32(...values: number[]): number {
  let h = 2166136261 >>> 0;
  for (const v of values) {
    h ^= v >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class WaveDirector {
  private map: MapDefinition;
  private runSeed = 0x5f3759df;
  private isTutorialRun = false;
  private queue: ScheduledSpawn[] = [];
  private activeWaveRewards = new Map<number, { clk: number; data: number }>();

  constructor(map: MapDefinition, options?: WaveDirectorResetOptions) {
    this.map = map;
    if (options?.seed !== undefined) this.runSeed = (options.seed >>> 0) || 0x5f3759df;
    this.isTutorialRun = Boolean(options?.isTutorialRun);
  }

  public reset(map: MapDefinition, options?: WaveDirectorResetOptions): void {
    this.map = map;
    if (options?.seed !== undefined) {
      this.runSeed = (options.seed >>> 0) || 0x5f3759df;
    }
    if (options?.isTutorialRun !== undefined) {
      this.isTutorialRun = options.isTutorialRun;
    }
    this.queue = [];
    this.activeWaveRewards.clear();
  }

  private getMapSalt(): number {
    return this.map.id === 'nic01' ? 101 : this.map.id === 'mb02' ? 211 : 307;
  }

  private getBossOrderForCycle(cycle: number): ApexBossId[] {
    if (cycle === 0 && this.isTutorialRun) {
      // Tutorial Sector 1 is always Stux-Class Worm; Sectors 2 & 3 shuffle CryptoLocker & Hydra
      const rest = shuffleWithRng<ApexBossId>(
        ['boss_crypto', 'boss_hydra'],
        makeRng(hash32(this.runSeed, this.getMapSalt(), 701, 0))
      );
      return ['boss_stux', ...rest];
    }

    const order = shuffleWithRng<ApexBossId>(
      APEX_BOSS_POOL,
      makeRng(hash32(this.runSeed, this.getMapSalt(), 701, cycle))
    );

    // Avoid facing the exact same Apex Boss across consecutive 3-sector cycle boundaries
    if (cycle > 0) {
      const prevOrder = this.getBossOrderForCycle(cycle - 1);
      if (order[0] === prevOrder[prevOrder.length - 1]) {
        [order[0], order[1]] = [order[1], order[0]];
      }
    }
    return order;
  }

  public getSectorForecast(sectorNumber: number): SectorForecast {
    const safeSector = Math.max(1, Math.floor(sectorNumber));
    const cycle = Math.floor((safeSector - 1) / 3);
    const slot = (safeSector - 1) % 3;
    const bossId = this.getBossOrderForCycle(cycle)[slot];
    const bossDef = ENEMIES_BY_ID[bossId];
    const meta = BOSS_FACTION_INFO[bossId];

    return {
      sectorNumber: safeSector,
      bossId,
      bossName: bossDef.name,
      factionLabel: meta.factionLabel,
      bossWave: safeSector * 10,
    };
  }

  private getSectorAnomalyMap(sectorNumber: number): Map<number, AnomalyId> {
    const result = new Map<number, AnomalyId>();
    const safeSector = Math.max(1, Math.floor(sectorNumber));

    // Preserve exact Tutorial Waves 1-10 anomaly cadence (Waves 6 & 8, excluding stealth/armor spikes)
    if (this.isTutorialRun && safeSector === 1) {
      const pool = ANOMALY_LIST.filter(
        (a) => a.id !== 'stealth_surge' && a.id !== 'armored_convoy'
      );
      const mapSalt = this.map.id === 'nic01' ? 17 : this.map.id === 'mb02' ? 53 : 97;
      for (const w of [6, 8]) {
        const hash = Math.imul(w * 31 + mapSalt, 2654435761) >>> 0;
        result.set(w, pool[hash % pool.length].id);
      }
      return result;
    }

    const rng = makeRng(hash32(this.runSeed, this.getMapSalt(), 887, safeSector));
    const sectorStart = (safeSector - 1) * 10;
    const candidateWaves =
      safeSector === 1
        ? [6, 7, 8, 9]
        : [
            sectorStart + 1,
            sectorStart + 2,
            sectorStart + 3,
            sectorStart + 4,
            sectorStart + 6,
            sectorStart + 7,
            sectorStart + 8,
            sectorStart + 9,
          ];

    const anomalyPool =
      safeSector === 1
        ? ANOMALY_LIST.filter((a) => a.id !== 'stealth_surge')
        : ANOMALY_LIST;

    const count = safeSector === 1 ? 2 : rng() < 0.65 ? 3 : 2;
    const pickedWaves = shuffleWithRng(candidateWaves, rng).slice(0, count);
    const pickedAnomalies = shuffleWithRng(anomalyPool, rng).slice(0, count);

    for (let i = 0; i < pickedWaves.length; i++) {
      result.set(pickedWaves[i], pickedAnomalies[i].id);
    }
    return result;
  }

  private pickSeededAnomaly(waveNumber: number, isBossWave: boolean): AnomalyId | undefined {
    if (waveNumber < 6 || isBossWave) return undefined;
    const sectorNumber = Math.floor((waveNumber - 1) / 10) + 1;
    return this.getSectorAnomalyMap(sectorNumber).get(waveNumber);
  }

  public getScalingForWave(waveNumber: number): { hpMult: number; shieldMult: number; speedMult: number } {
    if (waveNumber <= 10) {
      const t = Math.max(0, waveNumber - 1);
      return {
        hpMult: 1 + t * 0.055,
        shieldMult: 1 + t * 0.05,
        speedMult: 1 + t * 0.008,
      };
    }
    const extra = waveNumber - 10;
    return {
      hpMult: 1.5 * Math.pow(1.135, extra),
      shieldMult: 1.45 * Math.pow(1.125, extra),
      speedMult: Math.min(1.4, 1.072 + extra * 0.012),
    };
  }

  public getWaveThreatBudget(waveNumber: number): number {
    const laneCount = this.map.lanes.length;
    const laneScale = laneCount === 1 ? 1.0 : laneCount === 2 ? 1.15 : 1.28;
    if (waveNumber <= 9) {
      return (SECTOR1_THREAT_BUDGETS[waveNumber] ?? 24) * laneScale;
    }
    const tier = Math.max(1, waveNumber - 10);
    return (44 + Math.min(140, tier * 5.2)) * laneScale;
  }

  private pickArchetypeForWave(waveNumber: number, sectorBossId: ApexBossId): ArchetypeId {
    const sectorNumber = Math.floor((waveNumber - 1) / 10) + 1;
    const sectorStart = (sectorNumber - 1) * 10;
    const favored = new Set(BOSS_FACTION_INFO[sectorBossId].favored);
    const rng = makeRng(hash32(this.runSeed, this.getMapSalt(), 401, sectorNumber));

    let prev: ArchetypeId | null = null;
    let chosen: ArchetypeId = 'swarm_flood';

    for (let w = sectorStart + 1; w <= waveNumber; w++) {
      if (w % 5 === 0) continue; // Mini-boss & Apex Boss waves use dedicated generators

      let allowed: ArchetypeId[];
      if (w <= 2) {
        allowed = ['swarm_flood', 'fast_skirmish', 'mixed_assault'];
      } else if (w <= 4) {
        allowed = ['swarm_flood', 'fast_skirmish', 'mixed_assault'];
      } else if (w <= 6) {
        allowed = ['swarm_flood', 'fast_skirmish', 'trojan_drop', 'armored_column'];
      } else if (w <= 9) {
        allowed = ['swarm_flood', 'fast_skirmish', 'trojan_drop', 'armored_column', 'shield_phalanx'];
      } else {
        allowed = [
          'swarm_flood',
          'armored_column',
          'shield_phalanx',
          'trojan_drop',
          'phantom_ops',
          'mixed_assault',
        ];
      }

      const candidates = allowed.filter((a) => a !== prev);
      const pool = candidates.length > 0 ? candidates : allowed;

      const weights = pool.map((a) => (favored.has(a) ? 1.65 : 1.0));
      const totalWeight = weights.reduce((acc, v) => acc + v, 0);
      let roll = rng() * totalWeight;
      let pick = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          pick = pool[i];
          break;
        }
      }

      prev = pick;
      chosen = pick;
    }

    return chosen;
  }

  private budgetToCount(
    enemyId: EnemyTypeId,
    budget: number,
    minCount: number,
    maxCount: number
  ): number {
    const cost = ENEMY_THREAT_COST[enemyId];
    return Math.max(minCount, Math.min(maxCount, Math.round(budget / cost)));
  }

  private composeProceduralWave(
    waveNumber: number,
    laneCount: number,
    sectorBossId: ApexBossId
  ): { title: string; groups: WaveGroup[] } {
    const rng = makeRng(hash32(this.runSeed, this.getMapSalt(), 557, waveNumber));
    const budget = this.getWaveThreatBudget(waveNumber);
    const archetype = this.pickArchetypeForWave(waveNumber, sectorBossId);
    const tier = Math.max(0, waveNumber - 10);

    // On multi-lane boards, occasionally focus primary vanguard down 1 lane and flank on another
    const splitFlank = laneCount > 1 && waveNumber >= 4 && rng() < 0.35;
    const primaryLane = splitFlank ? Math.floor(rng() * laneCount) : -1;
    const flankLane = splitFlank ? (primaryLane + 1) % laneCount : -1;

    const groups: WaveGroup[] = [];

    // Early-game calibrated non-tutorial waves (W1–W4): keep enemy pool friendly while varying composition
    if (waveNumber <= 2) {
      if (archetype === 'swarm_flood') {
        const adw = this.budgetToCount('adware', budget, 6, 16);
        groups.push({ enemyId: 'adware', count: adw, interval: 0.78, delay: 0, laneIndex: -1 });
        return { title: 'Port Sweep Flood', groups };
      }
      if (archetype === 'fast_skirmish') {
        const wrm = this.budgetToCount('worm', budget * 0.55, 3, 10);
        const adw = this.budgetToCount('adware', budget * 0.45, 3, 10);
        groups.push({ enemyId: 'worm', count: wrm, interval: 0.82, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'adware', count: adw, interval: 0.7, delay: 2.8, laneIndex: -1 });
        return { title: 'Worm & Adware Drift', groups };
      }
      const adw = this.budgetToCount('adware', budget * 0.6, 4, 12);
      const wrm = this.budgetToCount('worm', budget * 0.4, 2, 8);
      groups.push({ enemyId: 'adware', count: adw, interval: 0.85, delay: 0, laneIndex: -1 });
      groups.push({ enemyId: 'worm', count: wrm, interval: 0.85, delay: 3.4, laneIndex: -1 });
      return { title: 'Initial Bus Probe', groups };
    }

    if (waveNumber <= 4) {
      if (archetype === 'swarm_flood') {
        const ddos = this.budgetToCount('ddos', budget * 0.62, 10, 22);
        const wrm = this.budgetToCount('worm', budget * 0.38, 4, 12);
        groups.push({ enemyId: 'ddos', count: ddos, interval: 0.34, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'worm', count: wrm, interval: 0.66, delay: 3.4, laneIndex: flankLane });
        return { title: 'Early Botnet Flurry', groups };
      }
      if (archetype === 'fast_skirmish') {
        const spy = this.budgetToCount('spyware', budget * 0.48, 3, 9);
        const wrm = this.budgetToCount('worm', budget * 0.52, 5, 14);
        groups.push({ enemyId: 'spyware', count: spy, interval: 0.88, delay: 0, laneIndex: primaryLane });
        groups.push({ enemyId: 'worm', count: wrm, interval: 0.64, delay: 2.4, laneIndex: flankLane });
        return { title: 'Spyware Siphon Blitz', groups };
      }
      const wrm = this.budgetToCount('worm', budget * 0.55, 5, 14);
      const adw = this.budgetToCount('adware', budget * 0.25, 4, 10);
      const spy = this.budgetToCount('spyware', budget * 0.2, 2, 5);
      groups.push({ enemyId: 'worm', count: wrm, interval: 0.66, delay: 0, laneIndex: -1 });
      groups.push({ enemyId: 'adware', count: adw, interval: 0.52, delay: 2.6, laneIndex: primaryLane });
      groups.push({ enemyId: 'spyware', count: spy, interval: 0.9, delay: 4.4, laneIndex: flankLane });
      return { title: 'Multi-Vector Probe', groups };
    }

    // Standard Procedural Threat-Budget Archetypes (W6–W9 non-tutorial & W11+ all runs)
    switch (archetype) {
      case 'swarm_flood': {
        const ddosCount = this.budgetToCount('ddos', budget * 0.56, 14, 72);
        const secId: EnemyTypeId = waveNumber >= 11 && rng() < 0.5 ? 'spyware' : 'worm';
        const secCount = this.budgetToCount(secId, budget * 0.44, 4, 24);
        groups.push({
          enemyId: 'ddos',
          count: ddosCount,
          interval: Math.max(0.11, 0.26 - tier * 0.004),
          delay: 0,
          laneIndex: -1,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: secId === 'spyware' ? 0.58 : 0.48,
          delay: 2.8,
          laneIndex: flankLane,
        });
        return { title: splitFlank ? 'Flanking Botnet Surge' : 'Botnet Saturation', groups };
      }

      case 'fast_skirmish': {
        const spyCount = this.budgetToCount('spyware', budget * 0.54, 4, 22);
        const secId: EnemyTypeId = waveNumber >= 8 && rng() < 0.45 ? 'polymorph' : 'worm';
        const secCount = this.budgetToCount(secId, budget * 0.46, 3, 18);
        groups.push({
          enemyId: 'spyware',
          count: spyCount,
          interval: Math.max(0.38, 0.72 - tier * 0.008),
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: secId === 'polymorph' ? 1.15 : 0.54,
          delay: 2.3,
          laneIndex: flankLane,
        });
        return { title: 'High-Speed Siphon Raid', groups };
      }

      case 'armored_column': {
        const rnsCount = this.budgetToCount('ransomware', budget * 0.56, 2, 18);
        const secId: EnemyTypeId = waveNumber >= 11 && rng() < 0.55 ? 'trojan' : 'worm';
        const secCount = this.budgetToCount(secId, budget * 0.44, 3, 18);
        groups.push({
          enemyId: 'ransomware',
          count: rnsCount,
          interval: Math.max(0.75, 1.85 - tier * 0.025),
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: secId === 'trojan' ? 1.25 : 0.52,
          delay: 2.2,
          laneIndex: flankLane,
        });
        return { title: 'Armored Vault Column', groups };
      }

      case 'shield_phalanx': {
        const polyCount = this.budgetToCount('polymorph', budget * 0.55, 2, 20);
        const secId: EnemyTypeId =
          waveNumber >= 11 && rng() < 0.5 ? 'ransomware' : 'spyware';
        const secCount = this.budgetToCount(secId, budget * 0.45, 2, 16);
        groups.push({
          enemyId: 'polymorph',
          count: polyCount,
          interval: Math.max(0.68, 1.45 - tier * 0.02),
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: secId === 'ransomware' ? 1.35 : 0.62,
          delay: 2.4,
          laneIndex: flankLane,
        });
        return { title: 'Polymorphic Shield Wall', groups };
      }

      case 'trojan_drop': {
        const trjCount = this.budgetToCount('trojan', budget * 0.6, 2, 18);
        const secId: EnemyTypeId = rng() < 0.5 ? 'spyware' : 'ddos';
        const secCount = this.budgetToCount(secId, budget * 0.4, 4, 34);
        groups.push({
          enemyId: 'trojan',
          count: trjCount,
          interval: Math.max(0.72, 1.55 - tier * 0.02),
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: secId === 'ddos' ? 0.22 : 0.6,
          delay: 2.5,
          laneIndex: flankLane,
        });
        return { title: 'Trojan Breacher Drop', groups };
      }

      case 'phantom_ops': {
        const rtkCount = this.budgetToCount('rootkit', budget * 0.54, 4, 24);
        const secId: EnemyTypeId = rng() < 0.5 ? 'trojan' : 'polymorph';
        const secCount = this.budgetToCount(secId, budget * 0.46, 3, 15);
        groups.push({
          enemyId: 'rootkit',
          count: rtkCount,
          interval: Math.max(0.42, 0.88 - tier * 0.015),
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: secId,
          count: secCount,
          interval: 1.15,
          delay: 2.2,
          laneIndex: flankLane,
        });
        return { title: 'Zero-Trust Phantom Ops', groups };
      }

      case 'mixed_assault':
      default: {
        const heavyId: EnemyTypeId = rng() < 0.5 ? 'ransomware' : 'trojan';
        const midId: EnemyTypeId = rng() < 0.5 ? 'polymorph' : 'rootkit';
        const fastId: EnemyTypeId = rng() < 0.5 ? 'spyware' : 'ddos';
        groups.push({
          enemyId: heavyId,
          count: this.budgetToCount(heavyId, budget * 0.36, 2, 12),
          interval: 1.25,
          delay: 0,
          laneIndex: primaryLane,
        });
        groups.push({
          enemyId: midId,
          count: this.budgetToCount(midId, budget * 0.34, 3, 14),
          interval: 0.95,
          delay: 2.4,
          laneIndex: -1,
        });
        groups.push({
          enemyId: fastId,
          count: this.budgetToCount(fastId, budget * 0.3, 4, 28),
          interval: fastId === 'ddos' ? 0.2 : 0.55,
          delay: 5.0,
          laneIndex: flankLane,
        });
        return { title: 'Combined Arms Intrusion', groups };
      }
    }
  }

  public getWaveDefinition(waveNumber: number): WaveDefinition {
    const laneCount = this.map.lanes.length;
    const laneScale = laneCount === 1 ? 1.0 : laneCount === 2 ? 1.15 : 1.28;
    const isBossWave = waveNumber % 10 === 0;
    const isMiniBossWave = !isBossWave && waveNumber % 5 === 0;
    const anomalyId = this.pickSeededAnomaly(waveNumber, isBossWave);
    const anomaly = anomalyId ? ANOMALIES_BY_ID[anomalyId] : undefined;

    const baseClkReward = Math.round(
      10 + waveNumber * 2.5 + (isBossWave ? 35 : isMiniBossWave ? 14 : 0)
    );
    const baseDataReward = Math.round(
      (2 + waveNumber * 0.85 + (isBossWave ? 12 : isMiniBossWave ? 4 : 0)) * (anomaly?.dataMult ?? 1)
    );

    const sectorNumber = Math.floor((waveNumber - 1) / 10) + 1;
    const forecast = this.getSectorForecast(sectorNumber);
    const groups: WaveGroup[] = [];
    let title = `WAVE ${waveNumber}`;

    // FIXED TUTORIAL WAVES 1–10 (Board 1 first playthrough only)
    if (this.isTutorialRun && waveNumber <= 10) {
      if (waveNumber === 1) {
        title = 'Initial Port Probe';
        groups.push({ enemyId: 'adware', count: Math.round(8 * laneScale), interval: 0.92, delay: 0, laneIndex: -1 });
      } else if (waveNumber === 2) {
        title = 'Adware & Worm Drift';
        groups.push({ enemyId: 'adware', count: Math.round(8 * laneScale), interval: 0.78, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'worm', count: Math.round(4 * laneScale), interval: 0.85, delay: 4.5, laneIndex: -1 });
      } else if (waveNumber === 3) {
        title = 'Worm Cluster';
        groups.push({ enemyId: 'worm', count: Math.round(9 * laneScale), interval: 0.68, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'adware', count: Math.round(6 * laneScale), interval: 0.55, delay: 4.5, laneIndex: -1 });
      } else if (waveNumber === 4) {
        title = 'Spyware Siphon';
        groups.push({ enemyId: 'spyware', count: Math.round(5 * laneScale), interval: 0.95, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'worm', count: Math.round(8 * laneScale), interval: 0.62, delay: 3.0, laneIndex: -1 });
      } else if (waveNumber === 5) {
        title = 'MINI-BOSS // TROJAN ALPHA';
        groups.push({ enemyId: 'trojan', count: 1, interval: 1, delay: 0, laneIndex: 0, isMiniBoss: true });
        groups.push({ enemyId: 'adware', count: Math.round(10 * laneScale), interval: 0.5, delay: 1.5, laneIndex: -1 });
        groups.push({ enemyId: 'worm', count: Math.round(6 * laneScale), interval: 0.65, delay: 5.5, laneIndex: -1 });
      } else if (waveNumber === 6) {
        title = 'DDoS Botnet Surge';
        groups.push({ enemyId: 'ddos', count: Math.round(16 * laneScale), interval: 0.3, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'spyware', count: Math.round(4 * laneScale), interval: 0.9, delay: 4.8, laneIndex: -1 });
      } else if (waveNumber === 7) {
        title = 'Ransomware Vanguard';
        groups.push({ enemyId: 'ransomware', count: Math.round(2 * laneScale), interval: 2.8, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'worm', count: Math.round(10 * laneScale), interval: 0.55, delay: 2.2, laneIndex: -1 });
      } else if (waveNumber === 8) {
        title = 'Trojan Breacher Convoy';
        groups.push({ enemyId: 'trojan', count: Math.round(3 * laneScale), interval: 2.1, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'spyware', count: Math.round(6 * laneScale), interval: 0.78, delay: 2.5, laneIndex: -1 });
      } else if (waveNumber === 9) {
        title = 'Polymorphic Shield Wall';
        groups.push({ enemyId: 'polymorph', count: Math.round(3 * laneScale), interval: 1.85, delay: 0, laneIndex: -1 });
        groups.push({ enemyId: 'trojan', count: Math.round(2 * laneScale), interval: 2.3, delay: 3.5, laneIndex: -1 });
      } else if (waveNumber === 10) {
        const bossDef = ENEMIES_BY_ID.boss_stux;
        title = `APEX BOSS // ${bossDef.name}`;
        // Opening stealthed Rootkit scout teaches stealth counterplay & CPU-% extraction stakes!
        groups.push({ enemyId: 'rootkit', count: 1, interval: 1, delay: 0, laneIndex: 0 });
        groups.push({ enemyId: 'boss_stux', count: 1, interval: 4.5, delay: 2.2, laneIndex: 0 });
        groups.push({ enemyId: 'worm', count: Math.round(6 * laneScale), interval: 0.75, delay: 4.2, laneIndex: -1 });
        groups.push({ enemyId: 'spyware', count: Math.round(3 * laneScale), interval: 1.0, delay: 7.5, laneIndex: -1 });
      }

      return {
        waveNumber,
        title,
        reward: baseClkReward,
        dataReward: baseDataReward,
        anomalyId,
        isBossWave,
        isMiniBossWave,
        groups,
      };
    }

    // SEEDED ROGUELITE WAVE COMPOSER (Non-tutorial runs W1+ & all runs W11+)
    if (isBossWave) {
      const cycleIndex = Math.floor(waveNumber / 10) - 1;
      const bossId = forecast.bossId as ApexBossId;
      const bossCount = waveNumber >= 40 ? 2 : 1;
      const bossDef = ENEMIES_BY_ID[bossId];
      const rng = makeRng(hash32(this.runSeed, this.getMapSalt(), 919, waveNumber));

      title = bossCount > 1 ? `DUAL APEX // ${bossDef.name}` : `APEX BOSS // ${bossDef.name}`;
      groups.push({
        enemyId: bossId,
        count: bossCount,
        interval: 4.5,
        delay: 0,
        laneIndex: bossCount > 1 ? -1 : Math.floor(rng() * laneCount),
      });

      // Faction-matched escorts for the sector's Apex Boss
      const escortA: EnemyTypeId =
        bossId === 'boss_stux' ? 'worm' : bossId === 'boss_crypto' ? 'polymorph' : 'spyware';
      const escortB: EnemyTypeId =
        waveNumber === 10
          ? bossId === 'boss_stux'
            ? 'spyware'
            : 'worm'
          : bossId === 'boss_hydra'
            ? 'rootkit'
            : bossId === 'boss_crypto'
              ? 'ransomware'
              : 'trojan';

      groups.push({
        enemyId: escortA,
        count: Math.round((waveNumber === 10 ? 6 : 8 + Math.min(14, cycleIndex * 3)) * laneScale),
        interval: 0.75,
        delay: 2.4,
        laneIndex: -1,
      });
      groups.push({
        enemyId: escortB,
        count: Math.round(
          (waveNumber === 10 ? 3 : 4 + Math.min(10, cycleIndex * 2)) * laneScale
        ),
        interval: escortB === 'ransomware' || escortB === 'trojan' ? 1.45 : 0.95,
        delay: 6.0,
        laneIndex: -1,
      });
    } else if (isMiniBossWave) {
      const tier = Math.floor(waveNumber / 10);
      const rng = makeRng(hash32(this.runSeed, this.getMapSalt(), 643, waveNumber));
      const miniType = MINI_BOSS_POOL[Math.floor(rng() * MINI_BOSS_POOL.length)];
      const meta = MINI_BOSS_META[miniType];
      title = meta.title;

      groups.push({
        enemyId: miniType,
        count: waveNumber >= 25 ? 2 : 1,
        interval: 3.5,
        delay: 0,
        laneIndex: waveNumber >= 25 ? -1 : Math.floor(rng() * laneCount),
        isMiniBoss: true,
      });

      if (waveNumber === 5) {
        const escortA: EnemyTypeId = rng() < 0.5 ? 'adware' : 'ddos';
        const escortB: EnemyTypeId = rng() < 0.5 ? 'worm' : 'spyware';
        groups.push({
          enemyId: escortA,
          count: Math.round((escortA === 'ddos' ? 12 : 10) * laneScale),
          interval: escortA === 'ddos' ? 0.36 : 0.5,
          delay: 1.5,
          laneIndex: -1,
        });
        groups.push({
          enemyId: escortB,
          count: Math.round((escortB === 'spyware' ? 4 : 6) * laneScale),
          interval: escortB === 'spyware' ? 0.85 : 0.65,
          delay: 5.2,
          laneIndex: -1,
        });
      } else {
        const heavyEscort: EnemyTypeId =
          miniType === 'trojan' ? 'polymorph' : miniType === 'ransomware' ? 'trojan' : 'rootkit';
        groups.push({
          enemyId: heavyEscort,
          count: Math.round((4 + Math.min(10, tier * 2)) * laneScale),
          interval: heavyEscort === 'rootkit' ? 0.85 : 1.35,
          delay: 2.0,
          laneIndex: -1,
        });
        groups.push({
          enemyId: 'ddos',
          count: Math.round((20 + Math.min(35, tier * 6)) * laneScale),
          interval: 0.2,
          delay: 5.5,
          laneIndex: -1,
        });
      }
    } else {
      const composed = this.composeProceduralWave(waveNumber, laneCount, forecast.bossId as ApexBossId);
      title = composed.title;
      groups.push(...composed.groups);
    }

    return {
      waveNumber,
      title,
      reward: baseClkReward,
      dataReward: baseDataReward,
      anomalyId,
      isBossWave,
      isMiniBossWave,
      groups,
    };
  }

  public getPreview(waveNumber: number): WavePreview {
    const def = this.getWaveDefinition(waveNumber);
    const mapKey = new Map<string, WavePreviewItem>();
    const laneSet = new Set<number>();
    const laneCount = this.map.lanes.length;

    for (const group of def.groups) {
      const key = `${group.enemyId}_${group.isMiniBoss ? 'mb' : 'std'}`;
      const existing = mapKey.get(key);
      if (existing) {
        existing.count += group.count;
      } else {
        mapKey.set(key, {
          enemyId: group.enemyId,
          count: group.count,
          isBoss: Boolean(ENEMIES_BY_ID[group.enemyId].isBoss),
          isMiniBoss: Boolean(group.isMiniBoss),
        });
      }

      if (group.laneIndex < 0) {
        for (let i = 0; i < laneCount; i++) laneSet.add(i);
      } else {
        laneSet.add(group.laneIndex % laneCount);
      }
    }

    const items = Array.from(mapKey.values()).sort(
      (a, b) =>
        Number(b.isBoss) - Number(a.isBoss) ||
        Number(b.isMiniBoss) - Number(a.isMiniBoss) ||
        b.count - a.count
    );

    return {
      waveNumber,
      title: def.title,
      anomalyId: def.anomalyId,
      activeLanes: Array.from(laneSet).sort((a, b) => a - b),
      items,
      isBossWave: def.isBossWave,
      isMiniBossWave: def.isMiniBossWave,
    };
  }

  public enqueueWave(waveNumber: number): WaveDefinition {
    const def = this.getWaveDefinition(waveNumber);
    const scaling = this.getScalingForWave(waveNumber);
    const anomaly = def.anomalyId ? ANOMALIES_BY_ID[def.anomalyId] : undefined;
    const laneCount = this.map.lanes.length;
    const intervalMult = anomaly?.spawnIntervalMult ?? 1;

    for (const group of def.groups) {
      const isBoss = Boolean(ENEMIES_BY_ID[group.enemyId].isBoss);
      const isMiniBoss = Boolean(group.isMiniBoss);
      const tutorialEasing = this.isTutorialRun && waveNumber <= 10;

      // Normalize boss and mini-boss chassis durability so shuffled bosses keep fair Sector difficulty
      let hpMult = scaling.hpMult * (tutorialEasing ? 0.76 : 1);
      let shieldMult = scaling.shieldMult * (tutorialEasing ? 0.72 : 1);

      if (isBoss) {
        const bossMeta = BOSS_FACTION_INFO[group.enemyId as ApexBossId];
        const sectorFactor =
          waveNumber === 10
            ? tutorialEasing
              ? 0.28
              : 0.38
            : scaling.hpMult * (waveNumber >= 30 ? 1.55 : 1.25);
        const shieldSectorFactor =
          waveNumber === 10
            ? tutorialEasing
              ? 0.25
              : 0.35
            : scaling.shieldMult * (waveNumber >= 30 ? 1.4 : 1.15);
        hpMult = sectorFactor * (bossMeta?.hpNorm ?? 1);
        shieldMult = shieldSectorFactor * (bossMeta?.shieldNorm ?? 1);
      } else if (isMiniBoss) {
        const mbMeta = MINI_BOSS_META[group.enemyId];
        hpMult = scaling.hpMult * (mbMeta?.hpFactor ?? 2.0) * (tutorialEasing ? 0.76 : 1);
        shieldMult = scaling.shieldMult * (mbMeta?.shieldFactor ?? 1.4) * (tutorialEasing ? 0.72 : 1);
      }

      const tutorialSpeedFactor = tutorialEasing ? 0.9 : 1;

      for (let i = 0; i < group.count; i++) {
        const laneIndex = group.laneIndex < 0 ? i % laneCount : group.laneIndex % laneCount;
        this.queue.push({
          timeRemaining: group.delay + i * group.interval * intervalMult,
          enemyId: group.enemyId,
          laneIndex,
          hpMult,
          shieldMult,
          speedMult:
            (isBoss
              ? Math.min(1.15, scaling.speedMult)
              : scaling.speedMult * (isMiniBoss ? 0.86 : 1)) * tutorialSpeedFactor,
          waveNumber,
          isMiniBoss,
          anomalyId: def.anomalyId,
        });
      }
    }

    this.activeWaveRewards.set(waveNumber, { clk: def.reward, data: def.dataReward });
    return def;
  }

  public step(dt: number): SpawnInstruction[] {
    if (this.queue.length === 0) return [];
    const ready: SpawnInstruction[] = [];
    const remaining: ScheduledSpawn[] = [];

    for (const item of this.queue) {
      item.timeRemaining -= dt;
      if (item.timeRemaining <= 0) {
        ready.push({
          enemyId: item.enemyId,
          laneIndex: item.laneIndex,
          hpMult: item.hpMult,
          shieldMult: item.shieldMult,
          speedMult: item.speedMult,
          waveNumber: item.waveNumber,
          isMiniBoss: item.isMiniBoss,
          anomalyId: item.anomalyId,
        });
      } else {
        remaining.push(item);
      }
    }

    this.queue = remaining;
    return ready;
  }

  public hasPendingSpawns(): boolean {
    return this.queue.length > 0;
  }

  public consumePendingRewards(): { clk: number; data: number } {
    let clk = 0;
    let data = 0;
    for (const reward of this.activeWaveRewards.values()) {
      clk += reward.clk;
      data += reward.data;
    }
    this.activeWaveRewards.clear();
    return { clk, data };
  }
}
