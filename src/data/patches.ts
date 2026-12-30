import type { PatchDefinition, ResearchProfile, RunModifiers } from '../types/game';

export const PATCH_LIST: PatchDefinition[] = [
  // ==================== STANDARD (CYAN) ====================
  {
    id: 'thermal_paste',
    name: 'Liquid Metal Paste',
    code: 'PATCH // RATE',
    rarity: 'standard',
    maxStacks: 3,
    summary: '+10% Fire Rate for all defense modules.',
    effects: { globalFireRateMult: 1.1 },
  },
  {
    id: 'clock_multiplier',
    name: 'Overvolt Traces',
    code: 'PATCH // DMG',
    rarity: 'standard',
    maxStacks: 3,
    summary: '+12% Damage for all defense modules.',
    effects: { globalDamageMult: 1.12 },
  },
  {
    id: 'signal_booster',
    name: 'Bus Signal Repeater',
    code: 'PATCH // RNG',
    rarity: 'standard',
    maxStacks: 2,
    summary: '+10% Attack & Aura Range for all defense modules.',
    effects: { globalRangeMult: 1.1 },
  },
  {
    id: 'packet_sniffer',
    name: 'Packet Sniffer',
    code: 'PATCH // CLK',
    rarity: 'standard',
    maxStacks: 2,
    summary: '+15% CLK bounties from terminated malware.',
    effects: { bountyMult: 1.15 },
  },
  {
    id: 'ecc_repair',
    name: 'ECC Memory Patch',
    code: 'PATCH // ECC',
    rarity: 'standard',
    maxStacks: 3,
    summary: '+2 Max CPU Integrity and immediately restore +2 Integrity.',
    effects: { maxIntegrityDelta: 2, instantHeal: 2 },
  },
  {
    id: 'cache_dividend',
    name: 'L3 Cache Dividend',
    code: 'PATCH // ECON',
    rarity: 'standard',
    maxStacks: 2,
    summary: 'Gain +18 CLK immediately and +10 bonus CLK after every cleared wave.',
    effects: { instantClk: 18, waveBonusClk: 10 },
  },
  {
    id: 'armor_heuristic',
    name: 'Heuristic Armor Piercer',
    code: 'PATCH // AP',
    rarity: 'standard',
    maxStacks: 2,
    summary: 'All modules gain +15% Armor Penetration against Ransomware & Bosses.',
    effects: { globalArmorPierce: 0.15 },
  },

  // ==================== RARE & OVERCLOCKED ====================
  {
    id: 'zero_day_crit',
    name: 'Zero-Day Exploit',
    code: 'RARE // CRIT',
    rarity: 'rare',
    maxStacks: 2,
    summary: 'All weapon modules gain +12% Critical Hit chance (1.75× damage).',
    effects: { globalCritChance: 0.12 },
  },
  {
    id: 'shield_breaker',
    name: 'TLS Decryption Key',
    code: 'RARE // SHLD',
    rarity: 'rare',
    maxStacks: 2,
    summary: 'All modules deal +30% bonus damage against Encryption Shields.',
    effects: { globalShieldMult: 1.3 },
  },
  {
    id: 'emergency_patch',
    name: 'Hotfix Kernel Restore',
    code: 'RARE // FIX',
    rarity: 'rare',
    maxStacks: 2,
    summary: 'Restore +4 CPU Integrity and inject +35 CLK immediately.',
    effects: { instantHeal: 4, instantClk: 35 },
  },
  {
    id: 'telemetry_tap',
    name: 'Deep Telemetry Tap',
    code: 'OVERCLOCK // DATA',
    rarity: 'overclocked',
    maxStacks: 2,
    summary: '+20% Threat Data (DATA) yield from all remaining waves and bosses this run.',
    effects: { dataYieldMult: 1.2 },
  },
  {
    id: 'hyper_bus',
    name: 'Silicon Hyper-Bus',
    code: 'OVERCLOCK // APEX',
    rarity: 'overclocked',
    maxStacks: 1,
    summary: '+14% Fire Rate and +12% Damage for every defense module.',
    effects: { globalFireRateMult: 1.14, globalDamageMult: 1.12 },
  },

  // ==================== MODULE-SPECIFIC SYNERGIES ====================
  {
    id: 'fw_deep_scan',
    name: 'Deep Scan Firmware',
    code: 'FW-01 // SYNERGY',
    rarity: 'rare',
    maxStacks: 1,
    requiresTower: 'firewall',
    summary: 'Firewall Turrets passively expose stealthed Rootkits in range & gain +10% Range.',
    effects: { towerId: 'firewall', firewallRevealsStealth: true, towerRangeMult: 1.1 },
  },
  {
    id: 'fw_frag_packets',
    name: 'Fragmented Packets',
    code: 'FW-01 // OVERCLOCK',
    rarity: 'overclocked',
    maxStacks: 1,
    requiresTower: 'firewall',
    summary: 'Firewall bolts detonate in a 36px micro-splash AoE and gain +14% Damage.',
    effects: { towerId: 'firewall', firewallSplashRadius: 36, towerDamageMult: 1.14 },
  },
  {
    id: 'qn_cryo_lock',
    name: 'Cryo Clock Lock',
    code: 'QN-02 // SYNERGY',
    rarity: 'rare',
    maxStacks: 2,
    requiresTower: 'quarantine',
    summary: 'Quarantine Nodes gain +10% stronger slow throttle and +16% pulse radius.',
    effects: { towerId: 'quarantine', slowBonus: 0.1, towerRangeMult: 1.16 },
  },
  {
    id: 'cap_superconductor',
    name: 'Superconductor Coils',
    code: 'CAP-03 // OVERCLOCK',
    rarity: 'overclocked',
    maxStacks: 2,
    requiresTower: 'capacitor',
    summary: 'Arc Capacitors leap to +1 extra target and deal +18% voltage damage.',
    effects: { towerId: 'capacitor', extraChainBounces: 1, towerDamageMult: 1.18 },
  },
  {
    id: 'mrt_thermite',
    name: 'Thermite Checksums',
    code: 'CHK-04 // SYNERGY',
    rarity: 'rare',
    maxStacks: 2,
    requiresTower: 'mortar',
    summary: 'Checksum Mortars ignite ground traces (+14 DPS burn) and gain +15% blast radius.',
    effects: { towerId: 'mortar', mortarBurnDps: 14, mortarSplashMult: 1.15 },
  },
  {
    id: 'scn_overwatch',
    name: 'Orbital Telemetry',
    code: 'SCN-05 // OVERCLOCK',
    rarity: 'overclocked',
    maxStacks: 2,
    requiresTower: 'scanner',
    summary: 'Heuristic Scanners fire +20% faster and deal +18% beam damage.',
    effects: { towerId: 'scanner', towerFireRateMult: 1.2, towerDamageMult: 1.18 },
  },
  {
    id: 'clk_turbo_grid',
    name: 'Phase-Locked Grid',
    code: 'CLK-06 // SYNERGY',
    rarity: 'rare',
    maxStacks: 2,
    requiresTower: 'overclock',
    summary: 'Overclock Relays gain +18% aura radius and grant +12% kill bounty to linked towers.',
    effects: { towerId: 'overclock', towerRangeMult: 1.18, overclockBountyBonus: 0.12 },
  },

  // ==================== CORRUPTED RISK / REWARD (CRIMSON) ====================
  {
    id: 'corrupt_overvolt',
    name: 'Unstable Overvolt',
    code: 'CORRUPTED // RISK',
    rarity: 'corrupted',
    maxStacks: 1,
    summary: '+28% Global Damage for all defense modules.',
    downside: 'Malware moves +16% faster along all buses.',
    effects: { globalDamageMult: 1.28, enemySpeedMult: 1.16 },
  },
  {
    id: 'corrupt_greed',
    name: 'Black-Market Tap',
    code: 'CORRUPTED // GREED',
    rarity: 'corrupted',
    maxStacks: 1,
    summary: '+30% CLK Bounties & +25% Threat Data (DATA) yield.',
    downside: 'All incoming malware spawns with +25% Max HP.',
    effects: { bountyMult: 1.3, dataYieldMult: 1.25, enemyHpMult: 1.25 },
  },
  {
    id: 'corrupt_glass',
    name: 'Stripped Kernel Guard',
    code: 'CORRUPTED // GLASS',
    rarity: 'corrupted',
    maxStacks: 1,
    summary: '+22% Global Fire Rate and +15% Critical Hit chance.',
    downside: 'Permanently sacrifice 4 Max CPU Integrity (min 5).',
    effects: { globalFireRateMult: 1.22, globalCritChance: 0.15, maxIntegrityDelta: -4 },
  },
];

export const PATCHES_BY_ID: Record<string, PatchDefinition> = Object.fromEntries(
  PATCH_LIST.map((p) => [p.id, p])
);

export function createBaseRunModifiers(): RunModifiers {
  return {
    globalDamageMult: 1,
    globalFireRateMult: 1,
    globalRangeMult: 1,
    towerDamageMult: {
      firewall: 1,
      quarantine: 1,
      capacitor: 1,
      mortar: 1,
      scanner: 1,
      overclock: 1,
    },
    towerFireRateMult: {
      firewall: 1,
      quarantine: 1,
      capacitor: 1,
      mortar: 1,
      scanner: 1,
      overclock: 1,
    },
    towerRangeMult: {
      firewall: 1,
      quarantine: 1,
      capacitor: 1,
      mortar: 1,
      scanner: 1,
      overclock: 1,
    },
    bountyMult: 1,
    dataYieldMult: 1,
    globalCritChance: 0,
    globalArmorPierce: 0,
    globalShieldMult: 1,
    firewallRevealsStealth: false,
    firewallSplashRadius: 0,
    extraChainBounces: 0,
    slowBonus: 0,
    mortarBurnDps: 0,
    mortarSplashMult: 1,
    overclockBountyBonus: 0,
    enemySpeedMult: 1,
    enemyHpMult: 1,
    waveBonusClk: 0,
  };
}

export function computeRunModifiers(activePatchIds: string[]): RunModifiers {
  const mods = createBaseRunModifiers();

  for (const id of activePatchIds) {
    const def = PATCHES_BY_ID[id];
    if (!def) continue;
    const e = def.effects;

    if (e.globalDamageMult) mods.globalDamageMult *= e.globalDamageMult;
    if (e.globalFireRateMult) mods.globalFireRateMult *= e.globalFireRateMult;
    if (e.globalRangeMult) mods.globalRangeMult *= e.globalRangeMult;

    if (e.towerId) {
      if (e.towerDamageMult) mods.towerDamageMult[e.towerId] *= e.towerDamageMult;
      if (e.towerFireRateMult) mods.towerFireRateMult[e.towerId] *= e.towerFireRateMult;
      if (e.towerRangeMult) mods.towerRangeMult[e.towerId] *= e.towerRangeMult;
    }

    if (e.bountyMult) mods.bountyMult *= e.bountyMult;
    if (e.dataYieldMult) mods.dataYieldMult *= e.dataYieldMult;
    if (e.globalCritChance) mods.globalCritChance = Math.min(0.85, mods.globalCritChance + e.globalCritChance);
    if (e.globalArmorPierce) mods.globalArmorPierce = Math.min(0.85, mods.globalArmorPierce + e.globalArmorPierce);
    if (e.globalShieldMult) mods.globalShieldMult *= e.globalShieldMult;
    if (e.firewallRevealsStealth) mods.firewallRevealsStealth = true;
    if (e.firewallSplashRadius) mods.firewallSplashRadius = Math.max(mods.firewallSplashRadius, e.firewallSplashRadius);
    if (e.extraChainBounces) mods.extraChainBounces += e.extraChainBounces;
    if (e.slowBonus) mods.slowBonus += e.slowBonus;
    if (e.mortarBurnDps) mods.mortarBurnDps += e.mortarBurnDps;
    if (e.mortarSplashMult) mods.mortarSplashMult *= e.mortarSplashMult;
    if (e.overclockBountyBonus) mods.overclockBountyBonus += e.overclockBountyBonus;
    if (e.enemySpeedMult) mods.enemySpeedMult *= e.enemySpeedMult;
    if (e.enemyHpMult) mods.enemyHpMult *= e.enemyHpMult;
    if (e.waveBonusClk) mods.waveBonusClk += e.waveBonusClk;
  }

  return mods;
}

export function rollPatchChoices(
  profile: ResearchProfile,
  activePatchIds: string[],
  isBossDraft: boolean,
  rand: () => number,
  count = 3
): string[] {
  const stackCounts = new Map<string, number>();
  for (const id of activePatchIds) {
    stackCounts.set(id, (stackCounts.get(id) ?? 0) + 1);
  }

  const eligible = PATCH_LIST.filter((p) => {
    const owned = stackCounts.get(p.id) ?? 0;
    if (owned >= p.maxStacks) return false;
    if (p.requiresTower && !profile.unlockedTowers[p.requiresTower]) return false;
    return true;
  });

  if (eligible.length <= count) {
    return eligible.map((p) => p.id);
  }

  const pool = [...eligible];
  const picked: string[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const weights = pool.map((p) => {
      if (isBossDraft) {
        if (p.rarity === 'overclocked') return 4.2;
        if (p.rarity === 'corrupted') return 2.8;
        if (p.rarity === 'rare') return 3.2;
        return 1.0;
      }
      if (p.rarity === 'standard') return 3.4;
      if (p.rarity === 'rare') return 2.3;
      if (p.rarity === 'overclocked') return 1.1;
      return 1.25;
    });

    const total = weights.reduce((a, b) => a + b, 0);
    let roll = rand() * total;
    let chosenIdx = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      roll -= weights[j];
      if (roll <= 0) {
        chosenIdx = j;
        break;
      }
    }
    picked.push(pool[chosenIdx].id);
    pool.splice(chosenIdx, 1);
  }

  return picked;
}
