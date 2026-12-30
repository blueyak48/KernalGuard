import type { AbilityDefinition, AbilityId } from '../types/game';

export const ABILITY_LIST: AbilityDefinition[] = [
  {
    id: 'purge',
    name: 'System Purge',
    code: 'CTRL+ALT+DEL',
    hotkey: 'Q',
    clkCost: 80,
    cooldown: 55,
    targeted: true,
    radius: 135,
    duration: 0,
    damage: 240,
    stunDuration: 2.4,
    accentColor: '#f43f5e',
    description:
      'Deploy a targeted EMP wipe anywhere on the board: deals 240 true damage (ignores armor) and halts all malware in radius for 2.4s.',
  },
  {
    id: 'overclock',
    name: 'Turbo Overclock',
    code: 'TURBO BOOST',
    hotkey: 'W',
    clkCost: 120,
    cooldown: 45,
    targeted: false,
    radius: 0,
    duration: 8.0,
    damage: 0,
    stunDuration: 0,
    accentColor: '#facc15',
    description:
      'Overvolts the entire motherboard bus for 8 seconds, doubling (+100%) fire rate of every active defense module.',
  },
  {
    id: 'sandbox',
    name: 'Quarantine Sandbox',
    code: 'ISOLATE',
    hotkey: 'E',
    clkCost: 60,
    cooldown: 35,
    targeted: true,
    radius: 120,
    duration: 5.0,
    damage: 35,
    stunDuration: 0,
    accentColor: '#38bdf8',
    description:
      'Drops an isolated containment cage for 5s that freezes packets inside (85% slow + micro-lock), strips stealth, and drains encryption shields.',
  },
];

export const ABILITIES_BY_ID: Record<AbilityId, AbilityDefinition> = Object.fromEntries(
  ABILITY_LIST.map((a) => [a.id, a])
) as Record<AbilityId, AbilityDefinition>;
