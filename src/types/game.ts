export const BOARD_WIDTH = 1200;
export const BOARD_HEIGHT = 720;

export type TowerTypeId =
  | 'firewall'
  | 'quarantine'
  | 'capacitor'
  | 'mortar'
  | 'scanner'
  | 'overclock';

export type EnemyTypeId =
  | 'adware'
  | 'worm'
  | 'spyware'
  | 'trojan'
  | 'ransomware'
  | 'rootkit'
  | 'polymorph'
  | 'ddos'
  | 'boss_stux'
  | 'boss_crypto'
  | 'boss_hydra';

export type TargetPriority = 'first' | 'strong' | 'last' | 'close';
export type AbilityId = 'purge' | 'overclock' | 'sandbox';
export type UpgradeBranch = 'A' | 'B';
export type MapId = 'nic01' | 'mb02' | 'cpu03';
export type GamePhase = 'menu' | 'playing' | 'drafting' | 'defeat' | 'extracted';

export type ResearchBranchId = 'perimeter' | 'control' | 'systems' | 'hardware';

export type ResearchNodeId =
  | 'fw_t1'
  | 'fw_t2'
  | 'fw_t3'
  | 'scn_t1'
  | 'scn_t2'
  | 'scn_t3'
  | 'qn_t1'
  | 'qn_t2'
  | 'qn_t3'
  | 'cap_t1'
  | 'cap_t2'
  | 'cap_t3'
  | 'mrt_t1'
  | 'mrt_t2'
  | 'mrt_t3'
  | 'clk_t1'
  | 'clk_t2'
  | 'clk_t3'
  | 'ab_purge'
  | 'ab_overclock'
  | 'ab_sandbox'
  | 'sys_cdr';

export type HardwareUpgradeId =
  | 'hw_clk'
  | 'hw_hp'
  | 'hw_dmg'
  | 'hw_salvage'
  | 'hw_data'
  | 'hw_reroll';

export type BiosModifierId =
  | 'bios_speed'
  | 'bios_hp'
  | 'bios_sockets'
  | 'bios_stealth'
  | 'bios_no_heal';

export type PatchRarity = 'standard' | 'rare' | 'overclocked' | 'corrupted';

export type AnomalyId =
  | 'overheated_bus'
  | 'encrypted_traffic'
  | 'packet_storm'
  | 'data_cache'
  | 'stealth_surge'
  | 'armored_convoy';

export type PadModifierId = 'rate' | 'range' | 'damage' | 'bounty';

export interface PadModifierDefinition {
  id: PadModifierId;
  label: string;
  shortTag: string;
  color: string;
  description: string;
  bonus: number;
}

export interface SectorForecast {
  sectorNumber: number;
  bossId: EnemyTypeId;
  bossName: string;
  factionLabel: string;
  bossWave: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface TowerTierStats {
  name: string;
  cost: number;
  damage: number;
  fireRate: number;
  range: number;
  projectileSpeed?: number;
  splashRadius?: number;
  chainCount?: number;
  chainRange?: number;
  slowFactor?: number;
  slowDuration?: number;
  stunDuration?: number;
  armorPierce?: number;
  armorShred?: number;
  armorShredDuration?: number;
  shieldMultiplier?: number;
  critChance?: number;
  critMultiplier?: number;
  burnDps?: number;
  burnDuration?: number;
  burnRadius?: number;
  vulnMultiplier?: number;
  vulnDuration?: number;
  vulnRadius?: number;
  executeBonus?: number;
  bossBonus?: number;
  revealsStealth?: boolean;
  isBeam?: boolean;
  isPulse?: boolean;
  isSupport?: boolean;
  auraFireRateBonus?: number;
  auraRangeBonus?: number;
  auraBountyBonus?: number;
  waveIncome?: number;
  summary: string;
}

export interface TowerDefinition {
  id: TowerTypeId;
  tag: string;
  hotkey: string;
  name: string;
  role: string;
  accentColor: string;
  description: string;
  tier1: TowerTierStats;
  tier2: TowerTierStats;
  tier3A: TowerTierStats;
  tier3B: TowerTierStats;
}

export interface EnemyDefinition {
  id: EnemyTypeId;
  name: string;
  code: string;
  color: string;
  glowColor: string;
  radius: number;
  hp: number;
  shield: number;
  shieldRegenDelay?: number;
  shieldRegenAmount?: number;
  armor: number;
  speed: number;
  bounty: number;
  score: number;
  breachDamage: number;
  stealsClk?: number;
  stealthed?: boolean;
  splitsInto?: { typeId: EnemyTypeId; count: number };
  isBoss?: boolean;
  bossMechanic?: 'spawn_escorts' | 'emp_jam' | 'hydra_phase';
  description: string;
  counterTip: string;
}

export interface AbilityDefinition {
  id: AbilityId;
  name: string;
  code: string;
  hotkey: string;
  clkCost: number;
  cooldown: number;
  targeted: boolean;
  radius: number;
  duration: number;
  damage: number;
  stunDuration: number;
  accentColor: string;
  description: string;
}

export interface ResearchNodeDefinition {
  id: ResearchNodeId;
  branch: Exclude<ResearchBranchId, 'hardware'>;
  title: string;
  tag: string;
  cost: number;
  requires: ResearchNodeId[];
  accentColor: string;
  description: string;
  effectLabel: string;
  unlocksTower?: TowerTypeId;
  unlocksTier?: { towerId: TowerTypeId; tier: 2 | 3 };
  unlocksAbility?: AbilityId;
  abilityCdr?: number;
}

export interface HardwareUpgradeDefinition {
  id: HardwareUpgradeId;
  title: string;
  tag: string;
  accentColor: string;
  maxRank: number;
  costs: number[];
  perRankLabel: string;
  description: string;
  perRankValue: number;
}

export interface BiosModifierDefinition {
  id: BiosModifierId;
  name: string;
  code: string;
  accentColor: string;
  dataBonus: number; // additive fraction e.g. 0.25 = +25% DATA
  shortEffect: string;
  description: string;
}

export interface ResearchProfile {
  unlockedNodes: ResearchNodeId[];
  hardwareRanks: Record<HardwareUpgradeId, number>;
  unlockedTowers: Record<TowerTypeId, boolean>;
  maxTierByTower: Record<TowerTypeId, 0 | 1 | 2 | 3>;
  unlockedAbilities: Record<AbilityId, boolean>;
  startingClkBonus: number;
  maxIntegrityBonus: number;
  baseDamageMult: number;
  salvageRefundRatio: number;
  dataYieldMult: number;
  bonusRerolls: number;
  abilityCooldownMult: number;
}

export interface PatchEffects {
  globalDamageMult?: number;
  globalFireRateMult?: number;
  globalRangeMult?: number;
  towerId?: TowerTypeId;
  towerDamageMult?: number;
  towerFireRateMult?: number;
  towerRangeMult?: number;
  bountyMult?: number;
  dataYieldMult?: number;
  globalCritChance?: number;
  globalArmorPierce?: number;
  globalShieldMult?: number;
  firewallRevealsStealth?: boolean;
  firewallSplashRadius?: number;
  extraChainBounces?: number;
  slowBonus?: number;
  mortarBurnDps?: number;
  mortarSplashMult?: number;
  overclockBountyBonus?: number;
  enemySpeedMult?: number;
  enemyHpMult?: number;
  waveBonusClk?: number;
  instantClk?: number;
  instantHeal?: number;
  maxIntegrityDelta?: number;
}

export interface PatchDefinition {
  id: string;
  name: string;
  code: string;
  rarity: PatchRarity;
  maxStacks: number;
  requiresTower?: TowerTypeId;
  summary: string;
  downside?: string;
  effects: PatchEffects;
}

export interface RunModifiers {
  globalDamageMult: number;
  globalFireRateMult: number;
  globalRangeMult: number;
  towerDamageMult: Record<TowerTypeId, number>;
  towerFireRateMult: Record<TowerTypeId, number>;
  towerRangeMult: Record<TowerTypeId, number>;
  bountyMult: number;
  dataYieldMult: number;
  globalCritChance: number;
  globalArmorPierce: number;
  globalShieldMult: number;
  firewallRevealsStealth: boolean;
  firewallSplashRadius: number;
  extraChainBounces: number;
  slowBonus: number;
  mortarBurnDps: number;
  mortarSplashMult: number;
  overclockBountyBonus: number;
  enemySpeedMult: number;
  enemyHpMult: number;
  waveBonusClk: number;
}

export interface PendingDraft {
  waveNumber: number;
  isBossDraft: boolean;
  choices: string[];
  checkpointRawData?: number;
  checkpointBankedData?: number;
  checkpointCpuRatio?: number;
}

export interface AnomalyDefinition {
  id: AnomalyId;
  name: string;
  code: string;
  color: string;
  description: string;
  speedMult: number;
  hpMult: number;
  shieldBonusRatio: number;
  armorBonus: number;
  spawnIntervalMult: number;
  clkBountyMult: number;
  dataMult: number;
  bonusDataPerKill: number;
  stealthChance: number;
}

export interface LaneDefinition {
  id: string;
  entryLabel: string;
  color: string;
  points: Vec2[];
}

export interface PadDefinition {
  id: string;
  x: number;
  y: number;
  label: string;
}

export interface ChipDecoration {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  sublabel?: string;
  pins?: number;
}

export interface WaveGroup {
  enemyId: EnemyTypeId;
  count: number;
  interval: number;
  delay: number;
  laneIndex: number;
  isMiniBoss?: boolean;
}

export interface WaveDefinition {
  waveNumber: number;
  title: string;
  reward: number;
  dataReward: number;
  anomalyId?: AnomalyId;
  isBossWave: boolean;
  isMiniBossWave: boolean;
  groups: WaveGroup[];
}

export interface MapUnlockRequirement {
  mapId: MapId;
  wave: number;
  label: string;
}

export interface MapDefinition {
  id: MapId;
  code: string;
  name: string;
  subtitle: string;
  difficulty: 'STANDARD' | 'TACTICAL' | 'HARD';
  themeTint: string;
  startingClk: number;
  maxIntegrity: number;
  dataMultiplier: number;
  unlockRequirement?: MapUnlockRequirement;
  cpuPos: Vec2;
  cpuLabel: string;
  lanes: LaneDefinition[];
  pads: PadDefinition[];
  chips: ChipDecoration[];
}

export interface TowerInstance {
  id: string;
  typeId: TowerTypeId;
  padId: string;
  pos: Vec2;
  tier: 1 | 2 | 3;
  branch?: UpgradeBranch;
  priority: TargetPriority;
  totalInvested: number;
  cooldown: number;
  angle: number;
  recoil: number;
  jammedTimer: number;
  kills: number;
  totalDamage: number;
  effectiveFireRateMult: number;
  effectiveRangeMult: number;
  effectiveBountyMult: number;
  buffedByIds: string[];
}

export interface EnemyInstance {
  id: string;
  typeId: EnemyTypeId;
  laneIndex: number;
  distance: number;
  pos: Vec2;
  angle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  armor: number;
  baseSpeed: number;
  bounty: number;
  dataBounty: number;
  score: number;
  breachDamage: number;
  stealthed: boolean;
  revealedTimer: number;
  slowFactor: number;
  slowTimer: number;
  stunTimer: number;
  armorShred: number;
  armorShredTimer: number;
  vulnMultiplier: number;
  vulnTimer: number;
  burnDps: number;
  burnTimer: number;
  shieldRegenTimer: number;
  hitFlash: number;
  isBoss: boolean;
  isMiniBoss: boolean;
  abilityTimer: number;
  spawnedThresholds: number[];
  cloakCycleTimer: number;
}

export interface ProjectileInstance {
  id: string;
  towerId: string;
  towerType: TowerTypeId;
  pos: Vec2;
  startPos: Vec2;
  targetPos: Vec2;
  targetEnemyId: string | null;
  speed: number;
  damage: number;
  armorPierce: number;
  shieldMultiplier: number;
  splashRadius: number;
  burnDps: number;
  burnDuration: number;
  burnRadius: number;
  vulnMultiplier: number;
  vulnDuration: number;
  vulnRadius: number;
  crit: boolean;
  color: string;
  isMortar: boolean;
  progress: number;
  travelTime: number;
  elapsed: number;
}

export interface HazardZone {
  id: string;
  kind: 'burn' | 'sandbox';
  pos: Vec2;
  radius: number;
  remaining: number;
  duration: number;
  dps: number;
  towerId?: string;
}

export interface AbilityRuntime {
  id: AbilityId;
  cooldownRemaining: number;
  activeRemaining: number;
}

export interface WavePreviewItem {
  enemyId: EnemyTypeId;
  count: number;
  isBoss: boolean;
  isMiniBoss: boolean;
}

export interface WavePreview {
  waveNumber: number;
  title: string;
  anomalyId?: AnomalyId;
  activeLanes: number[];
  items: WavePreviewItem[];
  isBossWave: boolean;
  isMiniBossWave: boolean;
}

export interface RunStats {
  enemiesTerminated: number;
  bossesTerminated: number;
  miniBossesTerminated: number;
  totalClkEarned: number;
  totalDamageDealt: number;
  towersBuilt: number;
  abilitiesUsed: number;
  wavesCleared: number;
  patchesDrafted: number;
}

export interface MapProgressRecord {
  bestWave: number;
  highScore: number;
  totalRuns: number;
}

export interface SavedTowerState {
  typeId: TowerTypeId;
  padId: string;
  tier: 1 | 2 | 3;
  branch?: UpgradeBranch;
  priority: TargetPriority;
  totalInvested: number;
  kills: number;
  totalDamage: number;
}

export interface SavedRunSnapshot {
  mapId: MapId;
  runSeed: number;
  isTutorialRun: boolean;
  waveNumber: number;
  clk: number;
  integrity: number;
  maxIntegrity: number;
  score: number;
  unbankedData: number;
  totalBankedThisRun: number;
  rerollsLeft: number;
  activePatchIds: string[];
  activeBiosIds: BiosModifierId[];
  disabledPadIds: string[];
  lockedPadIds: string[];
  unlockedPadCount: number;
  padModifiers: Record<string, PadModifierId>;
  pendingDraft: PendingDraft | null;
  towers: SavedTowerState[];
  stats: RunStats;
  rngState: number;
  abilityCooldowns: Record<AbilityId, number>;
}

export interface SaveData {
  version: 2;
  threatData: number;
  totalDataEarned: number;
  unlockedResearch: ResearchNodeId[];
  hardwareRanks: Record<HardwareUpgradeId, number>;
  selectedBiosModifiers: BiosModifierId[];
  maps: Record<MapId, MapProgressRecord>;
  activeRun: SavedRunSnapshot | null;
  tutorialCompleted: boolean;
  volume: number;
  muted: boolean;
  musicMuted: boolean;
}

export type GameEvent =
  | { type: 'towerPlaced'; tower: TowerInstance }
  | { type: 'towerUpgraded'; tower: TowerInstance }
  | { type: 'towerSold'; pos: Vec2; refund: number }
  | { type: 'padUnlocked'; pos: Vec2; padId: string; cost: number }
  | { type: 'shotFired'; towerType: TowerTypeId; from: Vec2; to: Vec2; color: string; isBeam?: boolean; crit?: boolean }
  | { type: 'pulseWave'; pos: Vec2; radius: number; color: string }
  | { type: 'lightningArc'; points: Vec2[]; color: string }
  | { type: 'explosion'; pos: Vec2; radius: number; color: string; heavy?: boolean }
  | { type: 'enemyKilled'; enemy: EnemyInstance; bounty: number; dataGained: number }
  | { type: 'enemySplit'; pos: Vec2; count: number }
  | { type: 'enemyBreached'; enemy: EnemyInstance; damage: number; clkStolen: number }
  | { type: 'towerJammed'; tower: TowerInstance; from: Vec2 }
  | { type: 'abilityUsed'; abilityId: AbilityId; pos?: Vec2; radius?: number }
  | { type: 'floatingText'; pos: Vec2; text: string; color: string }
  | {
      type: 'waveStarted';
      waveNumber: number;
      isBossWave: boolean;
      isMiniBossWave: boolean;
      title: string;
      anomalyId?: AnomalyId;
      earlyBonus: number;
    }
  | {
      type: 'waveCompleted';
      waveNumber: number;
      reward: number;
      passiveIncome: number;
      dataGained: number;
    }
  | {
      type: 'apexCheckpoint';
      waveNumber: number;
      rawSectorData: number;
      dataBanked: number;
      extractionRatio: number;
      draft: PendingDraft;
    }
  | { type: 'draftAvailable'; draft: PendingDraft }
  | { type: 'patchApplied'; patchId: string }
  | {
      type: 'extracted';
      totalBankedThisRun: number;
      score: number;
      wave: number;
    }
  | {
      type: 'defeat';
      lostSectorData: number;
      totalBankedThisRun: number;
      score: number;
      wave: number;
    }
  | { type: 'stateChanged' };
