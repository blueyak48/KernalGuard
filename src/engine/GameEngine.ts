import { ABILITIES_BY_ID } from '../data/abilities';
import { ANOMALIES_BY_ID } from '../data/anomalies';
import { computeBiosDataMultiplier } from '../data/bios';
import { ENEMIES_BY_ID } from '../data/enemies';
import { MAPS_BY_ID } from '../data/maps';
import { PAD_MODIFIER_LIST } from '../data/padModifiers';
import {
  computeRunModifiers,
  createBaseRunModifiers,
  PATCHES_BY_ID,
  rollPatchChoices,
} from '../data/patches';
import { buildResearchProfile, DEFAULT_RESEARCH_NODES } from '../data/research';
import { getTowerTierStats, TOWERS_BY_ID } from '../data/towers';
import type {
  AbilityId,
  AbilityRuntime,
  AnomalyId,
  BiosModifierId,
  EnemyInstance,
  EnemyTypeId,
  GameEvent,
  GamePhase,
  HazardZone,
  MapDefinition,
  MapId,
  PadDefinition,
  PadModifierId,
  PendingDraft,
  ProjectileInstance,
  ResearchProfile,
  RunModifiers,
  RunStats,
  SavedRunSnapshot,
  SectorForecast,
  TargetPriority,
  TowerInstance,
  TowerTypeId,
  UpgradeBranch,
  Vec2,
  WavePreview,
} from '../types/game';
import { AbilitySystem } from './AbilitySystem';
import {
  applyDamageToEnemy,
  findChainTargets,
  isEnemyTargetable,
  recomputeTowerAuras,
  selectTowerTarget,
  updateStealthDetection,
} from './CombatSystem';
import { CompiledLane, compileLane, distSq, sampleLane } from './PathUtils';
import { WaveDirector } from './WaveDirector';

export type GameEventListener = (event: GameEvent) => void;

const FIXED_DT = 1 / 60;
const AUTO_WAVE_DELAY = 14;
const EARLY_CALL_MAX_BONUS = 6;
const PRIORITY_ORDER: TargetPriority[] = ['first', 'strong', 'last', 'close'];
export const SOCKET_UNLOCK_COSTS = [50, 90, 140, 210, 300, 420, 560, 720];
const TUTORIAL_PROTECTED_PADS = new Set([
  'n2',
  'n3',
  'n4',
  'n5',
  'n6',
  'n7',
  'n8',
  'n9',
  'n11',
  'n12',
  'n13',
  'n14',
  'n15',
]);

export class GameEngine {
  public map: MapDefinition;
  public compiledLanes: CompiledLane[] = [];
  public research: ResearchProfile;
  public phase: GamePhase = 'menu';
  public clk = 0;
  public integrity = 20;
  public maxIntegrity = 20;
  public score = 0;
  public waveNumber = 0;
  /** Threat Data accumulated in the current 10-wave sector — lost on Kernel Panic, banked at CPU% on Apex Boss clear! */
  public unbankedData = 0;
  /** Permanent Threat Data already safely banked at Apex Checkpoints during this run. */
  public totalBankedThisRun = 0;
  public speed: 1 | 2 | 3 = 1;
  public paused = false;
  public elapsedTime = 0;
  public nextWaveCountdown = 0;
  public currentAnomalyId: AnomalyId | undefined = undefined;

  public activePatchIds: string[] = [];
  public activeBiosIds: BiosModifierId[] = [];
  public disabledPadIds: string[] = [];
  public lockedPadIds: string[] = [];
  public unlockedPadCount = 0;
  public padModifiers: Record<string, PadModifierId> = {};
  public runSeed = 0x5f3759df;
  public isTutorialRun = false;
  public modifiers: RunModifiers = createBaseRunModifiers();
  public pendingDraft: PendingDraft | null = null;
  public rerollsLeft = 1;

  public towers: TowerInstance[] = [];
  public enemies: EnemyInstance[] = [];
  public projectiles: ProjectileInstance[] = [];
  public hazards: HazardZone[] = [];
  public stats: RunStats = this.emptyStats();

  private waveDirector: WaveDirector;
  private abilitySystem: AbilitySystem;
  private listeners = new Set<GameEventListener>();
  private idCounter = 1;
  private accumulator = 0;
  private waveInProgress = false;
  private waveElapsed = 0;
  private rngState = 0x5f3759df;

  constructor(initialMapId: MapId = 'nic01', research?: ResearchProfile) {
    this.map = MAPS_BY_ID[initialMapId];
    this.research = research ?? buildResearchProfile(DEFAULT_RESEARCH_NODES);
    this.compiledLanes = this.map.lanes.map(compileLane);
    this.waveDirector = new WaveDirector(this.map);
    this.abilitySystem = new AbilitySystem();
  }

  private emptyStats(): RunStats {
    return {
      enemiesTerminated: 0,
      bossesTerminated: 0,
      miniBossesTerminated: 0,
      totalClkEarned: 0,
      totalDamageDealt: 0,
      towersBuilt: 0,
      abilitiesUsed: 0,
      wavesCleared: 0,
      patchesDrafted: 0,
    };
  }

  private nextId(prefix: string): string {
    return `${prefix}_${this.idCounter++}`;
  }

  private nextRandom(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 0xffffffff;
  }

  public on(listener: GameEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  public hasBiosModifier(id: BiosModifierId): boolean {
    return this.activeBiosIds.includes(id);
  }

  public isPadDisabled(padId: string): boolean {
    return this.disabledPadIds.includes(padId);
  }

  public isPadLocked(padId: string): boolean {
    return this.lockedPadIds.includes(padId);
  }

  public getNextPadUnlockCost(): number {
    if (this.unlockedPadCount < SOCKET_UNLOCK_COSTS.length) {
      return SOCKET_UNLOCK_COSTS[this.unlockedPadCount];
    }
    const extra = this.unlockedPadCount - SOCKET_UNLOCK_COSTS.length + 1;
    return SOCKET_UNLOCK_COSTS[SOCKET_UNLOCK_COSTS.length - 1] + extra * 200;
  }

  public unlockPad(padId: string): boolean {
    if (this.phase !== 'playing') return false;
    if (this.isPadDisabled(padId)) return false;
    const idx = this.lockedPadIds.indexOf(padId);
    if (idx < 0) return false;
    const pad = this.getPadById(padId);
    if (!pad) return false;

    const cost = this.getNextPadUnlockCost();
    if (this.clk < cost) return false;

    this.clk -= cost;
    this.lockedPadIds.splice(idx, 1);
    this.unlockedPadCount += 1;

    this.emit({ type: 'padUnlocked', pos: { x: pad.x, y: pad.y }, padId: pad.id, cost });
    this.emit({
      type: 'floatingText',
      pos: { x: pad.x, y: pad.y - 18 },
      text: `${pad.label} POWERED`,
      color: '#22d3ee',
    });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public getPadModifier(padId: string): PadModifierId | undefined {
    return this.padModifiers[padId];
  }

  public getCurrentSectorForecast(): SectorForecast {
    const nextWave = this.waveInProgress ? this.waveNumber : this.waveNumber + 1;
    const sectorNumber = Math.floor((Math.max(1, nextWave) - 1) / 10) + 1;
    return this.waveDirector.getSectorForecast(sectorNumber);
  }

  public startMap(
    mapId: MapId,
    researchProfile?: ResearchProfile,
    biosModifiers: BiosModifierId[] = [],
    opts: { seed?: number; isTutorialRun?: boolean } = {}
  ): void {
    if (researchProfile) {
      this.research = researchProfile;
    }
    this.map = MAPS_BY_ID[mapId];
    this.compiledLanes = this.map.lanes.map(compileLane);

    const rawSeed =
      opts.seed !== undefined
        ? opts.seed >>> 0
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
    this.runSeed = rawSeed || 0x5f3759df;
    this.isTutorialRun = Boolean(opts.isTutorialRun);
    this.rngState = this.runSeed;

    this.waveDirector.reset(this.map, {
      seed: this.runSeed,
      isTutorialRun: this.isTutorialRun,
    });
    this.abilitySystem.reset();

    this.phase = 'playing';
    this.clk = this.map.startingClk + this.research.startingClkBonus;
    this.maxIntegrity = this.map.maxIntegrity + this.research.maxIntegrityBonus;
    this.integrity = this.maxIntegrity;
    this.score = 0;
    this.waveNumber = 0;
    this.unbankedData = 0;
    this.totalBankedThisRun = 0;
    this.paused = false;
    this.speed = 1;
    this.elapsedTime = 0;
    this.accumulator = 0;
    this.waveInProgress = false;
    this.waveElapsed = 0;
    this.nextWaveCountdown = 0;
    this.currentAnomalyId = undefined;

    this.activePatchIds = [];
    this.activeBiosIds = Array.from(new Set(biosModifiers));
    this.disabledPadIds = [];
    this.lockedPadIds = [];
    this.unlockedPadCount = 0;
    this.padModifiers = {};
    this.modifiers = createBaseRunModifiers();
    this.pendingDraft = null;
    this.rerollsLeft = 1 + this.research.bonusRerolls;

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.hazards = [];
    this.stats = this.emptyStats();
    this.idCounter = 1;

    // BIOS Dead Sockets: deterministically short out 4 random pads from runSeed
    if (this.hasBiosModifier('bios_sockets')) {
      const pool = this.map.pads.map((p) => p.id);
      const count = Math.min(4, Math.max(0, pool.length - 6));
      for (let i = 0; i < count; i++) {
        const idx = Math.floor(this.nextRandom() * pool.length);
        this.disabledPadIds.push(pool[idx]);
        pool.splice(idx, 1);
      }
    }

    // Overclocked Socket Pads: deterministically assign 4 distinct trait sockets to non-shorted pads
    const availablePads = this.map.pads
      .map((p) => p.id)
      .filter((id) => !this.disabledPadIds.includes(id));
    let padRngState = (this.runSeed ^ 0xa5a51337) >>> 0 || 1;
    const nextPadRand = (): number => {
      padRngState = (padRngState + 0x6d2b79f5) >>> 0;
      let t = Math.imul(padRngState ^ (padRngState >>> 15), 1 | padRngState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = availablePads.length - 1; i > 0; i--) {
      const j = Math.floor(nextPadRand() * (i + 1));
      [availablePads[i], availablePads[j]] = [availablePads[j], availablePads[i]];
    }
    const modCount = Math.min(PAD_MODIFIER_LIST.length, availablePads.length);
    for (let i = 0; i < modCount; i++) {
      this.padModifiers[availablePads[i]] = PAD_MODIFIER_LIST[i].id;
    }

    // Seeded Sealed Sockets (~40% of non-shorted pads, including 2 of the 4 Overclocked pads; Tutorial core island stays open)
    const targetLocked = Math.max(
      2,
      Math.min(availablePads.length - 6, Math.round(availablePads.length * 0.4))
    );
    const isProtected = (padId: string): boolean =>
      this.isTutorialRun && this.map.id === 'nic01' && TUTORIAL_PROTECTED_PADS.has(padId);

    const shuffleIds = (ids: string[]): string[] => {
      const arr = [...ids];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(nextPadRand() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const overclockedSealable = shuffleIds(
      Object.keys(this.padModifiers).filter((id) => !isProtected(id))
    );
    const standardSealable = shuffleIds(
      availablePads.filter((id) => !this.padModifiers[id] && !isProtected(id))
    );

    const sealedOverclock = overclockedSealable.slice(0, Math.min(2, targetLocked));
    const remainingNeeded = Math.max(0, targetLocked - sealedOverclock.length);
    const sealedStandard = standardSealable.slice(0, remainingNeeded);
    this.lockedPadIds = [...sealedOverclock, ...sealedStandard];

    this.emit({ type: 'stateChanged' });
  }

  public resumeRun(snapshot: SavedRunSnapshot, researchProfile: ResearchProfile): void {
    this.research = researchProfile;
    this.map = MAPS_BY_ID[snapshot.mapId];
    this.compiledLanes = this.map.lanes.map(compileLane);
    this.runSeed =
      typeof snapshot.runSeed === 'number' && snapshot.runSeed > 0
        ? snapshot.runSeed >>> 0
        : (snapshot.rngState >>> 0) || 0x5f3759df;
    this.isTutorialRun = Boolean(snapshot.isTutorialRun);
    this.waveDirector.reset(this.map, {
      seed: this.runSeed,
      isTutorialRun: this.isTutorialRun,
    });
    this.abilitySystem.importCooldowns(snapshot.abilityCooldowns);

    this.clk = snapshot.clk;
    this.maxIntegrity = snapshot.maxIntegrity;
    this.integrity = snapshot.integrity;
    this.score = snapshot.score;
    this.waveNumber = snapshot.waveNumber;
    this.unbankedData = snapshot.unbankedData ?? 0;
    this.totalBankedThisRun = snapshot.totalBankedThisRun ?? 0;
    this.rerollsLeft = snapshot.rerollsLeft;
    this.activePatchIds = [...snapshot.activePatchIds];
    this.activeBiosIds = Array.isArray(snapshot.activeBiosIds) ? [...snapshot.activeBiosIds] : [];
    this.disabledPadIds = Array.isArray(snapshot.disabledPadIds) ? [...snapshot.disabledPadIds] : [];
    this.lockedPadIds = Array.isArray(snapshot.lockedPadIds) ? [...snapshot.lockedPadIds] : [];
    this.unlockedPadCount =
      typeof snapshot.unlockedPadCount === 'number' ? Math.max(0, Math.floor(snapshot.unlockedPadCount)) : 0;
    this.padModifiers = snapshot.padModifiers ? { ...snapshot.padModifiers } : {};
    this.modifiers = computeRunModifiers(this.activePatchIds);
    this.pendingDraft = snapshot.pendingDraft
      ? { ...snapshot.pendingDraft, choices: [...snapshot.pendingDraft.choices] }
      : null;
    this.stats = { ...snapshot.stats };
    this.rngState = snapshot.rngState || 0x5f3759df;

    this.paused = false;
    this.speed = 1;
    this.elapsedTime = 0;
    this.accumulator = 0;
    this.waveInProgress = false;
    this.waveElapsed = 0;
    this.nextWaveCountdown = 0;
    this.currentAnomalyId = undefined;
    this.enemies = [];
    this.projectiles = [];
    this.hazards = [];
    this.idCounter = 1;

    this.towers = [];
    for (const saved of snapshot.towers) {
      const pad = this.getPadById(saved.padId);
      if (!pad) continue;
      this.towers.push({
        id: this.nextId('twr'),
        typeId: saved.typeId,
        padId: saved.padId,
        pos: { x: pad.x, y: pad.y },
        tier: saved.tier,
        branch: saved.branch,
        priority: saved.priority,
        totalInvested: saved.totalInvested,
        cooldown: 0,
        angle: 0,
        recoil: 0,
        jammedTimer: 0,
        kills: saved.kills,
        totalDamage: saved.totalDamage,
        effectiveFireRateMult: 1,
        effectiveRangeMult: 1,
        effectiveBountyMult: 1,
        buffedByIds: [],
      });
    }

    recomputeTowerAuras(this.towers, false, this.modifiers, this.padModifiers);
    this.phase = this.pendingDraft ? 'drafting' : 'playing';

    if (this.pendingDraft) {
      this.emit({ type: 'draftAvailable', draft: this.pendingDraft });
    }
    this.emit({ type: 'stateChanged' });
  }

  /** Apply newly purchased R&D unlocks/hardware live during a Post-Apex Checkpoint! */
  public applyLiveResearch(newProfile: ResearchProfile): void {
    const prevMaxHpBonus = this.research.maxIntegrityBonus;
    const prevRerolls = this.research.bonusRerolls;
    this.research = newProfile;

    const hpDelta = newProfile.maxIntegrityBonus - prevMaxHpBonus;
    if (hpDelta !== 0) {
      this.maxIntegrity = Math.max(5, this.maxIntegrity + hpDelta);
      if (hpDelta > 0 && !this.hasBiosModifier('bios_no_heal')) {
        this.integrity = Math.min(this.maxIntegrity, this.integrity + hpDelta);
      } else {
        this.integrity = Math.min(this.maxIntegrity, this.integrity);
      }
    }

    const rerollDelta = newProfile.bonusRerolls - prevRerolls;
    if (rerollDelta !== 0) {
      this.rerollsLeft = Math.max(0, this.rerollsLeft + rerollDelta);
    }

    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );
    this.emit({ type: 'stateChanged' });
  }

  /** Re-roll the current checkpoint's initial choices once after unlocking new towers in Stage 1 R&D Lab. */
  public refreshDraftChoicesForUnlockedTowers(): void {
    if (this.phase !== 'drafting' || !this.pendingDraft) return;
    const nextChoices = rollPatchChoices(
      this.research,
      this.activePatchIds,
      this.pendingDraft.isBossDraft,
      () => this.nextRandom(),
      3
    );
    if (nextChoices.length > 0) {
      this.pendingDraft = {
        ...this.pendingDraft,
        choices: nextChoices,
      };
    }
  }

  public exportSnapshot(): SavedRunSnapshot {
    return {
      mapId: this.map.id,
      runSeed: this.runSeed,
      isTutorialRun: this.isTutorialRun,
      waveNumber: this.waveNumber,
      clk: this.clk,
      integrity: this.integrity,
      maxIntegrity: this.maxIntegrity,
      score: this.score,
      unbankedData: this.unbankedData,
      totalBankedThisRun: this.totalBankedThisRun,
      rerollsLeft: this.rerollsLeft,
      activePatchIds: [...this.activePatchIds],
      activeBiosIds: [...this.activeBiosIds],
      disabledPadIds: [...this.disabledPadIds],
      lockedPadIds: [...this.lockedPadIds],
      unlockedPadCount: this.unlockedPadCount,
      padModifiers: { ...this.padModifiers },
      pendingDraft: this.pendingDraft
        ? { ...this.pendingDraft, choices: [...this.pendingDraft.choices] }
        : null,
      towers: this.towers.map((t) => ({
        typeId: t.typeId,
        padId: t.padId,
        tier: t.tier,
        branch: t.branch,
        priority: t.priority,
        totalInvested: t.totalInvested,
        kills: t.kills,
        totalDamage: t.totalDamage,
      })),
      stats: { ...this.stats },
      rngState: this.rngState,
      abilityCooldowns: this.abilitySystem.exportCooldowns(),
    };
  }

  /** Fraction of unbanked sector DATA that will bank if an Apex Boss is cleared at current CPU Integrity %. */
  public getExtractionRatio(): number {
    return Math.max(0, Math.min(1, this.integrity / Math.max(1, this.maxIntegrity)));
  }

  public getProjectedCheckpointData(): number {
    return Math.round(this.unbankedData * this.getExtractionRatio());
  }

  /** Cleanly conclude a run ONLY while parked at a Post-Apex Checkpoint (after banking). */
  public finishRunAtCheckpoint(): boolean {
    if (this.phase !== 'drafting' || !this.pendingDraft) return false;
    this.phase = 'extracted';
    this.pendingDraft = null;
    this.emit({
      type: 'extracted',
      totalBankedThisRun: this.totalBankedThisRun,
      score: this.score,
      wave: this.stats.wavesCleared,
    });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.paused = false;
    this.pendingDraft = null;
    this.emit({ type: 'stateChanged' });
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.emit({ type: 'stateChanged' });
  }

  public togglePause(): void {
    if (this.phase !== 'playing') return;
    this.setPaused(!this.paused);
  }

  public cycleSpeed(): 1 | 2 | 3 {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1;
    this.emit({ type: 'stateChanged' });
    return this.speed;
  }

  public setSpeed(speed: 1 | 2 | 3): void {
    this.speed = speed;
    this.emit({ type: 'stateChanged' });
  }

  public getAbilities(): AbilityRuntime[] {
    return this.abilitySystem.getAll();
  }

  public isGlobalOverclockActive(): boolean {
    return this.abilitySystem.isGlobalOverclockActive();
  }

  public isTowerUnlocked(typeId: TowerTypeId): boolean {
    return this.research.unlockedTowers[typeId];
  }

  public getMaxUnlockedTier(typeId: TowerTypeId): 0 | 1 | 2 | 3 {
    return this.research.maxTierByTower[typeId];
  }

  public isAbilityUnlocked(id: AbilityId): boolean {
    return this.research.unlockedAbilities[id];
  }

  public getBiosDataMultiplier(): number {
    return computeBiosDataMultiplier(this.activeBiosIds);
  }

  public getTotalDataMultiplier(): number {
    return (
      this.map.dataMultiplier *
      this.research.dataYieldMult *
      this.modifiers.dataYieldMult *
      this.getBiosDataMultiplier()
    );
  }

  public getNextWavePreview(): WavePreview {
    return this.waveDirector.getPreview(this.waveNumber + 1);
  }

  public isWaveInProgress(): boolean {
    return this.waveInProgress;
  }

  public canStartNextWave(): boolean {
    if (this.phase !== 'playing') return false;
    if (!this.waveInProgress) return true;
    // Never allow launching the next wave early during an Apex Boss wave (W10, W20, W30...) or while an Apex Boss is alive
    if (this.waveNumber > 0 && this.waveNumber % 10 === 0) return false;
    if (this.enemies.some((e) => e.isBoss && e.hp > 0)) return false;
    return !this.waveDirector.hasPendingSpawns() && this.waveElapsed >= 3.0;
  }

  public getEarlyWaveBonus(): number {
    if (!this.canStartNextWave() || this.waveNumber === 0) return 0;
    if (this.nextWaveCountdown > 0) {
      return Math.max(2, Math.round((this.nextWaveCountdown / AUTO_WAVE_DELAY) * EARLY_CALL_MAX_BONUS));
    }
    if (this.waveInProgress && this.enemies.length > 0) {
      return EARLY_CALL_MAX_BONUS;
    }
    return 0;
  }

  public startNextWave(): boolean {
    if (!this.canStartNextWave()) return false;

    const earlyBonus = this.getEarlyWaveBonus();
    if (earlyBonus > 0) {
      this.clk += earlyBonus;
      this.stats.totalClkEarned += earlyBonus;
      this.score += earlyBonus * 2;
      this.emit({
        type: 'floatingText',
        pos: { x: this.map.cpuPos.x - 45, y: this.map.cpuPos.y - 45 },
        text: `+${earlyBonus} EARLY CLK`,
        color: '#facc15',
      });
    }

    this.waveNumber += 1;
    this.waveInProgress = true;
    this.waveElapsed = 0;
    this.nextWaveCountdown = 0;

    const def = this.waveDirector.enqueueWave(this.waveNumber);
    this.currentAnomalyId = def.anomalyId;

    this.emit({
      type: 'waveStarted',
      waveNumber: this.waveNumber,
      isBossWave: def.isBossWave,
      isMiniBossWave: def.isMiniBossWave,
      title: def.title,
      anomalyId: def.anomalyId,
      earlyBonus,
    });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public selectPatch(patchId: string): boolean {
    if (this.phase !== 'drafting' || !this.pendingDraft) return false;
    if (!this.pendingDraft.choices.includes(patchId)) return false;
    const def = PATCHES_BY_ID[patchId];
    if (!def) return false;

    this.activePatchIds.push(patchId);
    this.stats.patchesDrafted += 1;
    this.modifiers = computeRunModifiers(this.activePatchIds);

    const noHeal = this.hasBiosModifier('bios_no_heal');
    const eff = def.effects;
    if (eff.maxIntegrityDelta) {
      this.maxIntegrity = Math.max(5, this.maxIntegrity + eff.maxIntegrityDelta);
      if (eff.maxIntegrityDelta > 0 && !noHeal) {
        this.integrity = Math.min(this.maxIntegrity, this.integrity + eff.maxIntegrityDelta);
      } else {
        this.integrity = Math.min(this.maxIntegrity, this.integrity);
      }
    }
    if (eff.instantHeal && !noHeal) {
      this.integrity = Math.min(this.maxIntegrity, this.integrity + eff.instantHeal);
    }
    if (eff.instantClk) {
      this.clk += eff.instantClk;
      this.stats.totalClkEarned += eff.instantClk;
    }

    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );
    this.pendingDraft = null;
    this.phase = 'playing';
    // Pause auto-countdown after an Apex Checkpoint so player has breathing room to mount newly researched modules
    this.nextWaveCountdown = 0;

    this.emit({ type: 'patchApplied', patchId });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public rerollDraft(): boolean {
    if (this.phase !== 'drafting' || !this.pendingDraft) return false;
    if (this.rerollsLeft <= 0) return false;

    this.rerollsLeft -= 1;
    const nextChoices = rollPatchChoices(
      this.research,
      this.activePatchIds,
      this.pendingDraft.isBossDraft,
      () => this.nextRandom(),
      3
    );
    this.pendingDraft = {
      ...this.pendingDraft,
      choices: nextChoices,
    };
    this.emit({ type: 'draftAvailable', draft: this.pendingDraft });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public getPadById(padId: string): PadDefinition | undefined {
    return this.map.pads.find((p) => p.id === padId);
  }

  public getTowerAtPad(padId: string): TowerInstance | undefined {
    return this.towers.find((t) => t.padId === padId);
  }

  public getTowerById(towerId: string): TowerInstance | undefined {
    return this.towers.find((t) => t.id === towerId);
  }

  public placeTower(padId: string, typeId: TowerTypeId): TowerInstance | null {
    if (this.phase !== 'playing') return null;
    if (!this.research.unlockedTowers[typeId]) return null;
    if (this.isPadDisabled(padId)) return null;
    if (this.isPadLocked(padId)) return null;
    const pad = this.getPadById(padId);
    if (!pad) return null;
    if (this.getTowerAtPad(padId)) return null;

    const def = TOWERS_BY_ID[typeId];
    const cost = def.tier1.cost;
    if (this.clk < cost) return null;

    this.clk -= cost;
    const tower: TowerInstance = {
      id: this.nextId('twr'),
      typeId,
      padId: pad.id,
      pos: { x: pad.x, y: pad.y },
      tier: 1,
      priority: 'first',
      totalInvested: cost,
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

    this.towers.push(tower);
    this.stats.towersBuilt += 1;
    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );

    this.emit({ type: 'towerPlaced', tower });
    this.emit({ type: 'stateChanged' });
    return tower;
  }

  public upgradeTower(towerId: string, branch?: UpgradeBranch): boolean {
    if (this.phase !== 'playing') return false;
    const tower = this.getTowerById(towerId);
    if (!tower || tower.tier >= 3) return false;

    let nextTier: 2 | 3;
    let chosenBranch: UpgradeBranch | undefined;
    if (tower.tier === 1) {
      nextTier = 2;
    } else {
      if (!branch) return false;
      nextTier = 3;
      chosenBranch = branch;
    }

    if (nextTier > this.research.maxTierByTower[tower.typeId]) {
      return false;
    }

    const nextStats = getTowerTierStats(tower.typeId, nextTier, chosenBranch);
    if (this.clk < nextStats.cost) return false;

    this.clk -= nextStats.cost;
    tower.tier = nextTier;
    tower.branch = chosenBranch;
    tower.totalInvested += nextStats.cost;
    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );

    this.emit({ type: 'towerUpgraded', tower });
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public getSellRefund(tower: TowerInstance): number {
    return Math.floor(tower.totalInvested * this.research.salvageRefundRatio);
  }

  public sellTower(towerId: string): number {
    if (this.phase !== 'playing') return 0;
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx < 0) return 0;

    const tower = this.towers[idx];
    const refund = this.getSellRefund(tower);
    this.towers.splice(idx, 1);
    this.clk += refund;
    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );

    this.emit({ type: 'towerSold', pos: { ...tower.pos }, refund });
    this.emit({
      type: 'floatingText',
      pos: { x: tower.pos.x, y: tower.pos.y - 16 },
      text: `+${refund} CLK`,
      color: '#facc15',
    });
    this.emit({ type: 'stateChanged' });
    return refund;
  }

  public setTowerPriority(towerId: string, priority: TargetPriority): boolean {
    const tower = this.getTowerById(towerId);
    if (!tower) return false;
    tower.priority = priority;
    this.emit({ type: 'stateChanged' });
    return true;
  }

  public cycleTowerPriority(towerId: string): TargetPriority | null {
    const tower = this.getTowerById(towerId);
    if (!tower) return null;
    const idx = PRIORITY_ORDER.indexOf(tower.priority);
    tower.priority = PRIORITY_ORDER[(idx + 1) % PRIORITY_ORDER.length];
    this.emit({ type: 'stateChanged' });
    return tower.priority;
  }

  public getAbilityCost(id: AbilityId): number {
    return ABILITIES_BY_ID[id].clkCost;
  }

  public triggerAbility(id: AbilityId, targetPos?: Vec2): boolean {
    if (this.phase !== 'playing') return false;
    if (!this.research.unlockedAbilities[id]) return false;
    const def = ABILITIES_BY_ID[id];
    if (def.targeted && !targetPos) return false;
    const cost = this.getAbilityCost(id);
    if (this.clk < cost) return false;
    if (!this.abilitySystem.activate(id, this.research.abilityCooldownMult)) return false;

    this.clk -= cost;
    this.stats.abilitiesUsed += 1;

    if (id === 'purge' && targetPos) {
      const rSq = def.radius * def.radius;
      const killedEnemies: EnemyInstance[] = [];
      const purgeDamage = def.damage * this.research.baseDamageMult * this.modifiers.globalDamageMult;
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        if (distSq(enemy.pos, targetPos) <= rSq) {
          enemy.stunTimer = Math.max(enemy.stunTimer, def.stunDuration);
          enemy.revealedTimer = Math.max(enemy.revealedTimer, 3.0);
          const res = applyDamageToEnemy(enemy, purgeDamage, { ignoreArmor: true, shieldMultiplier: 1.5 });
          this.stats.totalDamageDealt += res.totalDealt;
          if (res.killed) killedEnemies.push(enemy);
        }
      }
      for (const dead of killedEnemies) {
        this.handleEnemyDeath(dead, this.modifiers.bountyMult);
      }
      this.emit({ type: 'explosion', pos: targetPos, radius: def.radius, color: def.accentColor, heavy: true });
      this.emit({ type: 'abilityUsed', abilityId: id, pos: targetPos, radius: def.radius });
    } else if (id === 'overclock') {
      recomputeTowerAuras(this.towers, true, this.modifiers, this.padModifiers);
      this.emit({ type: 'abilityUsed', abilityId: id });
    } else if (id === 'sandbox' && targetPos) {
      this.hazards.push({
        id: this.nextId('hz'),
        kind: 'sandbox',
        pos: { ...targetPos },
        radius: def.radius,
        remaining: def.duration,
        duration: def.duration,
        dps: def.damage,
      });
      this.emit({ type: 'abilityUsed', abilityId: id, pos: targetPos, radius: def.radius });
    }

    this.emit({ type: 'stateChanged' });
    return true;
  }

  public update(frameDeltaSec: number): void {
    if (this.phase !== 'playing' || this.paused) return;
    const clamped = Math.min(0.1, Math.max(0, frameDeltaSec));
    this.accumulator += clamped * this.speed;

    while (this.accumulator >= FIXED_DT) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      if (this.phase !== 'playing') {
        this.accumulator = 0;
        break;
      }
    }
  }

  public step(dt: number): void {
    if (this.phase !== 'playing') return;

    this.elapsedTime += dt;
    this.abilitySystem.step(dt);
    recomputeTowerAuras(
      this.towers,
      this.abilitySystem.isGlobalOverclockActive(),
      this.modifiers,
      this.padModifiers
    );

    if (!this.waveInProgress && this.nextWaveCountdown > 0) {
      this.nextWaveCountdown = Math.max(0, this.nextWaveCountdown - dt);
      if (this.nextWaveCountdown <= 0) {
        this.startNextWave();
      }
    }

    if (this.waveInProgress) {
      this.waveElapsed += dt;
      const spawns = this.waveDirector.step(dt);
      for (const sp of spawns) {
        this.spawnEnemy(sp.enemyId, sp.laneIndex, 0, sp.hpMult, sp.shieldMult, sp.speedMult, {
          isMiniBoss: sp.isMiniBoss,
          anomalyId: sp.anomalyId,
        });
      }
    }

    updateStealthDetection(this.towers, this.enemies, this.hazards, this.modifiers);
    this.stepHazards(dt);
    this.stepEnemies(dt);
    if (this.phase !== 'playing') return;

    this.stepTowers(dt);
    this.stepProjectiles(dt);
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    if (this.waveInProgress && !this.waveDirector.hasPendingSpawns() && this.enemies.length === 0) {
      this.handleWaveCleared();
    }
  }

  /** Finish in-flight projectiles, hazard fadeouts, and turret recoil during post-Apex celebration delay. */
  public stepPostWaveVisuals(dt: number): void {
    if (this.phase !== 'drafting') return;
    const clamped = Math.min(0.05, Math.max(0, dt));
    for (const tower of this.towers) {
      if (tower.recoil > 0) tower.recoil = Math.max(0, tower.recoil - clamped * 5);
      if (tower.jammedTimer > 0) tower.jammedTimer = Math.max(0, tower.jammedTimer - clamped);
    }
    if (this.projectiles.length > 0) {
      this.stepProjectiles(clamped);
    }
    if (this.hazards.length > 0) {
      this.hazards = this.hazards.filter((hz) => {
        hz.remaining -= clamped;
        return hz.remaining > 0;
      });
    }
  }

  public spawnEnemy(
    typeId: EnemyTypeId,
    laneIndex: number,
    initialDistance = 0,
    hpMult = 1,
    shieldMult = 1,
    speedMult = 1,
    opts: { isMiniBoss?: boolean; anomalyId?: AnomalyId; bountyMult?: number } = {}
  ): EnemyInstance {
    const def = ENEMIES_BY_ID[typeId];
    const anomaly = opts.anomalyId ? ANOMALIES_BY_ID[opts.anomalyId] : undefined;
    const safeLane = Math.max(0, Math.min(this.compiledLanes.length - 1, laneIndex));
    const sample = sampleLane(this.compiledLanes[safeLane], initialDistance);

    const biosHpMult = this.hasBiosModifier('bios_hp') ? 1.25 : 1.0;
    const biosSpeedMult = this.hasBiosModifier('bios_speed') ? 1.2 : 1.0;

    const maxHp = Math.round(
      def.hp * hpMult * this.modifiers.enemyHpMult * biosHpMult * (anomaly?.hpMult ?? 1)
    );
    const bonusShield = anomaly?.shieldBonusRatio ? Math.round(maxHp * anomaly.shieldBonusRatio) : 0;
    const maxShield = Math.round(def.shield * shieldMult) + bonusShield;
    const armor = Math.min(0.75, def.armor + (anomaly?.armorBonus ?? 0) + (opts.isMiniBoss ? 0.1 : 0));
    const speed =
      def.speed * speedMult * this.modifiers.enemySpeedMult * biosSpeedMult * (anomaly?.speedMult ?? 1);
    const clkBounty = Math.max(
      1,
      Math.round(
        def.bounty *
          (anomaly?.clkBountyMult ?? 1) *
          (opts.isMiniBoss ? 2.0 : 1) *
          (opts.bountyMult ?? 1)
      )
    );
    const baseDataDrop = def.isBoss
      ? 25
      : opts.isMiniBoss
        ? 8
        : anomaly?.bonusDataPerKill ?? 0;

    const anomalyStealth = Boolean(
      anomaly?.stealthChance && !def.isBoss && this.nextRandom() < anomaly.stealthChance
    );
    const biosStealth = Boolean(
      this.hasBiosModifier('bios_stealth') &&
        this.waveNumber >= 4 &&
        !def.isBoss &&
        this.nextRandom() < 0.2
    );

    const enemy: EnemyInstance = {
      id: this.nextId('vir'),
      typeId,
      laneIndex: safeLane,
      distance: initialDistance,
      pos: sample.pos,
      angle: sample.angle,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      armor,
      baseSpeed: speed,
      bounty: clkBounty,
      dataBounty: baseDataDrop,
      score: def.score * (opts.isMiniBoss ? 3 : 1),
      breachDamage: opts.isMiniBoss ? Math.max(def.breachDamage + 2, 4) : def.breachDamage,
      stealthed: Boolean(def.stealthed) || anomalyStealth || biosStealth,
      revealedTimer: 0,
      slowFactor: 0,
      slowTimer: 0,
      stunTimer: 0,
      armorShred: 0,
      armorShredTimer: 0,
      vulnMultiplier: 1,
      vulnTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      shieldRegenTimer: def.shieldRegenDelay ?? 0,
      hitFlash: 0,
      isBoss: Boolean(def.isBoss),
      isMiniBoss: Boolean(opts.isMiniBoss),
      abilityTimer: def.isBoss ? 5.5 : 0,
      spawnedThresholds: [],
      cloakCycleTimer: 6.0,
    };

    this.enemies.push(enemy);
    return enemy;
  }

  public getEffectiveDamageMultiplier(typeId: TowerTypeId, padId?: string): number {
    const padMult = padId && this.padModifiers[padId] === 'damage' ? 1.2 : 1.0;
    return (
      this.research.baseDamageMult *
      this.modifiers.globalDamageMult *
      this.modifiers.towerDamageMult[typeId] *
      padMult
    );
  }

  private getEffectiveTowerDamage(tower: TowerInstance, baseDamage: number): number {
    return baseDamage * this.getEffectiveDamageMultiplier(tower.typeId, tower.padId);
  }

  private stepHazards(dt: number): void {
    const aliveHazards: HazardZone[] = [];

    for (const hz of this.hazards) {
      hz.remaining -= dt;
      const rSq = hz.radius * hz.radius;
      const sourceTower = hz.towerId ? this.getTowerById(hz.towerId) : undefined;

      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        if (distSq(enemy.pos, hz.pos) > rSq) continue;

        if (hz.kind === 'burn') {
          const res = applyDamageToEnemy(enemy, hz.dps * dt, {
            armorPierce: 0.45 + this.modifiers.globalArmorPierce,
            shieldMultiplier: this.modifiers.globalShieldMult,
          });
          this.stats.totalDamageDealt += res.totalDealt;
          if (sourceTower) sourceTower.totalDamage += res.totalDealt;
          if (res.killed) {
            if (sourceTower) sourceTower.kills += 1;
            this.handleEnemyDeath(enemy, sourceTower?.effectiveBountyMult ?? this.modifiers.bountyMult);
          }
        } else if (hz.kind === 'sandbox') {
          enemy.slowFactor = Math.max(enemy.slowFactor, 0.85);
          enemy.slowTimer = Math.max(enemy.slowTimer, 0.25);
          enemy.revealedTimer = Math.max(enemy.revealedTimer, 0.5);
          const res = applyDamageToEnemy(enemy, hz.dps * dt, {
            ignoreArmor: true,
            shieldMultiplier: 3.0 * this.modifiers.globalShieldMult,
          });
          this.stats.totalDamageDealt += res.totalDealt;
          if (res.killed) {
            this.handleEnemyDeath(enemy, this.modifiers.bountyMult);
          }
        }
      }

      if (hz.remaining > 0) aliveHazards.push(hz);
    }

    this.hazards = aliveHazards;
  }

  private stepEnemies(dt: number): void {
    const breached: EnemyInstance[] = [];

    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      const def = ENEMIES_BY_ID[enemy.typeId];

      if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      if (enemy.revealedTimer > 0) enemy.revealedTimer = Math.max(0, enemy.revealedTimer - dt);
      if (enemy.slowTimer > 0) {
        enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
        if (enemy.slowTimer <= 0) enemy.slowFactor = 0;
      }
      if (enemy.stunTimer > 0) enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
      if (enemy.armorShredTimer > 0) {
        enemy.armorShredTimer = Math.max(0, enemy.armorShredTimer - dt);
        if (enemy.armorShredTimer <= 0) enemy.armorShred = 0;
      }
      if (enemy.vulnTimer > 0) {
        enemy.vulnTimer = Math.max(0, enemy.vulnTimer - dt);
        if (enemy.vulnTimer <= 0) enemy.vulnMultiplier = 1;
      }

      if (enemy.burnTimer > 0) {
        enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
        const res = applyDamageToEnemy(enemy, enemy.burnDps * dt, { armorPierce: 0.4 });
        this.stats.totalDamageDealt += res.totalDealt;
        if (res.killed) {
          this.handleEnemyDeath(enemy, this.modifiers.bountyMult);
          continue;
        }
      }

      if (def.shieldRegenDelay && def.shieldRegenAmount && enemy.maxShield > 0) {
        enemy.shieldRegenTimer -= dt;
        if (enemy.shieldRegenTimer <= 0) {
          enemy.shieldRegenTimer = def.shieldRegenDelay;
          if (enemy.shield < enemy.maxShield) {
            enemy.shield = Math.min(enemy.maxShield, enemy.shield + def.shieldRegenAmount);
          }
        }
      }

      if (def.isBoss) {
        this.stepBossMechanic(enemy, def.bossMechanic, dt);
      }

      if (enemy.stunTimer <= 0) {
        const effectiveSpeed = enemy.baseSpeed * (1 - Math.min(0.88, enemy.slowFactor));
        enemy.distance += effectiveSpeed * dt;
      }

      const lane = this.compiledLanes[enemy.laneIndex];
      const sample = sampleLane(lane, enemy.distance);
      enemy.pos = sample.pos;
      enemy.angle = sample.angle;

      if (sample.reachedEnd) {
        breached.push(enemy);
      }
    }

    for (const enemy of breached) {
      enemy.hp = 0;
      const def = ENEMIES_BY_ID[enemy.typeId];
      const clkStolen = def.stealsClk ? Math.min(this.clk, def.stealsClk) : 0;
      if (clkStolen > 0) this.clk -= clkStolen;

      this.integrity = Math.max(0, this.integrity - enemy.breachDamage);
      this.emit({ type: 'enemyBreached', enemy, damage: enemy.breachDamage, clkStolen });
      this.emit({
        type: 'floatingText',
        pos: { x: this.map.cpuPos.x, y: this.map.cpuPos.y - 26 },
        text: clkStolen > 0 ? `-${enemy.breachDamage} HP / -${clkStolen} CLK` : `-${enemy.breachDamage} INTEGRITY`,
        color: '#f43f5e',
      });

      if (this.integrity <= 0) {
        this.phase = 'defeat';
        const lostSectorData = this.unbankedData;
        this.unbankedData = 0;
        this.emit({
          type: 'defeat',
          lostSectorData,
          totalBankedThisRun: this.totalBankedThisRun,
          score: this.score,
          wave: this.stats.wavesCleared,
        });
        this.emit({ type: 'stateChanged' });
        return;
      }
    }

    if (breached.length > 0) this.emit({ type: 'stateChanged' });
  }

  private stepBossMechanic(
    boss: EnemyInstance,
    mechanic: 'spawn_escorts' | 'emp_jam' | 'hydra_phase' | undefined,
    dt: number
  ): void {
    if (mechanic === 'spawn_escorts') {
      const ratio = boss.hp / boss.maxHp;
      for (const threshold of [0.75, 0.5, 0.25]) {
        if (ratio <= threshold && !boss.spawnedThresholds.includes(threshold)) {
          boss.spawnedThresholds.push(threshold);
          for (let i = 0; i < 3; i++) {
            const offsetDist = Math.max(0, boss.distance - 24 - i * 18);
            const escortHpMult = this.isTutorialRun && this.waveNumber <= 10 ? 0.85 : 1.25;
            this.spawnEnemy('worm', boss.laneIndex, offsetDist, escortHpMult, 1, 1.05, { bountyMult: 0.5 });
          }
          this.emit({ type: 'enemySplit', pos: { ...boss.pos }, count: 3 });
        }
      }
    } else if (mechanic === 'emp_jam') {
      boss.abilityTimer -= dt;
      if (boss.abilityTimer <= 0) {
        boss.abilityTimer = 6.5;
        const candidates = this.towers
          .filter((t) => t.jammedTimer <= 0 && distSq(t.pos, boss.pos) <= 260 * 260)
          .sort((a, b) => distSq(a.pos, boss.pos) - distSq(b.pos, boss.pos))
          .slice(0, 2);

        for (const tower of candidates) {
          tower.jammedTimer = 3.5;
          this.emit({ type: 'towerJammed', tower, from: { ...boss.pos } });
        }
      }
    } else if (mechanic === 'hydra_phase') {
      boss.cloakCycleTimer -= dt;
      if (boss.cloakCycleTimer <= 0) {
        boss.stealthed = !boss.stealthed;
        boss.cloakCycleTimer = boss.stealthed ? 3.2 : 6.5;
      }

      boss.abilityTimer -= dt;
      if (boss.abilityTimer <= 0) {
        boss.abilityTimer = 8.5;
        const spawnLane = (boss.laneIndex + 1) % this.compiledLanes.length;
        this.spawnEnemy('trojan', spawnLane, Math.max(0, boss.distance * 0.6), 1.1, 1, 1.05, { bountyMult: 0.5 });
        this.emit({ type: 'enemySplit', pos: { ...boss.pos }, count: 1 });
      }
    }
  }

  private stepTowers(dt: number): void {
    for (const tower of this.towers) {
      if (tower.recoil > 0) tower.recoil = Math.max(0, tower.recoil - dt * 5);
      if (tower.jammedTimer > 0) {
        tower.jammedTimer = Math.max(0, tower.jammedTimer - dt);
        continue;
      }

      const stats = getTowerTierStats(tower.typeId, tower.tier, tower.branch);
      if (stats.isSupport || stats.fireRate <= 0) continue;

      if (tower.cooldown > 0) tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) continue;

      const def = TOWERS_BY_ID[tower.typeId];
      const effFireRate = stats.fireRate * tower.effectiveFireRateMult;
      const baseDmg = this.getEffectiveTowerDamage(tower, stats.damage);
      const effArmorPierce = Math.min(1, (stats.armorPierce ?? 0) + this.modifiers.globalArmorPierce);
      const effShieldMult = (stats.shieldMultiplier ?? 1) * this.modifiers.globalShieldMult;
      const totalCritChance = Math.min(0.9, (stats.critChance ?? 0) + this.modifiers.globalCritChance);

      if (stats.isPulse) {
        const effRange = stats.range * tower.effectiveRangeMult;
        const rSq = effRange * effRange;
        const hitList = this.enemies.filter(
          (e) =>
            e.hp > 0 &&
            (stats.revealsStealth || isEnemyTargetable(e)) &&
            distSq(tower.pos, e.pos) <= rSq
        );
        if (hitList.length === 0) continue;

        tower.cooldown = 1 / effFireRate;
        tower.recoil = 1;
        const effSlow = Math.min(0.8, (stats.slowFactor ?? 0) + this.modifiers.slowBonus);

        for (const enemy of hitList) {
          if (stats.revealsStealth) enemy.revealedTimer = Math.max(enemy.revealedTimer, 2.5);
          if (effSlow > 0 && stats.slowDuration) {
            enemy.slowFactor = Math.max(enemy.slowFactor, effSlow);
            enemy.slowTimer = Math.max(enemy.slowTimer, stats.slowDuration);
          }
          if (stats.stunDuration) enemy.stunTimer = Math.max(enemy.stunTimer, stats.stunDuration);
          if (stats.armorShred && stats.armorShredDuration) {
            enemy.armorShred = Math.max(enemy.armorShred, stats.armorShred);
            enemy.armorShredTimer = Math.max(enemy.armorShredTimer, stats.armorShredDuration);
          }
          const res = applyDamageToEnemy(enemy, baseDmg, {
            shieldMultiplier: effShieldMult,
            armorPierce: effArmorPierce,
          });
          tower.totalDamage += res.totalDealt;
          this.stats.totalDamageDealt += res.totalDealt;
          if (res.killed) {
            tower.kills += 1;
            this.handleEnemyDeath(enemy, tower.effectiveBountyMult);
          }
        }
        this.emit({ type: 'pulseWave', pos: { ...tower.pos }, radius: effRange, color: def.accentColor });
        continue;
      }

      const target = selectTowerTarget(tower, stats, this.enemies, this.compiledLanes);
      if (!target) continue;

      tower.angle = Math.atan2(target.pos.y - tower.pos.y, target.pos.x - tower.pos.x);
      tower.cooldown = 1 / effFireRate;
      tower.recoil = 1;

      const isCrit = totalCritChance > 0 && this.nextRandom() < totalCritChance;
      const finalDamage = isCrit ? baseDmg * (stats.critMultiplier ?? 1.75) : baseDmg;

      if (stats.chainCount && stats.chainRange) {
        const totalChains = stats.chainCount + this.modifiers.extraChainBounces;
        const targets = findChainTargets(target, totalChains, stats.chainRange, this.enemies);
        const arcPoints: Vec2[] = [{ ...tower.pos }];
        let damageFactor = 1.0;

        for (const t of targets) {
          arcPoints.push({ ...t.pos });
          if (stats.stunDuration) t.stunTimer = Math.max(t.stunTimer, stats.stunDuration);
          const res = applyDamageToEnemy(t, finalDamage * damageFactor, {
            armorPierce: effArmorPierce,
            shieldMultiplier: effShieldMult,
          });
          tower.totalDamage += res.totalDealt;
          this.stats.totalDamageDealt += res.totalDealt;
          if (res.killed) {
            tower.kills += 1;
            this.handleEnemyDeath(t, tower.effectiveBountyMult);
          }
          damageFactor *= 0.88;
        }
        this.emit({ type: 'lightningArc', points: arcPoints, color: def.accentColor });
        continue;
      }

      if (stats.isBeam) {
        const res = applyDamageToEnemy(target, finalDamage, {
          armorPierce: effArmorPierce,
          shieldMultiplier: effShieldMult,
          executeBonus: stats.executeBonus,
          bossBonus: stats.bossBonus,
        });
        tower.totalDamage += res.totalDealt;
        this.stats.totalDamageDealt += res.totalDealt;

        if (isCrit) {
          this.emit({
            type: 'floatingText',
            pos: { x: target.pos.x, y: target.pos.y - 16 },
            text: `CRIT ${Math.round(res.totalDealt)}`,
            color: '#facc15',
          });
        }

        if (stats.vulnMultiplier && stats.vulnDuration) {
          const markRadiusSq = (stats.vulnRadius ?? 0) * (stats.vulnRadius ?? 0);
          for (const enemy of this.enemies) {
            if (enemy.hp <= 0) continue;
            if (enemy.id === target.id || (markRadiusSq > 0 && distSq(enemy.pos, target.pos) <= markRadiusSq)) {
              enemy.vulnMultiplier = Math.max(enemy.vulnMultiplier, stats.vulnMultiplier);
              enemy.vulnTimer = Math.max(enemy.vulnTimer, stats.vulnDuration);
            }
          }
        }

        if (res.killed) {
          tower.kills += 1;
          this.handleEnemyDeath(target, tower.effectiveBountyMult);
        }

        this.emit({
          type: 'shotFired',
          towerType: tower.typeId,
          from: { ...tower.pos },
          to: { ...target.pos },
          color: isCrit ? '#facc15' : def.accentColor,
          isBeam: true,
          crit: isCrit,
        });
        continue;
      }

      const speed = stats.projectileSpeed ?? 550;
      const isMortar = Boolean(stats.splashRadius);
      const splashRadius = isMortar
        ? Math.round((stats.splashRadius ?? 0) * this.modifiers.mortarSplashMult)
        : tower.typeId === 'firewall'
          ? this.modifiers.firewallSplashRadius
          : 0;
      const burnDps = isMortar
        ? (stats.burnDps ?? 0) + this.modifiers.mortarBurnDps
        : stats.burnDps ?? 0;
      const burnDuration = burnDps > 0 ? stats.burnDuration || 3.8 : 0;
      const burnRadius = burnDps > 0 ? stats.burnRadius || Math.max(68, splashRadius * 0.9) : 0;
      const travelDist = Math.max(1, Math.hypot(target.pos.x - tower.pos.x, target.pos.y - tower.pos.y));

      this.projectiles.push({
        id: this.nextId('prj'),
        towerId: tower.id,
        towerType: tower.typeId,
        pos: { ...tower.pos },
        startPos: { ...tower.pos },
        targetPos: { ...target.pos },
        targetEnemyId: isMortar ? null : target.id,
        speed,
        damage: finalDamage,
        armorPierce: effArmorPierce,
        shieldMultiplier: effShieldMult,
        splashRadius,
        burnDps,
        burnDuration,
        burnRadius,
        vulnMultiplier: stats.vulnMultiplier ?? 1,
        vulnDuration: stats.vulnDuration ?? 0,
        vulnRadius: stats.vulnRadius ?? 0,
        crit: isCrit,
        color: isCrit ? '#facc15' : def.accentColor,
        isMortar,
        progress: 0,
        travelTime: travelDist / speed,
        elapsed: 0,
      });

      this.emit({
        type: 'shotFired',
        towerType: tower.typeId,
        from: { ...tower.pos },
        to: { ...target.pos },
        color: def.accentColor,
        crit: isCrit,
      });
    }
  }

  private stepProjectiles(dt: number): void {
    const remaining: ProjectileInstance[] = [];

    for (const p of this.projectiles) {
      if (p.isMortar) {
        p.elapsed += dt;
        p.progress = Math.min(1, p.elapsed / Math.max(0.05, p.travelTime));
        p.pos = {
          x: p.startPos.x + (p.targetPos.x - p.startPos.x) * p.progress,
          y: p.startPos.y + (p.targetPos.y - p.startPos.y) * p.progress,
        };
        if (p.progress >= 1) this.detonateProjectile(p);
        else remaining.push(p);
      } else {
        const target = p.targetEnemyId
          ? this.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0)
          : undefined;
        if (target) p.targetPos = { ...target.pos };
        const dx = p.targetPos.x - p.pos.x;
        const dy = p.targetPos.y - p.pos.y;
        const d = Math.hypot(dx, dy);
        const stepDist = p.speed * dt;
        if (d <= stepDist || d < 8) {
          p.pos = { ...p.targetPos };
          this.detonateProjectile(p, target);
        } else {
          p.pos.x += (dx / d) * stepDist;
          p.pos.y += (dy / d) * stepDist;
          remaining.push(p);
        }
      }
    }

    this.projectiles = remaining;
  }

  private detonateProjectile(p: ProjectileInstance, directTarget?: EnemyInstance): void {
    const tower = this.getTowerById(p.towerId);
    const bountyMult = tower?.effectiveBountyMult ?? this.modifiers.bountyMult;

    if (p.splashRadius > 0) {
      const rSq = p.splashRadius * p.splashRadius;
      const killed: EnemyInstance[] = [];
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        if (distSq(enemy.pos, p.pos) <= rSq) {
          const res = applyDamageToEnemy(enemy, p.damage, {
            armorPierce: p.armorPierce,
            shieldMultiplier: p.shieldMultiplier,
          });
          if (tower) tower.totalDamage += res.totalDealt;
          this.stats.totalDamageDealt += res.totalDealt;
          if (res.killed) killed.push(enemy);
        }
      }
      for (const dead of killed) {
        if (tower) tower.kills += 1;
        this.handleEnemyDeath(dead, bountyMult);
      }

      if (p.burnDps > 0 && p.burnDuration > 0 && p.burnRadius > 0) {
        this.hazards.push({
          id: this.nextId('burn'),
          kind: 'burn',
          pos: { ...p.pos },
          radius: p.burnRadius,
          remaining: p.burnDuration,
          duration: p.burnDuration,
          dps: p.burnDps,
          towerId: p.towerId,
        });
      }

      this.emit({ type: 'explosion', pos: { ...p.pos }, radius: p.splashRadius, color: p.color });
      return;
    }

    const target =
      directTarget && directTarget.hp > 0
        ? directTarget
        : this.enemies.find((e) => e.hp > 0 && distSq(e.pos, p.pos) <= 26 * 26);

    if (target) {
      const res = applyDamageToEnemy(target, p.damage, {
        armorPierce: p.armorPierce,
        shieldMultiplier: p.shieldMultiplier,
      });
      if (tower) tower.totalDamage += res.totalDealt;
      this.stats.totalDamageDealt += res.totalDealt;
      if (p.crit) {
        this.emit({
          type: 'floatingText',
          pos: { x: target.pos.x, y: target.pos.y - 14 },
          text: `CRIT ${Math.round(res.totalDealt)}`,
          color: '#facc15',
        });
      }
      if (res.killed) {
        if (tower) tower.kills += 1;
        this.handleEnemyDeath(target, bountyMult);
      }
    }
  }

  private handleEnemyDeath(enemy: EnemyInstance, bountyMult: number): void {
    const def = ENEMIES_BY_ID[enemy.typeId];
    const bounty = Math.round(enemy.bounty * bountyMult);
    const dataGained =
      enemy.dataBounty > 0
        ? Math.max(1, Math.round(enemy.dataBounty * this.getTotalDataMultiplier()))
        : 0;

    this.clk += bounty;
    this.unbankedData += dataGained;
    this.score += enemy.score;
    this.stats.enemiesTerminated += 1;
    this.stats.totalClkEarned += bounty;
    if (enemy.isBoss) this.stats.bossesTerminated += 1;
    if (enemy.isMiniBoss) this.stats.miniBossesTerminated += 1;

    this.emit({ type: 'enemyKilled', enemy, bounty, dataGained });
    this.emit({
      type: 'floatingText',
      pos: { x: enemy.pos.x, y: enemy.pos.y - 10 },
      text: dataGained > 0 ? `+${bounty} CLK / +${dataGained} DATA` : `+${bounty}`,
      color: dataGained > 0 ? '#38bdf8' : bountyMult > 1.05 ? '#fde047' : '#34d399',
    });

    if (def.splitsInto) {
      const { typeId, count } = def.splitsInto;
      for (let i = 0; i < count; i++) {
        const offsetDist = Math.max(0, enemy.distance - i * 16);
        this.spawnEnemy(typeId, enemy.laneIndex, offsetDist, 1.0, 1.0, 1.05, { bountyMult: 0.5 });
      }
      this.emit({ type: 'enemySplit', pos: { ...enemy.pos }, count });
    }

    this.emit({ type: 'stateChanged' });
  }

  private handleWaveCleared(): void {
    this.waveInProgress = false;
    this.currentAnomalyId = undefined;
    this.stats.wavesCleared = Math.max(this.stats.wavesCleared, this.waveNumber);

    const { clk: waveReward, data: rawDataReward } = this.waveDirector.consumePendingRewards();
    let passiveIncome = this.modifiers.waveBonusClk;
    for (const tower of this.towers) {
      const stats = getTowerTierStats(tower.typeId, tower.tier, tower.branch);
      if (stats.waveIncome) passiveIncome += stats.waveIncome;
    }

    const dataGained = Math.max(1, Math.round(rawDataReward * this.getTotalDataMultiplier()));
    const totalClkGain = waveReward + passiveIncome;

    this.clk += totalClkGain;
    this.unbankedData += dataGained;
    this.stats.totalClkEarned += totalClkGain;
    this.score += waveReward * 3 + dataGained * 10;

    this.emit({
      type: 'waveCompleted',
      waveNumber: this.waveNumber,
      reward: waveReward,
      passiveIncome,
      dataGained,
    });

    this.emit({
      type: 'floatingText',
      pos: { x: this.map.cpuPos.x - 56, y: this.map.cpuPos.y - 54 },
      text: `+${dataGained} DATA`,
      color: '#38bdf8',
    });

    // Post-Apex Boss Checkpoint (Wave 10, 20, 30, 40...):
    // Bank unbanked sector DATA * CPU Integrity %, unlock Live R&D Lab, and open Apex Boss Patch Draft!
    const isApexBossWave = this.waveNumber > 0 && this.waveNumber % 10 === 0;
    if (isApexBossWave) {
      const extractionRatio = this.getExtractionRatio();
      const rawSectorData = this.unbankedData;
      const dataBanked = Math.round(rawSectorData * extractionRatio);
      this.unbankedData = 0;
      this.totalBankedThisRun += dataBanked;

      const choices = rollPatchChoices(
        this.research,
        this.activePatchIds,
        true,
        () => this.nextRandom(),
        3
      );
      this.pendingDraft = {
        waveNumber: this.waveNumber,
        isBossDraft: true,
        choices,
        checkpointRawData: rawSectorData,
        checkpointBankedData: dataBanked,
        checkpointCpuRatio: extractionRatio,
      };
      this.phase = 'drafting';
      this.nextWaveCountdown = 0;
      this.emit({
        type: 'apexCheckpoint',
        waveNumber: this.waveNumber,
        rawSectorData,
        dataBanked,
        extractionRatio,
        draft: this.pendingDraft,
      });
      this.emit({ type: 'stateChanged' });
      return;
    }

    this.nextWaveCountdown = AUTO_WAVE_DELAY;
    this.emit({ type: 'stateChanged' });
  }
}
