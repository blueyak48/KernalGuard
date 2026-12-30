import type { PadModifierDefinition, PadModifierId } from '../types/game';

export const PAD_MODIFIER_LIST: PadModifierDefinition[] = [
  {
    id: 'rate',
    label: '+20% Fire Rate',
    shortTag: '+20% SPD',
    color: '#facc15',
    description: 'Overclocked clock-trace socket: mounted module fires 20% faster.',
    bonus: 0.2,
  },
  {
    id: 'range',
    label: '+20% Range',
    shortTag: '+20% RNG',
    color: '#22d3ee',
    description: 'Signal-boosted bus socket: mounted module gains 20% attack & aura range.',
    bonus: 0.2,
  },
  {
    id: 'damage',
    label: '+20% Damage',
    shortTag: '+20% DMG',
    color: '#fb923c',
    description: 'High-voltage rail socket: mounted module deals 20% bonus damage.',
    bonus: 0.2,
  },
  {
    id: 'bounty',
    label: '+20% CLK Bounty',
    shortTag: '+20% CLK',
    color: '#34d399',
    description: 'Cache-tap socket: kills by mounted module yield 20% extra Clock Cycles.',
    bonus: 0.2,
  },
];

export const PAD_MODIFIERS_BY_ID: Record<PadModifierId, PadModifierDefinition> = Object.fromEntries(
  PAD_MODIFIER_LIST.map((m) => [m.id, m])
) as Record<PadModifierId, PadModifierDefinition>;

export function formatSeedCode(seed: number): string {
  const hex = (seed >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}
