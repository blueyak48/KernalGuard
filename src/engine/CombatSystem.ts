import { createBaseRunModifiers } from '../data/patches';
import { getTowerTierStats } from '../data/towers';
import type {
  EnemyInstance,
  HazardZone,
  PadModifierId,
  RunModifiers,
  TowerInstance,
  TowerTierStats,
} from '../types/game';
import { CompiledLane, distSq } from './PathUtils';

export interface DamageOptions {
  armorPierce?: number;
  shieldMultiplier?: number;
  executeBonus?: number;
  bossBonus?: number;
  ignoreArmor?: boolean;
}

export interface DamageResult {
  totalDealt: number;
  shieldDamage: number;
  hpDamage: number;
  killed: boolean;
}

export function isEnemyTargetable(enemy: EnemyInstance): boolean {
  return !enemy.stealthed || enemy.revealedTimer > 0;
}

export function recomputeTowerAuras(
  towers: TowerInstance[],
  globalOverclockActive: boolean,
  mods: RunModifiers = createBaseRunModifiers(),
  padModifiers: Record<string, PadModifierId> = {}
): void {
  const globalOverclockMult = globalOverclockActive ? 2.0 : 1.0;

  for (const tower of towers) {
    const padMod = padModifiers[tower.padId];
    const padRateMult = padMod === 'rate' ? 1.2 : 1.0;
    const padRangeMult = padMod === 'range' ? 1.2 : 1.0;
    const padBountyMult = padMod === 'bounty' ? 1.2 : 1.0;

    tower.effectiveFireRateMult =
      globalOverclockMult * mods.globalFireRateMult * mods.towerFireRateMult[tower.typeId] * padRateMult;
    tower.effectiveRangeMult = mods.globalRangeMult * mods.towerRangeMult[tower.typeId] * padRangeMult;
    tower.effectiveBountyMult = mods.bountyMult * padBountyMult;
    tower.buffedByIds = [];
  }

  const relays = towers.filter((t) => t.typeId === 'overclock' && t.jammedTimer <= 0);
  if (relays.length === 0) return;

  for (const tower of towers) {
    if (tower.typeId === 'overclock') continue;
    let bestRate = 0;
    let extraRate = 0;
    let bestRange = 0;
    let bestBounty = 0;

    for (const relay of relays) {
      const stats = getTowerTierStats(relay.typeId, relay.tier, relay.branch);
      const relayRange = stats.range * relay.effectiveRangeMult;
      const rSq = relayRange * relayRange;
      if (distSq(tower.pos, relay.pos) <= rSq) {
        tower.buffedByIds.push(relay.id);
        const rateBonus = stats.auraFireRateBonus ?? 0;
        if (rateBonus > bestRate) {
          extraRate += bestRate * 0.4;
          bestRate = rateBonus;
        } else {
          extraRate += rateBonus * 0.4;
        }
        bestRange = Math.max(bestRange, stats.auraRangeBonus ?? 0);
        bestBounty = Math.max(bestBounty, (stats.auraBountyBonus ?? 0) + mods.overclockBountyBonus);
      }
    }

    const totalRateBonus = Math.min(0.85, bestRate + extraRate);
    tower.effectiveFireRateMult *= 1 + totalRateBonus;
    tower.effectiveRangeMult *= 1 + bestRange;
    tower.effectiveBountyMult *= 1 + bestBounty;
  }
}

export function updateStealthDetection(
  towers: TowerInstance[],
  enemies: EnemyInstance[],
  hazards: HazardZone[],
  mods: RunModifiers = createBaseRunModifiers()
): void {
  const detectors: Array<{ x: number; y: number; rSq: number }> = [];

  for (const tower of towers) {
    if (tower.jammedTimer > 0) continue;
    const stats = getTowerTierStats(tower.typeId, tower.tier, tower.branch);
    const reveals = Boolean(stats.revealsStealth) || (tower.typeId === 'firewall' && mods.firewallRevealsStealth);
    if (reveals) {
      const r = stats.range * tower.effectiveRangeMult;
      detectors.push({ x: tower.pos.x, y: tower.pos.y, rSq: r * r });
    }
  }

  for (const hz of hazards) {
    if (hz.kind === 'sandbox') {
      detectors.push({ x: hz.pos.x, y: hz.pos.y, rSq: hz.radius * hz.radius });
    }
  }

  if (detectors.length === 0) return;

  for (const enemy of enemies) {
    if (!enemy.stealthed) continue;
    for (const det of detectors) {
      const dx = enemy.pos.x - det.x;
      const dy = enemy.pos.y - det.y;
      if (dx * dx + dy * dy <= det.rSq) {
        enemy.revealedTimer = Math.max(enemy.revealedTimer, 0.35);
        break;
      }
    }
  }
}

export function selectTowerTarget(
  tower: TowerInstance,
  stats: TowerTierStats,
  enemies: EnemyInstance[],
  lanes: CompiledLane[]
): EnemyInstance | null {
  const effRange = stats.range * tower.effectiveRangeMult;
  const rSq = effRange * effRange;
  let best: EnemyInstance | null = null;
  let bestScore = -Infinity;

  for (const enemy of enemies) {
    if (enemy.hp <= 0) continue;
    if (!isEnemyTargetable(enemy)) continue;
    const dSq = distSq(tower.pos, enemy.pos);
    if (dSq > rSq) continue;

    const laneLen = lanes[enemy.laneIndex]?.totalLength || 1;
    const progress = enemy.distance / laneLen;

    let score = 0;
    switch (tower.priority) {
      case 'first':
        score = progress;
        break;
      case 'last':
        score = -progress;
        break;
      case 'strong':
        score = enemy.hp + enemy.shield + (enemy.isBoss ? 100000 : enemy.isMiniBoss ? 25000 : 0);
        break;
      case 'close':
        score = -dSq;
        break;
    }

    if (score > bestScore) {
      bestScore = score;
      best = enemy;
    }
  }

  return best;
}

export function findChainTargets(
  firstTarget: EnemyInstance,
  maxTargets: number,
  chainRange: number,
  enemies: EnemyInstance[]
): EnemyInstance[] {
  const result: EnemyInstance[] = [firstTarget];
  const visited = new Set<string>([firstTarget.id]);
  const rSq = chainRange * chainRange;
  let current = firstTarget;

  while (result.length < maxTargets) {
    let nextBest: EnemyInstance | null = null;
    let nextBestDistSq = Infinity;

    for (const candidate of enemies) {
      if (candidate.hp <= 0) continue;
      if (visited.has(candidate.id)) continue;
      if (!isEnemyTargetable(candidate)) continue;
      const dSq = distSq(current.pos, candidate.pos);
      if (dSq <= rSq && dSq < nextBestDistSq) {
        nextBestDistSq = dSq;
        nextBest = candidate;
      }
    }

    if (!nextBest) break;
    visited.add(nextBest.id);
    result.push(nextBest);
    current = nextBest;
  }

  return result;
}

export function applyDamageToEnemy(
  enemy: EnemyInstance,
  rawDamage: number,
  opts: DamageOptions = {}
): DamageResult {
  if (enemy.hp <= 0 || rawDamage <= 0) {
    return { totalDealt: 0, shieldDamage: 0, hpDamage: 0, killed: false };
  }

  let dmg = rawDamage;
  if (opts.bossBonus && (enemy.isBoss || enemy.isMiniBoss)) {
    dmg *= 1 + opts.bossBonus;
  }
  if (opts.executeBonus && enemy.hp < enemy.maxHp * 0.5) {
    dmg *= 1 + opts.executeBonus;
  }

  const vuln = enemy.vulnTimer > 0 ? enemy.vulnMultiplier : 1;
  dmg *= vuln;

  let shieldDamage = 0;
  let hpDamage = 0;

  if (enemy.shield > 0) {
    const shieldMult = opts.shieldMultiplier ?? 1;
    const effectiveVsShield = dmg * shieldMult;
    if (effectiveVsShield <= enemy.shield) {
      enemy.shield -= effectiveVsShield;
      shieldDamage = effectiveVsShield;
      dmg = 0;
    } else {
      shieldDamage = enemy.shield;
      const fractionConsumed = enemy.shield / effectiveVsShield;
      enemy.shield = 0;
      dmg *= 1 - fractionConsumed;
    }
  }

  if (dmg > 0) {
    const shred = enemy.armorShredTimer > 0 ? enemy.armorShred : 0;
    const pierce = opts.ignoreArmor ? 1 : Math.min(1, opts.armorPierce ?? 0);
    const effectiveArmor = Math.max(0, enemy.armor - shred) * Math.max(0, 1 - pierce);
    hpDamage = Math.max(1, dmg * (1 - effectiveArmor));
    enemy.hp = Math.max(0, enemy.hp - hpDamage);
  }

  enemy.hitFlash = 0.14;
  return {
    totalDealt: shieldDamage + hpDamage,
    shieldDamage,
    hpDamage,
    killed: enemy.hp <= 0,
  };
}
