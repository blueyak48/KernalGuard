import type { BiosModifierDefinition, BiosModifierId } from '../types/game';

export const BIOS_MODIFIERS: BiosModifierDefinition[] = [
  {
    id: 'bios_speed',
    name: 'Overclocked Bus',
    code: 'BIOS // +20% SPD',
    accentColor: '#fb923c',
    dataBonus: 0.2,
    shortEffect: 'Malware +20% Speed',
    description: 'Increases clock frequency on ingress traces — all malware traverses buses 20% faster.',
  },
  {
    id: 'bios_hp',
    name: 'Hardened Payloads',
    code: 'BIOS // +25% HP',
    accentColor: '#f43f5e',
    dataBonus: 0.25,
    shortEffect: 'Malware +25% HP',
    description: 'Incoming virus payloads carry reinforced encryption headers (+25% Max HP).',
  },
  {
    id: 'bios_sockets',
    name: 'Dead Sockets',
    code: 'BIOS // -4 PADS',
    accentColor: '#facc15',
    dataBonus: 0.25,
    shortEffect: '4 Pads Shorted',
    description: 'Shorts out 4 random motherboard socket pads at boot, restricting placement options.',
  },
  {
    id: 'bios_stealth',
    name: 'Early Stealth',
    code: 'BIOS // CLOAK W4+',
    accentColor: '#c084fc',
    dataBonus: 0.3,
    shortEffect: '20% Cloaked W4+',
    description: 'Starting Wave 4, 20% of non-boss malware spawns with active Rootkit stealth cloaks.',
  },
  {
    id: 'bios_no_heal',
    name: 'Read-Only Core',
    code: 'BIOS // NO HEAL',
    accentColor: '#38bdf8',
    dataBonus: 0.2,
    shortEffect: 'No CPU Healing',
    description: 'Locks the CPU socket in read-only mode — Integrity damage cannot be repaired mid-run.',
  },
];

export const BIOS_BY_ID: Record<BiosModifierId, BiosModifierDefinition> = Object.fromEntries(
  BIOS_MODIFIERS.map((b) => [b.id, b])
) as Record<BiosModifierId, BiosModifierDefinition>;

export function computeBiosDataMultiplier(activeIds: BiosModifierId[]): number {
  let bonus = 0;
  const seen = new Set<BiosModifierId>();
  for (const id of activeIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const def = BIOS_BY_ID[id];
    if (def) bonus += def.dataBonus;
  }
  return 1 + bonus;
}
