import { ABILITY_LIST } from '../data/abilities';
import { ANOMALIES_BY_ID } from '../data/anomalies';
import { ENEMIES_BY_ID } from '../data/enemies';
import { PAD_MODIFIERS_BY_ID } from '../data/padModifiers';
import { PATCHES_BY_ID } from '../data/patches';
import { getTowerTierStats, TOWER_LIST, TOWERS_BY_ID } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import type {
  AbilityId,
  TargetPriority,
  TowerInstance,
  TowerTypeId,
  UpgradeBranch,
} from '../types/game';

export interface HudCallbacks {
  onSelectBuildTower: (typeId: TowerTypeId) => void;
  onSelectAbility: (abilityId: AbilityId) => void;
  onStartNextWave: () => void;
  onUpgradeTower: (towerId: string, branch?: UpgradeBranch) => void;
  onSellTower: (towerId: string) => void;
  onSetPriority: (towerId: string, priority: TargetPriority) => void;
  onCloseInspector: () => void;
  onConfirmUnlockPad: () => void;
  onCancelAction: () => void;
  onToggleSpeed: () => void;
  onTogglePause: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onVolumeChange: (volume: number) => void;
  onOpenCodex: () => void;
  onMenu: () => void;
}

function towerMiniSvg(id: TowerTypeId, color: string): string {
  switch (id) {
    case 'firewall':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><circle cx="10" cy="12" r="5" fill="none" stroke="${color}" stroke-width="2"/><rect x="13" y="8" width="9" height="2.6" fill="${color}"/><rect x="13" y="13.4" width="9" height="2.6" fill="${color}"/></svg>`;
    case 'quarantine':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="4 2"/><circle cx="12" cy="12" r="3.5" fill="${color}"/></svg>`;
    case 'capacitor':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><path d="M13 2 L5 13 H12 L10 22 L19 10 H12 Z" fill="${color}"/></svg>`;
    case 'mortar':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><rect x="4" y="6" width="11" height="12" rx="2" fill="none" stroke="${color}" stroke-width="2"/><rect x="13" y="8" width="8" height="8" rx="1" fill="${color}"/></svg>`;
    case 'scanner':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="${color}" stroke-width="1.8"/><line x1="12" y1="2" x2="12" y2="22" stroke="${color}" stroke-width="1.5"/><line x1="2" y1="12" x2="22" y2="12" stroke="${color}" stroke-width="1.5"/><circle cx="12" cy="12" r="2.5" fill="${color}"/></svg>`;
    case 'overclock':
      return `<svg class="tc-icon" viewBox="0 0 24 24"><polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="none" stroke="${color}" stroke-width="2"/><polygon points="12,7 16,10 16,14 12,17 8,14 8,10" fill="${color}"/></svg>`;
  }
}

export class HudController {
  private callbacks: HudCallbacks;

  private mapCodeEl = document.getElementById('hud-map-code')!;
  private mapNameEl = document.getElementById('hud-map-name')!;
  private integrityBarEl = document.getElementById('hud-integrity-bar')!;
  private integrityTextEl = document.getElementById('hud-integrity-text')!;
  private clkEl = document.getElementById('hud-clk')!;
  private dataChipEl = document.getElementById('hud-data-chip')!;
  private dataEl = document.getElementById('hud-data')!;
  private dataUnitEl = document.getElementById('hud-data-unit')!;
  private waveEl = document.getElementById('hud-wave')!;
  private sectorBossChip = document.getElementById('hud-sector-boss')!;
  private sectorBossTextEl = document.getElementById('hud-sector-boss-text')!;
  private biosBadgeEl = document.getElementById('hud-bios-badge')!;
  private patchesBtn = document.getElementById('btn-patches') as HTMLButtonElement;
  private patchesCountEl = document.getElementById('hud-patches-count')!;
  private patchesPopover = document.getElementById('active-patches-popover')!;
  private patchesListEl = document.getElementById('active-patches-list')!;

  private btnSpeed = document.getElementById('btn-speed') as HTMLButtonElement;
  private btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
  private btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement | null;
  private btnMusicMute = document.getElementById('btn-music-mute') as HTMLButtonElement;
  private btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private volumeSlider = document.getElementById('volume-slider') as HTMLInputElement;

  private towerDock = document.getElementById('tower-dock')!;
  private abilityDock = document.getElementById('ability-dock')!;
  private wavePreviewTitle = document.getElementById('wave-preview-title')!;
  private wavePreviewList = document.getElementById('wave-preview-list')!;
  private btnNextWave = document.getElementById('btn-next-wave') as HTMLButtonElement;
  private btnNextWaveLabel = document.getElementById('btn-next-wave-label')!;
  private btnNextWaveBonus = document.getElementById('btn-next-wave-bonus')!;

  private anomalyBanner = document.getElementById('anomaly-banner')!;
  private anomalyCodeEl = document.getElementById('anomaly-code')!;
  private anomalyTextEl = document.getElementById('anomaly-text')!;

  private bossBanner = document.getElementById('boss-banner')!;
  private bossBadgeLabel = document.getElementById('boss-badge-label')!;
  private bossBannerText = document.getElementById('boss-banner-text')!;
  private actionHint = document.getElementById('action-hint')!;
  private actionHintText = document.getElementById('action-hint-text')!;
  private btnConfirmUnlock = document.getElementById('btn-confirm-unlock') as HTMLButtonElement;

  private inspector = document.getElementById('tower-inspector')!;
  private inspTag = document.getElementById('insp-tag')!;
  private inspName = document.getElementById('insp-name')!;
  private inspTier = document.getElementById('insp-tier')!;
  private inspJammed = document.getElementById('insp-jammed')!;
  private inspBuffs = document.getElementById('insp-buffs')!;
  private inspStats = document.getElementById('insp-stats')!;
  private inspPriorityWrap = document.getElementById('insp-priority-wrap')!;
  private inspUpgradeArea = document.getElementById('insp-upgrade-area')!;
  private sellRefundEl = document.getElementById('sell-refund')!;
  private btnSell = document.getElementById('btn-sell') as HTMLButtonElement;

  private towerCardEls = new Map<TowerTypeId, HTMLButtonElement>();
  private abilityBtnEls = new Map<AbilityId, HTMLButtonElement>();
  private currentInspectedTowerId: string | null = null;
  private lastInspectorSignature = '';
  private lastPreviewWave = -1;
  private lastPatchCount = -1;
  private bossBannerTimer: number | null = null;
  private tempHintText: string | null = null;
  private tempHintTimer: number | null = null;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.buildTowerDock();
    this.buildAbilityDock();
    this.bindControls();
  }

  public flashHint(text: string): void {
    this.tempHintText = text;
    if (this.tempHintTimer !== null) window.clearTimeout(this.tempHintTimer);
    this.tempHintTimer = window.setTimeout(() => {
      this.tempHintText = null;
      this.tempHintTimer = null;
    }, 2800);
  }

  private buildTowerDock(): void {
    this.towerDock.innerHTML = '';
    for (const def of TOWER_LIST) {
      const btn = document.createElement('button');
      btn.className = 'tower-card';
      btn.style.setProperty('--card-accent', def.accentColor);
      btn.title = `${def.name} (${def.tier1.cost} CLK) — ${def.tier1.summary}`;
      const shortName = def.name
        .replace(' Turret', '')
        .replace(' Node', '')
        .replace('Arc ', '')
        .replace('Checksum ', '')
        .replace('Heuristic ', '')
        .replace(' Relay', '');
      btn.innerHTML = `
        <div class="tc-top">
          ${towerMiniSvg(def.id, def.accentColor)}
          <kbd>${def.hotkey}</kbd>
        </div>
        <div class="tc-name">${shortName}</div>
        <div class="tc-role">${def.role}</div>
        <div class="tc-cost" data-cost>⚡ ${def.tier1.cost}</div>
      `;
      btn.addEventListener('click', () => this.callbacks.onSelectBuildTower(def.id));
      this.towerDock.appendChild(btn);
      this.towerCardEls.set(def.id, btn);
    }
  }

  private buildAbilityDock(): void {
    this.abilityDock.innerHTML = '';
    for (const ab of ABILITY_LIST) {
      const btn = document.createElement('button');
      btn.className = 'ability-btn';
      btn.style.setProperty('--ab-accent', ab.accentColor);
      btn.title = `${ab.name} (${ab.clkCost} CLK · ${ab.cooldown}s CD) — ${ab.description}`;
      const shortAbName = ab.name
        .replace('System ', '')
        .replace('Turbo ', '')
        .replace('Quarantine ', '');
      btn.innerHTML = `
        <div class="ab-cd-mask" style="transform: scaleY(0)"></div>
        <div class="ab-top">
          <span class="ab-status" data-ab-status>READY</span>
          <kbd>${ab.hotkey}</kbd>
        </div>
        <div class="ab-name">${shortAbName}</div>
        <div class="ab-cost" data-ab-cost>⚡ ${ab.clkCost}</div>
      `;
      btn.addEventListener('click', () => this.callbacks.onSelectAbility(ab.id));
      this.abilityDock.appendChild(btn);
      this.abilityBtnEls.set(ab.id, btn);
    }
  }

  private bindControls(): void {
    this.btnSpeed.addEventListener('click', () => this.callbacks.onToggleSpeed());
    this.btnPause.addEventListener('click', () => this.callbacks.onTogglePause());
    this.btnFullscreen?.addEventListener('click', () => this.callbacks.onToggleFullscreen());
    this.btnMusicMute.addEventListener('click', () => this.callbacks.onToggleMusic());
    this.btnMute.addEventListener('click', () => this.callbacks.onToggleMute());
    this.volumeSlider.addEventListener('input', () => {
      this.callbacks.onVolumeChange(Number(this.volumeSlider.value) / 100);
    });
    document.getElementById('btn-codex')?.addEventListener('click', () => this.callbacks.onOpenCodex());
    document.getElementById('btn-menu')?.addEventListener('click', () => this.callbacks.onMenu());
    this.btnNextWave.addEventListener('click', () => this.callbacks.onStartNextWave());
    document.getElementById('insp-close')?.addEventListener('click', () => this.callbacks.onCloseInspector());
    this.btnConfirmUnlock.addEventListener('click', () => this.callbacks.onConfirmUnlockPad());
    document.getElementById('btn-cancel-action')?.addEventListener('click', () => this.callbacks.onCancelAction());

    this.patchesBtn.addEventListener('click', () => {
      this.patchesPopover.classList.toggle('hidden');
    });
    document.getElementById('patches-popover-close')?.addEventListener('click', () => {
      this.patchesPopover.classList.add('hidden');
    });

    this.btnSell.addEventListener('click', () => {
      if (this.currentInspectedTowerId) this.callbacks.onSellTower(this.currentInspectedTowerId);
    });

    this.inspector.querySelectorAll<HTMLButtonElement>('.prio-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prio = btn.dataset.priority as TargetPriority;
        if (this.currentInspectedTowerId && prio) {
          this.callbacks.onSetPriority(this.currentInspectedTowerId, prio);
        }
      });
    });
  }

  public syncAudioControls(volume: number, muted: boolean, musicMuted = false): void {
    this.volumeSlider.value = String(Math.round(volume * 100));
    this.btnMute.textContent = muted ? '🔇' : '🔊';
    this.btnMusicMute.classList.toggle('is-muted', muted || musicMuted);
    this.btnMusicMute.setAttribute('aria-pressed', String(!musicMuted));
    this.btnMusicMute.title = musicMuted
      ? 'Soundtrack Music: OFF (M)'
      : 'Soundtrack Music: ON (M)';
  }

  public syncFullscreenControl(supported: boolean, active: boolean): void {
    if (!this.btnFullscreen) return;
    this.btnFullscreen.classList.toggle('hidden', !supported);
    this.btnFullscreen.classList.toggle('active', active);
    this.btnFullscreen.title = active ? 'Exit Fullscreen' : 'Enter Immersive Fullscreen';
  }

  public showBossBanner(
    text: string,
    badge = 'CRITICAL INTRUSION',
    variant: 'alert' | 'victory' = 'alert',
    durationMs = 4500
  ): void {
    this.bossBadgeLabel.textContent = badge;
    this.bossBannerText.textContent = text;
    this.bossBanner.classList.toggle('victory', variant === 'victory');
    this.bossBanner.classList.remove('hidden');
    if (this.bossBannerTimer !== null) window.clearTimeout(this.bossBannerTimer);
    this.bossBannerTimer = window.setTimeout(() => {
      this.bossBanner.classList.add('hidden');
      this.bossBannerTimer = null;
    }, durationMs);
  }

  public resetForNewRun(): void {
    this.lastPreviewWave = -1;
    this.lastInspectorSignature = '';
    this.lastPatchCount = -1;
    this.bossBanner.classList.add('hidden');
    this.anomalyBanner.classList.add('hidden');
    this.patchesPopover.classList.add('hidden');
  }

  public sync(
    engine: GameEngine,
    selectedTowerId: string | null,
    buildTowerId: TowerTypeId | null,
    targetingAbilityId: AbilityId | null,
    armedUnlockPadId: string | null = null
  ): void {
    // 1. Top Telemetry Bar
    this.mapCodeEl.textContent = engine.map.code;
    this.mapNameEl.textContent = engine.map.name;

    const intRatio = engine.integrity / Math.max(1, engine.maxIntegrity);
    this.integrityBarEl.style.width = `${Math.round(intRatio * 100)}%`;
    this.integrityBarEl.className = `integrity-fill${intRatio <= 0.25 ? ' danger' : intRatio <= 0.55 ? ' warn' : ''}`;
    this.integrityTextEl.textContent = `${engine.integrity}/${engine.maxIntegrity}`;

    this.clkEl.textContent = String(engine.clk);
    const extractPct = Math.round(engine.getExtractionRatio() * 100);
    const projected = engine.getProjectedCheckpointData();
    this.dataEl.textContent = `${engine.unbankedData}`;
    this.dataUnitEl.textContent = `@${extractPct}%`;
    this.dataChipEl.title = `Unbanked Sector DATA: ${engine.unbankedData} (Projected bank at Apex Boss: +${projected} at ${extractPct}% CPU Integrity — lost on Kernel Panic!)`;
    this.waveEl.textContent = `${engine.waveNumber}`;

    const forecast = engine.getCurrentSectorForecast();
    const shortBoss =
      forecast.bossId === 'boss_stux'
        ? 'STUX'
        : forecast.bossId === 'boss_crypto'
          ? 'CRYPTOLOCKER'
          : 'HYDRA';
    const bossColor =
      forecast.bossId === 'boss_stux'
        ? '#4ade80'
        : forecast.bossId === 'boss_crypto'
          ? '#f43f5e'
          : '#d946ef';
    this.sectorBossChip.style.setProperty('--boss-color', bossColor);
    this.sectorBossTextEl.textContent = `W${forecast.bossWave}: ${shortBoss}`;
    this.sectorBossChip.title = `Sector ${forecast.sectorNumber} Apex Boss (Wave ${forecast.bossWave}): ${forecast.bossName} — ${forecast.factionLabel}`;

    const biosPct = Math.round((engine.getBiosDataMultiplier() - 1) * 100);
    if (biosPct > 0) {
      this.biosBadgeEl.textContent = `BIOS +${biosPct}%`;
      this.biosBadgeEl.classList.remove('hidden');
    } else {
      this.biosBadgeEl.classList.add('hidden');
    }

    // Active Patches button & list
    const patchCount = engine.activePatchIds.length;
    this.patchesBtn.classList.toggle('hidden', patchCount === 0);
    if (patchCount !== this.lastPatchCount) {
      this.lastPatchCount = patchCount;
      this.patchesCountEl.textContent = String(patchCount);
      const counts = new Map<string, number>();
      for (const id of engine.activePatchIds) counts.set(id, (counts.get(id) ?? 0) + 1);
      this.patchesListEl.innerHTML = Array.from(counts.entries())
        .map(([id, n]) => {
          const def = PATCHES_BY_ID[id];
          if (!def) return '';
          return `
            <div class="active-patch-row ${def.rarity}">
              <strong>${def.name}${n > 1 ? ` ×${n}` : ''}</strong>
              <span>${def.summary}</span>
            </div>
          `;
        })
        .join('');
    }

    // Active Wave Anomaly banner
    if (engine.currentAnomalyId) {
      const anom = ANOMALIES_BY_ID[engine.currentAnomalyId];
      this.anomalyBanner.style.setProperty('--anomaly-color', anom.color);
      this.anomalyCodeEl.textContent = anom.name.toUpperCase();
      this.anomalyTextEl.textContent = anom.description;
      this.anomalyBanner.classList.remove('hidden');
    } else {
      this.anomalyBanner.classList.add('hidden');
    }

    this.btnSpeed.textContent = `${engine.speed}×`;
    this.btnSpeed.classList.toggle('active', engine.speed > 1);
    this.btnPause.textContent = engine.paused ? '▶' : '⏸';
    this.btnPause.classList.toggle('active', engine.paused);

    // 2. Tower Build Dock (Research-gated!)
    for (const def of TOWER_LIST) {
      const btn = this.towerCardEls.get(def.id)!;
      const costEl = btn.querySelector<HTMLElement>('[data-cost]')!;
      const unlocked = engine.isTowerUnlocked(def.id);

      btn.classList.toggle('locked-module', !unlocked);
      btn.classList.toggle('selected', unlocked && buildTowerId === def.id);
      btn.classList.toggle('unaffordable', unlocked && engine.clk < def.tier1.cost);
      if (unlocked) {
        costEl.textContent = `⚡ ${def.tier1.cost}`;
        costEl.classList.remove('locked-txt');
      } else {
        costEl.textContent = '🔒 R&D LAB';
        costEl.classList.add('locked-txt');
      }
    }

    // 3. Abilities Bar (Research-gated!)
    const runtimes = engine.getAbilities();
    for (const rt of runtimes) {
      const def = ABILITY_LIST.find((a) => a.id === rt.id)!;
      const btn = this.abilityBtnEls.get(rt.id)!;
      const mask = btn.querySelector<HTMLElement>('.ab-cd-mask')!;
      const status = btn.querySelector<HTMLElement>('[data-ab-status]')!;
      const costEl = btn.querySelector<HTMLElement>('[data-ab-cost]')!;
      const unlocked = engine.isAbilityUnlocked(rt.id);

      btn.classList.toggle('locked-module', !unlocked);
      if (!unlocked) {
        mask.style.transform = 'scaleY(0)';
        btn.disabled = true;
        btn.classList.remove('targeting', 'active-buff', 'unaffordable');
        status.textContent = '🔒 LAB';
        costEl.textContent = `⚡ ${def.clkCost}`;
        costEl.classList.add('locked-txt');
        continue;
      }

      const cost = engine.getAbilityCost(rt.id);
      const canAfford = engine.clk >= cost;
      const effCd = def.cooldown * engine.research.abilityCooldownMult;
      const ratio = effCd > 0 ? rt.cooldownRemaining / effCd : 0;
      mask.style.transform = `scaleY(${Math.min(1, Math.max(0, ratio))})`;
      btn.disabled = rt.cooldownRemaining > 0;
      btn.classList.toggle('targeting', targetingAbilityId === rt.id);
      btn.classList.toggle('active-buff', rt.activeRemaining > 0);
      btn.classList.toggle('unaffordable', rt.cooldownRemaining <= 0 && !canAfford);
      costEl.textContent = `⚡ ${cost}`;
      costEl.classList.remove('locked-txt');

      if (rt.activeRemaining > 0) {
        status.textContent = `${rt.activeRemaining.toFixed(1)}s`;
      } else if (rt.cooldownRemaining > 0) {
        status.textContent = `${Math.ceil(rt.cooldownRemaining)}s`;
      } else if (!canAfford) {
        status.textContent = 'LOW CLK';
      } else {
        status.textContent = 'READY';
      }
    }

    // 4. Wave Launch Button & Preview
    const canLaunch = engine.canStartNextWave();
    const preview = engine.getNextWavePreview();
    this.btnNextWave.disabled = !canLaunch;

    const bonus = engine.getEarlyWaveBonus();
    if (engine.phase === 'drafting') {
      this.btnNextWaveLabel.textContent = 'SECTOR CLEARED';
    } else if (!canLaunch && engine.waveNumber > 0 && engine.waveNumber % 10 === 0) {
      this.btnNextWaveLabel.textContent = 'DEFEAT APEX BOSS';
    } else if (engine.nextWaveCountdown > 0) {
      this.btnNextWaveLabel.textContent = `WAVE ${preview.waveNumber} (${Math.ceil(engine.nextWaveCountdown)}s)`;
    } else {
      this.btnNextWaveLabel.textContent = `DEPLOY WAVE ${preview.waveNumber}`;
    }
    if (bonus > 0 && canLaunch) {
      this.btnNextWaveBonus.textContent = `+${bonus} CLK EARLY`;
      this.btnNextWaveBonus.classList.remove('hidden');
    } else {
      this.btnNextWaveBonus.classList.add('hidden');
    }

    if (this.lastPreviewWave !== preview.waveNumber) {
      this.lastPreviewWave = preview.waveNumber;
      this.wavePreviewTitle.textContent = `W${preview.waveNumber}: ${preview.title.toUpperCase()}`;
      const anomalyChip = preview.anomalyId
        ? `<span class="preview-chip anomaly" title="${ANOMALIES_BY_ID[preview.anomalyId].description}">⚠ ${ANOMALIES_BY_ID[preview.anomalyId].name.toUpperCase()}</span>`
        : '';
      this.wavePreviewList.innerHTML =
        anomalyChip +
        preview.items
          .map((item) => {
            const def = ENEMIES_BY_ID[item.enemyId];
            const cls = item.isBoss ? ' boss' : item.isMiniBoss ? ' miniboss' : '';
            const label = item.isMiniBoss ? `★${def.code}` : def.code;
            return `
              <span class="preview-chip${cls}" title="${def.name}">
                <span class="preview-dot" style="background:${def.color}"></span>
                ${label} ×${item.count}
              </span>
            `;
          })
          .join('');
    }

    // 5. Action Hint Pill
    if (armedUnlockPadId && engine.isPadLocked(armedUnlockPadId)) {
      const pad = engine.getPadById(armedUnlockPadId);
      const cost = engine.getNextPadUnlockCost();
      const padModId = engine.getPadModifier(armedUnlockPadId);
      const modSuffix = padModId ? ` (${PAD_MODIFIERS_BY_ID[padModId].label})` : '';
      this.actionHintText.textContent = `🔒 Power up Socket ${pad?.label ?? ''}${modSuffix}? Tap again or press UNLOCK`;
      this.btnConfirmUnlock.textContent = `⚡ UNLOCK (${cost})`;
      this.btnConfirmUnlock.disabled = engine.clk < cost;
      this.btnConfirmUnlock.classList.remove('hidden');
      this.actionHint.classList.remove('hidden');
    } else if (buildTowerId) {
      const def = TOWERS_BY_ID[buildTowerId];
      this.actionHintText.textContent = `Tap a gold pad to mount ${def.tag} ${def.name} (${def.tier1.cost} CLK)`;
      this.btnConfirmUnlock.classList.add('hidden');
      this.actionHint.classList.remove('hidden');
    } else if (targetingAbilityId) {
      const ab = ABILITY_LIST.find((a) => a.id === targetingAbilityId)!;
      this.actionHintText.textContent = `Tap board to deploy ${ab.name.toUpperCase()} (⚡ ${ab.clkCost} CLK)`;
      this.btnConfirmUnlock.classList.add('hidden');
      this.actionHint.classList.remove('hidden');
    } else if (this.tempHintText) {
      this.actionHintText.textContent = this.tempHintText;
      this.btnConfirmUnlock.classList.add('hidden');
      this.actionHint.classList.remove('hidden');
    } else {
      this.btnConfirmUnlock.classList.add('hidden');
      this.actionHint.classList.add('hidden');
    }

    // 6. Contextual Tower Inspector
    const tower = selectedTowerId ? engine.getTowerById(selectedTowerId) ?? null : null;
    this.syncInspector(engine, tower);
  }

  private syncInspector(engine: GameEngine, tower: TowerInstance | null): void {
    if (!tower) {
      this.currentInspectedTowerId = null;
      this.lastInspectorSignature = '';
      this.inspector.classList.add('hidden');
      return;
    }

    this.currentInspectedTowerId = tower.id;
    this.inspector.classList.remove('hidden');

    const def = TOWERS_BY_ID[tower.typeId];
    const stats = getTowerTierStats(tower.typeId, tower.tier, tower.branch);
    const maxUnlockedTier = engine.getMaxUnlockedTier(tower.typeId);
    const dmgMult = engine.getEffectiveDamageMultiplier(tower.typeId, tower.padId);
    const padModId = engine.getPadModifier(tower.padId);

    const sig = [
      tower.id,
      tower.tier,
      tower.branch ?? '',
      tower.priority,
      tower.kills,
      Math.round(tower.totalDamage),
      Math.round(tower.effectiveFireRateMult * 100),
      Math.round(tower.effectiveRangeMult * 100),
      Math.round(dmgMult * 100),
      padModId ?? '',
      tower.jammedTimer > 0 ? 1 : 0,
      maxUnlockedTier,
      engine.clk,
    ].join('|');

    if (sig === this.lastInspectorSignature) return;
    this.lastInspectorSignature = sig;

    this.inspTag.textContent = `${def.tag} // ${def.role.toUpperCase()}`;
    this.inspName.textContent = stats.name;
    this.inspTier.textContent =
      tower.tier === 3 ? `TIER 3 · BRANCH ${tower.branch}` : `TIER ${tower.tier} / ${maxUnlockedTier} UNLOCKED`;

    this.inspJammed.classList.toggle('hidden', tower.jammedTimer <= 0);

    const buffPills: string[] = [];
    if (padModId) {
      const padMod = PAD_MODIFIERS_BY_ID[padModId];
      buffPills.push(
        `<span class="buff-pill socket-buff-pill" style="--socket-color:${padMod.color}">◆ SOCKET: ${padMod.label.toUpperCase()}</span>`
      );
    }
    if (!stats.isSupport) {
      if (dmgMult > 1.01) buffPills.push(`<span class="buff-pill">⚡ DMG +${Math.round((dmgMult - 1) * 100)}%</span>`);
      if (tower.effectiveFireRateMult > 1.01) {
        buffPills.push(`<span class="buff-pill">⚡ RATE +${Math.round((tower.effectiveFireRateMult - 1) * 100)}%</span>`);
      }
      if (tower.effectiveRangeMult > 1.01) {
        buffPills.push(`<span class="buff-pill">⚡ RANGE +${Math.round((tower.effectiveRangeMult - 1) * 100)}%</span>`);
      }
      if (tower.effectiveBountyMult > 1.01) {
        buffPills.push(`<span class="buff-pill">⚡ BOUNTY +${Math.round((tower.effectiveBountyMult - 1) * 100)}%</span>`);
      }
    }
    if (buffPills.length > 0) {
      this.inspBuffs.innerHTML = buffPills.join('');
      this.inspBuffs.classList.remove('hidden');
    } else {
      this.inspBuffs.classList.add('hidden');
    }

    const effDmg = Math.round(stats.damage * dmgMult);
    const effRate = stats.fireRate * tower.effectiveFireRateMult;
    const effRange = Math.round(stats.range * tower.effectiveRangeMult);
    const statCards: Array<[string, string, boolean]> = stats.isSupport
      ? [
          ['AURA RADIUS', `${effRange}px`, tower.effectiveRangeMult > 1.01],
          ['RATE AURA', `+${Math.round((stats.auraFireRateBonus ?? 0) * 100)}%`, true],
          ['RANGE AURA', `+${Math.round((stats.auraRangeBonus ?? 0) * 100)}%`, true],
          ['WAVE INCOME', stats.waveIncome ? `+${stats.waveIncome} CLK` : '—', Boolean(stats.waveIncome)],
        ]
      : [
          ['DAMAGE', `${effDmg}`, dmgMult > 1.01],
          ['FIRE RATE', `${effRate.toFixed(2)}/s`, tower.effectiveFireRateMult > 1.01],
          ['RANGE', `${effRange}px`, tower.effectiveRangeMult > 1.01],
          ['KILLS / DMG', `${tower.kills} · ${Math.round(tower.totalDamage)}`, false],
        ];

    this.inspStats.innerHTML = statCards
      .map(
        ([k, v, boosted]) => `
        <div class="stat-box">
          <div class="stat-k">${k}</div>
          <div class="stat-v${boosted ? ' boosted' : ''}">${v}</div>
        </div>
      `
      )
      .join('');

    this.inspPriorityWrap.classList.toggle('hidden', Boolean(stats.isSupport || stats.isPulse));
    this.inspector.querySelectorAll<HTMLButtonElement>('.prio-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.priority === tower.priority);
    });

    // Upgrade section (Research-Tier Gated!)
    if (tower.tier === 1) {
      if (maxUnlockedTier < 2) {
        this.inspUpgradeArea.innerHTML = `
          <div class="locked-research-note">
            🔒 TIER 2 LOCKED<br/>Research <strong>${def.tier2.name}</strong> in the R&amp;D Lab to unlock upgrades.
          </div>
        `;
      } else {
        const next = def.tier2;
        const affordable = engine.clk >= next.cost;
        this.inspUpgradeArea.innerHTML = `
          <div class="section-label">UPGRADE MODULE <kbd>U</kbd></div>
          <button class="upgrade-card" data-upg="2" ${affordable ? '' : 'disabled'}>
            <div class="upgrade-top">
              <span class="upgrade-name">⬆ ${next.name}</span>
              <span class="upgrade-cost">⚡ ${next.cost}</span>
            </div>
            <div class="upgrade-desc">${next.summary}</div>
          </button>
        `;
        this.inspUpgradeArea.querySelector('[data-upg="2"]')?.addEventListener('click', () => {
          this.callbacks.onUpgradeTower(tower.id);
        });
      }
    } else if (tower.tier === 2) {
      if (maxUnlockedTier < 3) {
        this.inspUpgradeArea.innerHTML = `
          <div class="locked-research-note">
            🔒 TIER 3A / 3B LOCKED<br/>Research <strong>${def.name} Specializations</strong> in the R&amp;D Lab.
          </div>
        `;
      } else {
        const a = def.tier3A;
        const b = def.tier3B;
        this.inspUpgradeArea.innerHTML = `
          <div class="section-label">SELECT TIER-3 SPECIALIZATION</div>
          <div class="branch-stack">
            <button class="upgrade-card" data-branch="A" ${engine.clk >= a.cost ? '' : 'disabled'}>
              <div class="upgrade-top">
                <span class="upgrade-name">3A · ${a.name}</span>
                <span class="upgrade-cost">⚡ ${a.cost}</span>
              </div>
              <div class="upgrade-desc">${a.summary}</div>
            </button>
            <button class="upgrade-card branch-b" data-branch="B" ${engine.clk >= b.cost ? '' : 'disabled'}>
              <div class="upgrade-top">
                <span class="upgrade-name">3B · ${b.name}</span>
                <span class="upgrade-cost">⚡ ${b.cost}</span>
              </div>
              <div class="upgrade-desc">${b.summary}</div>
            </button>
          </div>
        `;
        this.inspUpgradeArea.querySelectorAll<HTMLButtonElement>('[data-branch]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.callbacks.onUpgradeTower(tower.id, btn.dataset.branch as UpgradeBranch);
          });
        });
      }
    } else {
      this.inspUpgradeArea.innerHTML = `<div class="max-tier-badge">✓ MAX SPECIALIZATION ONLINE</div>`;
    }

    this.sellRefundEl.textContent = `+${engine.getSellRefund(tower)} CLK`;
  }
}
