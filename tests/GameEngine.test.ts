import { describe, expect, it } from 'vitest';
import { computeBiosDataMultiplier } from '../src/data/bios';
import { ENEMIES_BY_ID } from '../src/data/enemies';
import { PATCHES_BY_ID } from '../src/data/patches';
import {
  buildAllUnlockedProfile,
  buildResearchProfile,
  canUnlockResearchNode,
  computeTotalResearchSpent,
  DEFAULT_RESEARCH_NODES,
  getHardwareUpgradeNextCost,
} from '../src/data/research';
import { GameEngine } from '../src/engine/GameEngine';
import { createDefaultSaveData, isMapUnlocked, StorageManager } from '../src/engine/Storage';

function simulateSeconds(engine: GameEngine, seconds: number): void {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    engine.step(1 / 60);
    if (engine.phase !== 'playing') break;
  }
}

describe('GameEngine — Post-Apex Checkpoint Extraction, Live R&D & Run-1 Balance', () => {
  it('enforces bare-bones Run 1 research locks (only Tier-1 Firewall unlocked initially)', () => {
    const starterProfile = buildResearchProfile(DEFAULT_RESEARCH_NODES);
    const engine = new GameEngine('nic01', starterProfile);
    engine.startMap('nic01', starterProfile, [], { seed: 12345, isTutorialRun: true });
    engine.clk = 1000;

    const fw = engine.placeTower('n5', 'firewall');
    expect(fw).not.toBeNull();
    expect(engine.placeTower('n6', 'quarantine')).toBeNull();
    expect(engine.placeTower('n7', 'capacitor')).toBeNull();
    expect(engine.placeTower('n8', 'mortar')).toBeNull();
    expect(engine.placeTower('n9', 'scanner')).toBeNull();
    expect(engine.placeTower('n10', 'overclock')).toBeNull();
    expect(engine.upgradeTower(fw!.id)).toBe(false);
    expect(engine.triggerAbility('purge', { x: 400, y: 300 })).toBe(false);
  });

  it('proves Run 1 (Tier-1 Firewalls only) sees the Wave 10 Rootkit breach CPU %, still beats Wave 10, and banks >= 60 DATA to unlock Heuristic Scanner live', () => {
    const starterProfile = buildResearchProfile(DEFAULT_RESEARCH_NODES);
    const engine = new GameEngine('nic01', starterProfile);
    engine.startMap('nic01', starterProfile, [], { seed: 12345, isTutorialRun: true });

    // Tutorial guarantees central islands + J2–J4 start open while 3 outer corner pads start sealed
    for (const corePad of ['n5', 'n6', 'n7', 'n8', 'n9']) {
      expect(engine.isPadLocked(corePad)).toBe(false);
    }
    expect(engine.lockedPadIds.length).toBe(3);

    // Casual human-like placement (only 9 Firewalls on central islands — zero sealed pad unlocks needed!)
    const buildOrder = ['n5', 'n8', 'n7', 'n9', 'n6', 'n11', 'n13', 'n12', 'n14'];
    let buildIdx = 0;

    let rootkitBreachedW10 = false;
    let checkpointEvent: { rawSectorData: number; dataBanked: number; extractionRatio: number } | null = null;
    engine.on((ev) => {
      if (ev.type === 'enemyBreached' && ev.enemy.typeId === 'rootkit' && engine.waveNumber === 10) {
        rootkitBreachedW10 = true;
      }
      if (ev.type === 'apexCheckpoint') {
        checkpointEvent = {
          rawSectorData: ev.rawSectorData,
          dataBanked: ev.dataBanked,
          extractionRatio: ev.extractionRatio,
        };
      }
    });

    for (let wave = 1; wave <= 10; wave++) {
      while (buildIdx < buildOrder.length && engine.clk >= 60) {
        const placed = engine.placeTower(buildOrder[buildIdx], 'firewall');
        if (placed) buildIdx++;
        else break;
      }
      expect(engine.startNextWave(), `Failed to start Wave ${wave}`).toBe(true);

      for (let step = 0; step < 60 * 90; step++) {
        while (buildIdx < buildOrder.length && engine.clk >= 60) {
          const placed = engine.placeTower(buildOrder[buildIdx], 'firewall');
          if (placed) buildIdx++;
          else break;
        }
        engine.step(1 / 60);
        if (engine.phase === 'defeat') break;
        if (engine.phase === 'drafting') break;
        if (engine.stats.wavesCleared >= wave) break;
      }

      expect(engine.phase, `Died on Wave ${wave} (integrity=${engine.integrity})`).not.toBe('defeat');
    }

    // Scripted Wave 10 stealthed Rootkit MUST slip past Tier-1 Firewalls so the player sees CPU % drop!
    expect(rootkitBreachedW10).toBe(true);
    expect(engine.integrity).toBeLessThan(engine.maxIntegrity);

    // Arrives at Wave 10 Apex Boss Checkpoint with >= 60 DATA to unlock Heuristic Scanner (scn_t1)!
    expect(engine.phase).toBe('drafting');
    expect(engine.waveNumber).toBe(10);
    expect(checkpointEvent).not.toBeNull();
    expect(checkpointEvent!.extractionRatio).toBeLessThan(1);
    expect(checkpointEvent!.dataBanked).toBeGreaterThanOrEqual(60);
    expect(canUnlockResearchNode('scn_t1', DEFAULT_RESEARCH_NODES, checkpointEvent!.dataBanked)).toBe(true);
    expect(engine.unbankedData).toBe(0);
    expect(engine.totalBankedThisRun).toBe(checkpointEvent!.dataBanked);

    // Live Post-Apex R&D Lab unlock of Heuristic Scanner activates immediately for Wave 11+!
    const upgradedProfile = buildResearchProfile(['fw_t1', 'scn_t1'], {
      hw_hp: 1,
      hw_reroll: 1,
    });
    const prevMaxHp = engine.maxIntegrity;
    const prevRerolls = engine.rerollsLeft;
    engine.applyLiveResearch(upgradedProfile);
    expect(engine.maxIntegrity).toBe(prevMaxHp + 2);
    expect(engine.rerollsLeft).toBe(prevRerolls + 1);
    expect(engine.isTowerUnlocked('scanner')).toBe(true);

    // Pick Apex Patch & resume into Wave 11
    const choice = engine.pendingDraft!.choices[0];
    expect(PATCHES_BY_ID[choice]).toBeDefined();
    expect(engine.selectPatch(choice)).toBe(true);
    expect(engine.phase).toBe('playing');

    // Verify StorageManager.resetAllProgress resets cleanly to fresh tutorial state
    const storage = new StorageManager();
    const fresh = storage.resetAllProgress();
    expect(fresh.threatData).toBe(0);
    expect(fresh.unlockedResearch).toEqual(['fw_t1']);
    expect(fresh.tutorialCompleted).toBe(false);
    expect(fresh.maps.nic01.bestWave).toBe(0);
  });

  it('wipes 100% of unbanked sector DATA on Kernel Panic while keeping earlier Checkpoint DATA safe', () => {
    const profile = buildResearchProfile(DEFAULT_RESEARCH_NODES);
    const engine = new GameEngine('nic01', profile);
    engine.startMap('nic01', profile);

    engine.totalBankedThisRun = 80; // Previously secured at Wave 10 Checkpoint
    engine.unbankedData = 42; // Unbanked Sector 2 progress
    engine.integrity = 3;

    let defeatEv: { lostSectorData: number; totalBankedThisRun: number } | null = null;
    engine.on((ev) => {
      if (ev.type === 'defeat') {
        defeatEv = {
          lostSectorData: ev.lostSectorData,
          totalBankedThisRun: ev.totalBankedThisRun,
        };
      }
    });

    const laneLen = engine.compiledLanes[0].totalLength;
    engine.spawnEnemy('ransomware', 0, laneLen - 20);
    simulateSeconds(engine, 2);

    expect(engine.phase).toBe('defeat');
    expect(engine.unbankedData).toBe(0);
    expect(defeatEv).toEqual({ lostSectorData: 42, totalBankedThisRun: 80 });
  });

  it('banks exact CPU-% of unbanked DATA at Apex Boss Checkpoint and allows clean Checkpoint exit', () => {
    const fullProfile = buildAllUnlockedProfile();
    const engine = new GameEngine('nic01', fullProfile);
    engine.startMap('nic01', fullProfile, [], { seed: 54321, isTutorialRun: true });
    engine.clk = 4000;

    // Damage CPU to 50% Integrity before Wave 10 Boss clear
    engine.integrity = Math.floor(engine.maxIntegrity / 2);
    const expectedRatio = engine.integrity / engine.maxIntegrity;

    const t1 = engine.placeTower('n5', 'scanner')!;
    engine.upgradeTower(t1.id);
    engine.upgradeTower(t1.id, 'A');
    const t2 = engine.placeTower('n8', 'scanner')!;
    engine.upgradeTower(t2.id);
    engine.upgradeTower(t2.id, 'B');
    const t3 = engine.placeTower('n6', 'overclock')!;
    engine.upgradeTower(t3.id);
    engine.upgradeTower(t3.id, 'A');
    const t4 = engine.placeTower('n7', 'capacitor')!;
    engine.upgradeTower(t4.id);
    engine.upgradeTower(t4.id, 'A');

    // Wave 5 Mini-Boss must NOT open Checkpoint/Draft
    engine.waveNumber = 4;
    expect(engine.startNextWave()).toBe(true);
    for (let i = 0; i < 60 * 50; i++) {
      engine.step(1 / 60);
      if (engine.stats.wavesCleared >= 5) break;
    }
    expect(engine.phase).toBe('playing');
    expect(engine.pendingDraft).toBeNull();
    expect(engine.unbankedData).toBeGreaterThan(0);

    // Wave 10 Apex Boss banks unbankedData * expectedRatio
    let cpRaw = 0;
    let cpBanked = 0;
    engine.on((ev) => {
      if (ev.type === 'apexCheckpoint') {
        cpRaw = ev.rawSectorData;
        cpBanked = ev.dataBanked;
      }
    });

    engine.waveNumber = 9;
    expect(engine.startNextWave()).toBe(true);
    // Simulate past Wave 10 spawn finish (12s) while Apex Boss is still active — early Wave 11 MUST be blocked!
    simulateSeconds(engine, 12);
    if (engine.phase === 'playing') {
      expect(engine.canStartNextWave()).toBe(false);
      expect(engine.startNextWave()).toBe(false);
    }
    for (let i = 0; i < 60 * 65; i++) {
      engine.step(1 / 60);
      if (engine.phase === 'drafting') break;
    }

    expect(engine.phase).toBe('drafting');
    expect(cpRaw).toBeGreaterThan(0);
    expect(cpBanked).toBe(Math.round(cpRaw * expectedRatio));

    // Cleanly ending run at Checkpoint succeeds; cannot bail during normal wave!
    expect(engine.finishRunAtCheckpoint()).toBe(true);
    expect(engine.phase).toBe('extracted');
  });

  it('supports multi-rank hardware sinks, 100% respec math, milestone map unlocks, and BIOS modifiers', () => {
    const save = createDefaultSaveData();
    expect(isMapUnlocked(save, 'nic01')).toBe(true);
    expect(isMapUnlocked(save, 'mb02')).toBe(false);
    expect(canUnlockResearchNode('fw_t3', save.unlockedResearch, 500)).toBe(false);
    expect(getHardwareUpgradeNextCost('hw_clk', 0)).toBe(15);

    save.unlockedResearch.push('fw_t2', 'qn_t1');
    save.hardwareRanks.hw_clk = 2; // 15 + 25 = 40
    save.hardwareRanks.hw_dmg = 3; // 20 + 35 + 55 = 110
    save.hardwareRanks.hw_salvage = 2; // 18 + 32 = 50
    expect(computeTotalResearchSpent(save.unlockedResearch, save.hardwareRanks)).toBe(40 + 50 + 40 + 110 + 50);

    const profile = buildResearchProfile(save.unlockedResearch, save.hardwareRanks);
    expect(profile.startingClkBonus).toBe(20);
    expect(profile.baseDamageMult).toBeCloseTo(1.12, 3);
    expect(profile.salvageRefundRatio).toBeCloseTo(0.5, 3);

    save.maps.nic01.bestWave = 10;
    expect(isMapUnlocked(save, 'mb02')).toBe(true);
    save.maps.mb02.bestWave = 15;
    expect(isMapUnlocked(save, 'cpu03')).toBe(true);

    const fullProfile = buildAllUnlockedProfile();
    const bios = ['bios_speed', 'bios_hp', 'bios_sockets', 'bios_no_heal'] as const;
    expect(computeBiosDataMultiplier([...bios])).toBeCloseTo(1.9, 3);

    const engine = new GameEngine('nic01', fullProfile);
    engine.startMap('nic01', fullProfile, [...bios]);
    expect(engine.disabledPadIds.length).toBe(4);
    expect(engine.placeTower(engine.disabledPadIds[0], 'firewall')).toBeNull();

    const e = engine.spawnEnemy('adware', 0, 0);
    expect(e.maxHp).toBe(Math.round(ENEMIES_BY_ID.adware.hp * 1.25));
    expect(e.baseSpeed).toBeCloseTo(ENEMIES_BY_ID.adware.speed * 1.2, 2);

    // Snapshot round-trip preserves runSeed, padModifiers, BIOS shorted pads & unbanked DATA
    engine.unbankedData = 33;
    const prevForecast = engine.getCurrentSectorForecast();
    const prevNextWave = engine.getNextWavePreview();
    const snap = engine.exportSnapshot();
    const resumed = new GameEngine('nic01', fullProfile);
    resumed.resumeRun(snap, fullProfile);
    expect(resumed.unbankedData).toBe(33);
    expect(resumed.runSeed).toBe(engine.runSeed);
    expect(resumed.padModifiers).toEqual(engine.padModifiers);
    expect(resumed.disabledPadIds).toEqual(engine.disabledPadIds);
    expect(resumed.getCurrentSectorForecast()).toEqual(prevForecast);
    expect(resumed.getNextWavePreview()).toEqual(prevNextWave);
  });

  it('places 4 distinct Overclocked Socket Pads avoiding shorted pads, applies +20% bonuses, and varies by seed', () => {
    const fullProfile = buildAllUnlockedProfile();
    const engineA = new GameEngine('nic01', fullProfile);
    engineA.startMap('nic01', fullProfile, ['bios_sockets'], { seed: 10101, isTutorialRun: false });

    const modEntries = Object.entries(engineA.padModifiers);
    expect(modEntries.length).toBe(4);
    expect(new Set(modEntries.map(([, v]) => v))).toEqual(new Set(['rate', 'range', 'damage', 'bounty']));

    // Never overlaps with BIOS Dead Sockets
    for (const [padId] of modEntries) {
      expect(engineA.isPadDisabled(padId)).toBe(false);
    }

    // Different seed rolls a different pad layout
    const engineB = new GameEngine('nic01', fullProfile);
    engineB.startMap('nic01', fullProfile, ['bios_sockets'], { seed: 90909, isTutorialRun: false });
    expect(engineB.padModifiers).not.toEqual(engineA.padModifiers);

    // Verify each pad modifier accurately boosts a mounted tower by +20% (unlocking sealed overclock pads first)
    engineA.clk = 2000;
    const padByMod = Object.fromEntries(modEntries.map(([padId, mod]) => [mod, padId]));
    for (const padId of Object.values(padByMod)) {
      if (engineA.isPadLocked(padId)) {
        expect(engineA.unlockPad(padId)).toBe(true);
      }
    }
    const rateTower = engineA.placeTower(padByMod.rate, 'firewall')!;
    const rangeTower = engineA.placeTower(padByMod.range, 'firewall')!;
    const dmgTower = engineA.placeTower(padByMod.damage, 'firewall')!;
    const bountyTower = engineA.placeTower(padByMod.bounty, 'firewall')!;

    expect(rateTower.effectiveFireRateMult).toBeCloseTo(1.2, 3);
    expect(rangeTower.effectiveRangeMult).toBeCloseTo(1.2, 3);
    expect(bountyTower.effectiveBountyMult).toBeCloseTo(1.2, 3);
    expect(engineA.getEffectiveDamageMultiplier('firewall', dmgTower.padId)).toBeCloseTo(
      engineA.getEffectiveDamageMultiplier('firewall') * 1.2,
      3
    );
  });

  it('seals ~40% of pads per run (including 2 Overclocked pads), enforces escalating CLK unlock costs, and persists in snapshots', () => {
    const fullProfile = buildAllUnlockedProfile();
    const engineA = new GameEngine('mb02', fullProfile);
    engineA.startMap('mb02', fullProfile, [], { seed: 314159, isTutorialRun: false });

    // MB-02 has 20 pads -> 40% = 8 sealed sockets, including 2 of the 4 Overclocked pads
    expect(engineA.lockedPadIds.length).toBe(8);
    const sealedOverclockCount = engineA.lockedPadIds.filter((id) => Boolean(engineA.getPadModifier(id))).length;
    expect(sealedOverclockCount).toBe(2);

    // Different seed produces a different sealed socket layout
    const engineB = new GameEngine('mb02', fullProfile);
    engineB.startMap('mb02', fullProfile, [], { seed: 271828, isTutorialRun: false });
    expect(engineB.lockedPadIds).not.toEqual(engineA.lockedPadIds);

    // Cannot place tower on a sealed pad until unlocked
    const firstLocked = engineA.lockedPadIds[0];
    engineA.clk = 1000;
    expect(engineA.placeTower(firstLocked, 'firewall')).toBeNull();

    // Insufficient CLK blocks unlocking without mutating locked pads or escalating cost
    engineA.clk = 30;
    expect(engineA.getNextPadUnlockCost()).toBe(50);
    expect(engineA.unlockPad(firstLocked)).toBe(false);
    expect(engineA.isPadLocked(firstLocked)).toBe(true);
    expect(engineA.unlockedPadCount).toBe(0);

    // Unlocking follows exact escalating CLK curve: 50 -> 90 -> 140 -> 210
    engineA.clk = 1000;
    const expectedCosts = [50, 90, 140, 210];
    const toUnlock = engineA.lockedPadIds.slice(0, 4);
    let expectedClk = 1000;
    for (let i = 0; i < expectedCosts.length; i++) {
      expect(engineA.getNextPadUnlockCost()).toBe(expectedCosts[i]);
      expect(engineA.unlockPad(toUnlock[i])).toBe(true);
      expectedClk -= expectedCosts[i];
      expect(engineA.clk).toBe(expectedClk);
      expect(engineA.isPadLocked(toUnlock[i])).toBe(false);
    }
    expect(engineA.getNextPadUnlockCost()).toBe(300);
    expect(engineA.placeTower(firstLocked, 'firewall')).not.toBeNull();

    // Auto-Save/Resume preserves remaining sealed pads and escalated unlock count
    const snap = engineA.exportSnapshot();
    const resumed = new GameEngine('mb02', fullProfile);
    resumed.resumeRun(snap, fullProfile);
    expect(resumed.lockedPadIds).toEqual(engineA.lockedPadIds);
    expect(resumed.unlockedPadCount).toBe(4);
    expect(resumed.getNextPadUnlockCost()).toBe(300);
  });

  it('handles full Tier 1->2->3A/B upgrades, Trojan splits, abilities, CryptoLocker jam, and multi-lane maps', () => {
    const fullProfile = buildAllUnlockedProfile();
    const engine = new GameEngine('nic01', fullProfile);
    engine.startMap('nic01', fullProfile, [], { seed: 12345, isTutorialRun: true });
    engine.clk = 1000;

    const placed = engine.placeTower('n5', 'firewall')!;
    expect(engine.upgradeTower(placed.id)).toBe(true);
    expect(engine.upgradeTower(placed.id, 'B')).toBe(true);
    const expectedRefund = Math.floor((60 + 75 + 145) * fullProfile.salvageRefundRatio);
    expect(engine.sellTower(placed.id)).toBe(expectedRefund);

    const trojan = engine.spawnEnemy('trojan', 0, 200);
    // Insufficient CLK blocks ability activation without consuming cooldown
    const savedClk = engine.clk;
    engine.clk = 40;
    expect(engine.triggerAbility('purge', { ...trojan.pos })).toBe(false);
    expect(engine.getAbilities().find((a) => a.id === 'purge')!.cooldownRemaining).toBe(0);
    engine.clk = savedClk;

    expect(engine.triggerAbility('purge', { ...trojan.pos })).toBe(true);
    expect(engine.clk).toBe(savedClk - 80 + trojan.bounty);
    engine.step(1 / 60);
    expect(engine.enemies.filter((e) => e.typeId === 'worm' && e.hp > 0).length).toBe(3);

    const clkBeforeSandbox = engine.clk;
    const rootkit = engine.spawnEnemy('rootkit', 0, 400);
    expect(engine.triggerAbility('sandbox', { ...rootkit.pos })).toBe(true);
    expect(engine.clk).toBe(clkBeforeSandbox - 60);
    engine.step(1 / 60);
    expect(rootkit.revealedTimer).toBeGreaterThan(0);

    const clkBeforeOverclock = engine.clk;
    expect(engine.triggerAbility('overclock')).toBe(true);
    expect(engine.clk).toBe(clkBeforeOverclock - 120);

    if (engine.isPadLocked('n2')) {
      engine.clk += engine.getNextPadUnlockCost();
      expect(engine.unlockPad('n2')).toBe(true);
    }
    const t = engine.placeTower('n2', 'firewall')!;
    const boss = engine.spawnEnemy('boss_crypto', 0, 160);
    boss.abilityTimer = 0.05;
    simulateSeconds(engine, 0.2);
    expect(t.jammedTimer).toBeGreaterThan(0);

    for (const mapId of ['mb02', 'cpu03'] as const) {
      const mEngine = new GameEngine(mapId, fullProfile);
      mEngine.startMap(mapId, fullProfile, [], { seed: 4242, isTutorialRun: false });
      const openPads = mEngine.map.pads.filter((p) => !mEngine.isPadLocked(p.id));
      expect(openPads.length).toBeGreaterThanOrEqual(8);
      expect(mEngine.placeTower(openPads[0].id, 'firewall')).not.toBeNull();
      expect(mEngine.placeTower(openPads[Math.floor(openPads.length / 2)].id, 'capacitor')).not.toBeNull();
      expect(mEngine.startNextWave()).toBe(true);
      simulateSeconds(mEngine, 12);
      expect(mEngine.stats.totalDamageDealt).toBeGreaterThan(0);
    }
  });
});
