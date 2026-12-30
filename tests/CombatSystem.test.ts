import { describe, expect, it } from 'vitest';
import { computeRunModifiers } from '../src/data/patches';
import { getTowerTierStats } from '../src/data/towers';
import {
  applyDamageToEnemy,
  findChainTargets,
  isEnemyTargetable,
  recomputeTowerAuras,
  selectTowerTarget,
  updateStealthDetection,
} from '../src/engine/CombatSystem';
import { compileLane } from '../src/engine/PathUtils';
import type { EnemyInstance, TowerInstance } from '../src/types/game';

function makeEnemy(overrides: Partial<EnemyInstance> = {}): EnemyInstance {
  return {
    id: 'e1',
    typeId: 'adware',
    laneIndex: 0,
    distance: 100,
    pos: { x: 100, y: 100 },
    angle: 0,
    hp: 100,
    maxHp: 100,
    shield: 0,
    maxShield: 0,
    armor: 0,
    baseSpeed: 80,
    bounty: 10,
    dataBounty: 0,
    score: 25,
    breachDamage: 1,
    stealthed: false,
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
    shieldRegenTimer: 0,
    hitFlash: 0,
    isBoss: false,
    isMiniBoss: false,
    abilityTimer: 0,
    spawnedThresholds: [],
    cloakCycleTimer: 0,
    ...overrides,
  };
}

function makeTower(overrides: Partial<TowerInstance> = {}): TowerInstance {
  return {
    id: 't1',
    typeId: 'firewall',
    padId: 'p1',
    pos: { x: 100, y: 150 },
    tier: 1,
    priority: 'first',
    totalInvested: 60,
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
    ...overrides,
  };
}

describe('CombatSystem', () => {
  it('applies shield absorption before HP, armor mitigation, armor pierce, and vulnerability', () => {
    const enemy = makeEnemy({
      hp: 200,
      maxHp: 200,
      shield: 50,
      maxShield: 50,
      armor: 0.5,
      vulnMultiplier: 1.5,
      vulnTimer: 4,
    });

    const res = applyDamageToEnemy(enemy, 100, { shieldMultiplier: 2.0, armorPierce: 0.5 });
    expect(enemy.shield).toBe(0);
    expect(res.shieldDamage).toBeCloseTo(50, 3);
    expect(res.hpDamage).toBeCloseTo(93.75, 3);
    expect(enemy.hp).toBeCloseTo(106.25, 3);
    expect(res.killed).toBe(false);
  });

  it('keeps stealthed Rootkits untargetable until revealed by Scanner or Deep Scan Firmware patch', () => {
    const rootkit = makeEnemy({ id: 'rtk', typeId: 'rootkit', stealthed: true, pos: { x: 200, y: 150 } });
    const fw = makeTower({ id: 'fw', typeId: 'firewall', pos: { x: 100, y: 150 } });

    // Without Deep Scan Firmware, Firewall does not reveal stealth
    updateStealthDetection([fw], [rootkit], []);
    expect(isEnemyTargetable(rootkit)).toBe(false);

    // With Deep Scan Firmware patch, Firewall exposes stealthed Rootkits
    const mods = computeRunModifiers(['fw_deep_scan']);
    updateStealthDetection([fw], [rootkit], [], mods);
    expect(isEnemyTargetable(rootkit)).toBe(true);

    // Heuristic Scanner passively exposes stealth without patches
    const rootkit2 = makeEnemy({ id: 'rtk2', typeId: 'rootkit', stealthed: true, pos: { x: 200, y: 150 } });
    const scanner = makeTower({ id: 'scn', typeId: 'scanner', pos: { x: 100, y: 150 } });
    updateStealthDetection([scanner], [rootkit2], []);
    expect(isEnemyTargetable(rootkit2)).toBe(true);
  });

  it('computes Overclock Relay auras combined with Patch Draft multipliers and Turbo Overclock', () => {
    const fw = makeTower({ id: 'fw', typeId: 'firewall', pos: { x: 100, y: 100 } });
    const relay = makeTower({
      id: 'rel',
      typeId: 'overclock',
      tier: 3,
      branch: 'B',
      pos: { x: 180, y: 100 },
    });

    const mods = computeRunModifiers(['thermal_paste']);
    recomputeTowerAuras([fw, relay], false, mods);
    expect(fw.buffedByIds).toContain('rel');
    expect(fw.effectiveFireRateMult).toBeCloseTo(1.1 * 1.28, 3);
    expect(fw.effectiveRangeMult).toBeCloseTo(1.15, 3);
    expect(fw.effectiveBountyMult).toBeCloseTo(1.12, 3);

    recomputeTowerAuras([fw, relay], true, mods);
    expect(fw.effectiveFireRateMult).toBeCloseTo(1.1 * 1.28 * 2, 3);
  });

  it('respects targeting priorities (first, strong, last, close) and chain deduplication', () => {
    const lane = compileLane({
      id: 'l0',
      entryLabel: 'IN',
      color: '#fff',
      points: [
        { x: 0, y: 100 },
        { x: 500, y: 100 },
      ],
    });
    const eFront = makeEnemy({ id: 'front', distance: 260, pos: { x: 190, y: 100 }, hp: 40 });
    const eStrong = makeEnemy({ id: 'strong', distance: 150, pos: { x: 150, y: 100 }, hp: 400 });
    const eBack = makeEnemy({ id: 'back', distance: 60, pos: { x: 110, y: 100 }, hp: 80 });
    const enemies = [eBack, eStrong, eFront];

    const tower = makeTower({ pos: { x: 115, y: 120 }, priority: 'first' });
    const stats = getTowerTierStats('firewall', 1);

    expect(selectTowerTarget(tower, stats, enemies, [lane])?.id).toBe('front');
    tower.priority = 'strong';
    expect(selectTowerTarget(tower, stats, enemies, [lane])?.id).toBe('strong');
    tower.priority = 'last';
    expect(selectTowerTarget(tower, stats, enemies, [lane])?.id).toBe('back');
    tower.priority = 'close';
    expect(selectTowerTarget(tower, stats, enemies, [lane])?.id).toBe('back');

    const chain = findChainTargets(eBack, 5, 100, enemies);
    expect(chain.map((e) => e.id)).toEqual(['back', 'strong', 'front']);
  });
});
