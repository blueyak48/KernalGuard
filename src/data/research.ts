import { SELL_REFUND_RATIO } from './towers';
import type {
  AbilityId,
  HardwareUpgradeDefinition,
  HardwareUpgradeId,
  ResearchBranchId,
  ResearchNodeDefinition,
  ResearchNodeId,
  ResearchProfile,
  TowerTypeId,
} from '../types/game';

export const RESEARCH_BRANCHES: Array<{ id: ResearchBranchId; title: string; subtitle: string; accent: string }> = [
  {
    id: 'hardware',
    title: 'MOTHERBOARD HARDWARE SINKS',
    subtitle: 'Multi-rank incremental chassis upgrades — invest leftover DATA after every run.',
    accent: '#34d399',
  },
  {
    id: 'perimeter',
    title: 'PERIMETER & PRECISION',
    subtitle: 'Firewall progression & deep-packet Heuristic Scanner snipers.',
    accent: '#22d3ee',
  },
  {
    id: 'control',
    title: 'CONTROL & HEAVY AoE',
    subtitle: 'Quarantine throttling, Arc Capacitor chains, and Checksum Mortar blasts.',
    accent: '#a855f7',
  },
  {
    id: 'systems',
    title: 'SUPPORT & KERNEL SYSTEMS',
    subtitle: 'Overclock Relays and active emergency response subroutines.',
    accent: '#facc15',
  },
];

export const HARDWARE_UPGRADES: HardwareUpgradeDefinition[] = [
  {
    id: 'hw_clk',
    title: 'L1/L2 Cache Expansion',
    tag: 'HW // CACHE',
    accentColor: '#facc15',
    maxRank: 6,
    costs: [15, 25, 40, 60, 85, 115],
    perRankLabel: '+10 START CLK',
    description: 'Begin every run with extra Clock Cycles for stronger early defense placement.',
    perRankValue: 10,
  },
  {
    id: 'hw_hp',
    title: 'ECC Core Shielding',
    tag: 'HW // ECC',
    accentColor: '#34d399',
    maxRank: 5,
    costs: [18, 32, 50, 75, 105],
    perRankLabel: '+2 MAX INTEGRITY',
    description: 'Reinforce the CPU die with extra Max Integrity — protecting both survival and extraction %.',
    perRankValue: 2,
  },
  {
    id: 'hw_dmg',
    title: 'Base Bus Calibration',
    tag: 'HW // CAL',
    accentColor: '#22d3ee',
    maxRank: 6,
    costs: [20, 35, 55, 80, 115, 155],
    perRankLabel: '+4% MODULE DMG',
    description: 'Permanently boosts base damage output of all deployed defense modules.',
    perRankValue: 0.04,
  },
  {
    id: 'hw_salvage',
    title: 'Component Recovery',
    tag: 'HW // SALVAGE',
    accentColor: '#fb923c',
    maxRank: 5,
    costs: [18, 32, 52, 78, 110],
    perRankLabel: '+5% SALVAGE',
    description: 'Recover more Clock Cycles when uninstalling modules (40% base up to 65%).',
    perRankValue: 0.05,
  },
  {
    id: 'hw_data',
    title: 'Telemetry Harvester',
    tag: 'HW // DATA',
    accentColor: '#38bdf8',
    maxRank: 5,
    costs: [25, 45, 72, 105, 145],
    perRankLabel: '+8% DATA YIELD',
    description: 'Extract permanently higher Threat Data from cleared waves, anomalies, and bosses.',
    perRankValue: 0.08,
  },
  {
    id: 'hw_reroll',
    title: 'Patch Reroll Bus',
    tag: 'HW // DRAFT',
    accentColor: '#c084fc',
    maxRank: 3,
    costs: [30, 60, 100],
    perRankLabel: '+1 BOSS REROLL',
    description: 'Grants extra Rerolls for post-Apex-Boss Patch Drafts (up to 4 per run).',
    perRankValue: 1,
  },
];

export const HARDWARE_BY_ID: Record<HardwareUpgradeId, HardwareUpgradeDefinition> = Object.fromEntries(
  HARDWARE_UPGRADES.map((h) => [h.id, h])
) as Record<HardwareUpgradeId, HardwareUpgradeDefinition>;

export function createDefaultHardwareRanks(): Record<HardwareUpgradeId, number> {
  return {
    hw_clk: 0,
    hw_hp: 0,
    hw_dmg: 0,
    hw_salvage: 0,
    hw_data: 0,
    hw_reroll: 0,
  };
}

export const RESEARCH_NODES: ResearchNodeDefinition[] = [
  // ==================== PERIMETER & PRECISION (6) ====================
  {
    id: 'fw_t1',
    branch: 'perimeter',
    title: 'Firewall Turret',
    tag: 'FW-01 // BASE',
    cost: 0,
    requires: [],
    accentColor: '#22d3ee',
    description: 'Standard boot-sector packet filter. Always pre-installed on every motherboard.',
    effectLabel: 'STARTER MODULE',
    unlocksTower: 'firewall',
  },
  {
    id: 'fw_t2',
    branch: 'perimeter',
    title: 'Stateful Firewall v2',
    tag: 'FW-01 // T2',
    cost: 40,
    requires: ['fw_t1'],
    accentColor: '#22d3ee',
    description: 'Unlocks Tier-2 upgrades for Firewall Turrets (+71% damage, faster fire rate & range).',
    effectLabel: 'UNLOCKS FW TIER 2',
    unlocksTier: { towerId: 'firewall', tier: 2 },
  },
  {
    id: 'fw_t3',
    branch: 'perimeter',
    title: 'Firewall Specializations',
    tag: 'FW-01 // T3 A/B',
    cost: 140,
    requires: ['fw_t2'],
    accentColor: '#22d3ee',
    description: 'Unlocks Tier-3 branching specs: 3A Stateful Gatling & 3B Railgun Filter.',
    effectLabel: 'UNLOCKS FW TIER 3A/3B',
    unlocksTier: { towerId: 'firewall', tier: 3 },
  },
  {
    id: 'scn_t1',
    branch: 'perimeter',
    title: 'Heuristic Scanner',
    tag: 'SCN-05 // T1',
    cost: 60,
    requires: ['fw_t1'],
    accentColor: '#34d399',
    description: 'Unlocks the long-range Heuristic Scanner: reveals stealthed Rootkits & pierces Ransomware armor.',
    effectLabel: 'UNLOCKS SCANNER',
    unlocksTower: 'scanner',
  },
  {
    id: 'scn_t2',
    branch: 'perimeter',
    title: 'Deep Packet Array',
    tag: 'SCN-05 // T2',
    cost: 165,
    requires: ['scn_t1'],
    accentColor: '#34d399',
    description: 'Unlocks Tier-2 upgrades for Heuristic Scanners (330px sweep & high-penetration beam).',
    effectLabel: 'UNLOCKS SCN TIER 2',
    unlocksTier: { towerId: 'scanner', tier: 2 },
  },
  {
    id: 'scn_t3',
    branch: 'perimeter',
    title: 'Scanner Specializations',
    tag: 'SCN-05 // T3 A/B',
    cost: 280,
    requires: ['scn_t2'],
    accentColor: '#34d399',
    description: 'Unlocks Tier-3 specs: 3A Zero-Day Rail (boss execute) & 3B Neural Telemetry (+35% vuln mark).',
    effectLabel: 'UNLOCKS SCN TIER 3A/3B',
    unlocksTier: { towerId: 'scanner', tier: 3 },
  },

  // ==================== CONTROL & HEAVY AoE (9) ====================
  {
    id: 'qn_t1',
    branch: 'control',
    title: 'Quarantine Node',
    tag: 'QN-02 // T1',
    cost: 50,
    requires: ['fw_t1'],
    accentColor: '#818cf8',
    description: 'Unlocks the Quarantine Node: radial clock-throttle pulses slowing malware clusters.',
    effectLabel: 'UNLOCKS QUARANTINE',
    unlocksTower: 'quarantine',
  },
  {
    id: 'qn_t2',
    branch: 'control',
    title: 'Sandbox Pulse v2',
    tag: 'QN-02 // T2',
    cost: 120,
    requires: ['qn_t1'],
    accentColor: '#818cf8',
    description: 'Unlocks Tier-2 upgrades for Quarantine Nodes (48% slow over a wider perimeter).',
    effectLabel: 'UNLOCKS QN TIER 2',
    unlocksTier: { towerId: 'quarantine', tier: 2 },
  },
  {
    id: 'qn_t3',
    branch: 'control',
    title: 'Quarantine Specializations',
    tag: 'QN-02 // T3 A/B',
    cost: 225,
    requires: ['qn_t2'],
    accentColor: '#818cf8',
    description: 'Unlocks Tier-3 specs: 3A Deep Freeze Sandbox (micro-stun) & 3B Decryptor Field (stealth reveal + armor shred).',
    effectLabel: 'UNLOCKS QN TIER 3A/3B',
    unlocksTier: { towerId: 'quarantine', tier: 3 },
  },
  {
    id: 'cap_t1',
    branch: 'control',
    title: 'Arc Capacitor',
    tag: 'CAP-03 // T1',
    cost: 80,
    requires: ['fw_t1'],
    accentColor: '#a855f7',
    description: 'Unlocks the Arc Capacitor: high-voltage chain lightning leaping across 3 malware packets.',
    effectLabel: 'UNLOCKS CAPACITOR',
    unlocksTower: 'capacitor',
  },
  {
    id: 'cap_t2',
    branch: 'control',
    title: 'HV Capacitor Bank',
    tag: 'CAP-03 // T2',
    cost: 155,
    requires: ['cap_t1'],
    accentColor: '#a855f7',
    description: 'Unlocks Tier-2 upgrades for Arc Capacitors (5-target lightning bounce & boosted shield shred).',
    effectLabel: 'UNLOCKS CAP TIER 2',
    unlocksTier: { towerId: 'capacitor', tier: 2 },
  },
  {
    id: 'cap_t3',
    branch: 'control',
    title: 'Capacitor Specializations',
    tag: 'CAP-03 // T3 A/B',
    cost: 265,
    requires: ['cap_t2'],
    accentColor: '#a855f7',
    description: 'Unlocks Tier-3 specs: 3A Tesla Bus Array (8 chains) & 3B Surge Overload (shield breaker + stun).',
    effectLabel: 'UNLOCKS CAP TIER 3A/3B',
    unlocksTier: { towerId: 'capacitor', tier: 3 },
  },
  {
    id: 'mrt_t1',
    branch: 'control',
    title: 'Checksum Mortar',
    tag: 'CHK-04 // T1',
    cost: 105,
    requires: ['qn_t1'],
    accentColor: '#fb923c',
    description: 'Unlocks the Checksum Mortar: arcing AoE blast shells ideal for chokepoints and Trojan splits.',
    effectLabel: 'UNLOCKS MORTAR',
    unlocksTower: 'mortar',
  },
  {
    id: 'mrt_t2',
    branch: 'control',
    title: 'Hash Cannon v2',
    tag: 'CHK-04 // T2',
    cost: 175,
    requires: ['mrt_t1'],
    accentColor: '#fb923c',
    description: 'Unlocks Tier-2 upgrades for Checksum Mortars (heavier 84px AoE detonations).',
    effectLabel: 'UNLOCKS MRT TIER 2',
    unlocksTier: { towerId: 'mortar', tier: 2 },
  },
  {
    id: 'mrt_t3',
    branch: 'control',
    title: 'Mortar Specializations',
    tag: 'CHK-04 // T3 A/B',
    cost: 295,
    requires: ['mrt_t2'],
    accentColor: '#fb923c',
    description: 'Unlocks Tier-3 specs: 3A Thermal Purge (burning trace zones) & 3B Cluster Decompiler (120px blast).',
    effectLabel: 'UNLOCKS MRT TIER 3A/3B',
    unlocksTier: { towerId: 'mortar', tier: 3 },
  },

  // ==================== SUPPORT & KERNEL SYSTEMS (7) ====================
  {
    id: 'clk_t1',
    branch: 'systems',
    title: 'Overclock Relay',
    tag: 'CLK-06 // T1',
    cost: 90,
    requires: ['fw_t1'],
    accentColor: '#facc15',
    description: 'Unlocks the Overclock Relay: aura hub boosting adjacent modules fire rate (+18%) and range (+10%).',
    effectLabel: 'UNLOCKS RELAY',
    unlocksTower: 'overclock',
  },
  {
    id: 'clk_t2',
    branch: 'systems',
    title: 'Dual-Phase VRM',
    tag: 'CLK-06 // T2',
    cost: 165,
    requires: ['clk_t1'],
    accentColor: '#facc15',
    description: 'Unlocks Tier-2 upgrades for Overclock Relays (+28% rate & +15% range aura).',
    effectLabel: 'UNLOCKS CLK TIER 2',
    unlocksTier: { towerId: 'overclock', tier: 2 },
  },
  {
    id: 'clk_t3',
    branch: 'systems',
    title: 'Relay Specializations',
    tag: 'CLK-06 // T3 A/B',
    cost: 275,
    requires: ['clk_t2'],
    accentColor: '#facc15',
    description: 'Unlocks Tier-3 specs: 3A Liquid-Cooled Clock (+45% rate) & 3B Cache Harvester (+25 CLK/wave & +15% bounty).',
    effectLabel: 'UNLOCKS CLK TIER 3A/3B',
    unlocksTier: { towerId: 'overclock', tier: 3 },
  },
  {
    id: 'ab_purge',
    branch: 'systems',
    title: 'System Purge [Q]',
    tag: 'CTRL+ALT+DEL',
    cost: 60,
    requires: ['fw_t1'],
    accentColor: '#f43f5e',
    description: 'Unlocks the System Purge active EMP strike (80 CLK · 240 true damage + 2.4s stun in target radius).',
    effectLabel: 'UNLOCKS [Q] PURGE',
    unlocksAbility: 'purge',
  },
  {
    id: 'ab_overclock',
    branch: 'systems',
    title: 'Turbo Overclock [W]',
    tag: 'TURBO BOOST',
    cost: 85,
    requires: ['clk_t1'],
    accentColor: '#facc15',
    description: 'Unlocks Turbo Overclock (120 CLK): doubles fire rate of every module on the board for 8 seconds.',
    effectLabel: 'UNLOCKS [W] TURBO',
    unlocksAbility: 'overclock',
  },
  {
    id: 'ab_sandbox',
    branch: 'systems',
    title: 'Quarantine Sandbox [E]',
    tag: 'ISOLATE',
    cost: 80,
    requires: ['qn_t1'],
    accentColor: '#38bdf8',
    description: 'Unlocks Quarantine Sandbox (60 CLK): drops a 5s containment dome freezing packets and stripping stealth/shields.',
    effectLabel: 'UNLOCKS [E] SANDBOX',
    unlocksAbility: 'sandbox',
  },
  {
    id: 'sys_cdr',
    branch: 'systems',
    title: 'Interrupt Bus Optimizer',
    tag: 'SYS // CDR',
    cost: 160,
    requires: ['ab_purge'],
    accentColor: '#f43f5e',
    description: 'Permanently reduces cooldowns of all unlocked Active System Abilities by 20%.',
    effectLabel: '-20% ABILITY CD',
    abilityCdr: 0.2,
  },
];

export const RESEARCH_BY_ID: Record<ResearchNodeId, ResearchNodeDefinition> = Object.fromEntries(
  RESEARCH_NODES.map((n) => [n.id, n])
) as Record<ResearchNodeId, ResearchNodeDefinition>;

export const DEFAULT_RESEARCH_NODES: ResearchNodeId[] = ['fw_t1'];

export function getHardwareUpgradeNextCost(id: HardwareUpgradeId, currentRank: number): number | null {
  const def = HARDWARE_BY_ID[id];
  if (!def || currentRank >= def.maxRank) return null;
  return def.costs[currentRank];
}

export function buildResearchProfile(
  unlockedIds: ResearchNodeId[],
  hardwareRanks: Partial<Record<HardwareUpgradeId, number>> = {}
): ResearchProfile {
  const set = new Set<ResearchNodeId>(['fw_t1', ...unlockedIds]);
  const ranks: Record<HardwareUpgradeId, number> = {
    ...createDefaultHardwareRanks(),
  };
  for (const h of HARDWARE_UPGRADES) {
    const r = hardwareRanks[h.id] ?? 0;
    ranks[h.id] = Math.max(0, Math.min(h.maxRank, Math.floor(r)));
  }

  const unlockedTowers: Record<TowerTypeId, boolean> = {
    firewall: false,
    quarantine: false,
    capacitor: false,
    mortar: false,
    scanner: false,
    overclock: false,
  };

  const maxTierByTower: Record<TowerTypeId, 0 | 1 | 2 | 3> = {
    firewall: 0,
    quarantine: 0,
    capacitor: 0,
    mortar: 0,
    scanner: 0,
    overclock: 0,
  };

  const unlockedAbilities: Record<AbilityId, boolean> = {
    purge: false,
    overclock: false,
    sandbox: false,
  };

  let abilityCdr = 0;

  for (const id of set) {
    const node = RESEARCH_BY_ID[id];
    if (!node) continue;

    if (node.unlocksTower) {
      unlockedTowers[node.unlocksTower] = true;
      if (maxTierByTower[node.unlocksTower] < 1) {
        maxTierByTower[node.unlocksTower] = 1;
      }
    }
    if (node.unlocksTier) {
      const { towerId, tier } = node.unlocksTier;
      if (maxTierByTower[towerId] < tier) {
        maxTierByTower[towerId] = tier;
      }
    }
    if (node.unlocksAbility) {
      unlockedAbilities[node.unlocksAbility] = true;
    }
    if (node.abilityCdr) {
      abilityCdr += node.abilityCdr;
    }
  }

  for (const tId of Object.keys(unlockedTowers) as TowerTypeId[]) {
    if (!unlockedTowers[tId]) {
      maxTierByTower[tId] = 0;
    }
  }

  return {
    unlockedNodes: Array.from(set),
    hardwareRanks: ranks,
    unlockedTowers,
    maxTierByTower,
    unlockedAbilities,
    startingClkBonus: ranks.hw_clk * HARDWARE_BY_ID.hw_clk.perRankValue,
    maxIntegrityBonus: ranks.hw_hp * HARDWARE_BY_ID.hw_hp.perRankValue,
    baseDamageMult: 1 + ranks.hw_dmg * HARDWARE_BY_ID.hw_dmg.perRankValue,
    salvageRefundRatio: Math.min(0.9, SELL_REFUND_RATIO + ranks.hw_salvage * HARDWARE_BY_ID.hw_salvage.perRankValue),
    dataYieldMult: 1 + ranks.hw_data * HARDWARE_BY_ID.hw_data.perRankValue,
    bonusRerolls: ranks.hw_reroll * HARDWARE_BY_ID.hw_reroll.perRankValue,
    abilityCooldownMult: Math.max(0.5, 1 - abilityCdr),
  };
}

export function canUnlockResearchNode(
  nodeId: ResearchNodeId,
  unlocked: ResearchNodeId[],
  availableData: number
): boolean {
  const node = RESEARCH_BY_ID[nodeId];
  if (!node) return false;
  if (unlocked.includes(nodeId)) return false;
  if (availableData < node.cost) return false;
  return node.requires.every((req) => unlocked.includes(req));
}

export function computeTotalResearchSpent(
  unlocked: ResearchNodeId[],
  hardwareRanks: Partial<Record<HardwareUpgradeId, number>> = {}
): number {
  let total = 0;
  for (const id of unlocked) {
    const node = RESEARCH_BY_ID[id];
    if (node && id !== 'fw_t1') total += node.cost;
  }
  for (const hw of HARDWARE_UPGRADES) {
    const r = Math.max(0, Math.min(hw.maxRank, hardwareRanks[hw.id] ?? 0));
    for (let i = 0; i < r; i++) {
      total += hw.costs[i];
    }
  }
  return total;
}

export function buildAllUnlockedProfile(): ResearchProfile {
  const fullRanks: Record<HardwareUpgradeId, number> = {
    hw_clk: HARDWARE_BY_ID.hw_clk.maxRank,
    hw_hp: HARDWARE_BY_ID.hw_hp.maxRank,
    hw_dmg: HARDWARE_BY_ID.hw_dmg.maxRank,
    hw_salvage: HARDWARE_BY_ID.hw_salvage.maxRank,
    hw_data: HARDWARE_BY_ID.hw_data.maxRank,
    hw_reroll: HARDWARE_BY_ID.hw_reroll.maxRank,
  };
  return buildResearchProfile(
    RESEARCH_NODES.map((n) => n.id),
    fullRanks
  );
}
