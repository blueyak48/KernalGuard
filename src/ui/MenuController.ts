import { BIOS_MODIFIERS, computeBiosDataMultiplier } from '../data/bios';
import { MAP_LIST, MAPS_BY_ID } from '../data/maps';
import { formatSeedCode } from '../data/padModifiers';
import { HARDWARE_UPGRADES, RESEARCH_NODES } from '../data/research';
import type { GameEngine } from '../engine/GameEngine';
import { isMapUnlocked } from '../engine/Storage';
import type { BiosModifierId, MapDefinition, MapId, SaveData } from '../types/game';

export interface MenuCallbacks {
  onLaunchMap: (mapId: MapId) => void;
  onResumeRun: () => void;
  onDiscardSavedRun: () => void;
  onToggleBios: (id: BiosModifierId) => void;
  onOpenLab: () => void;
  onOpenCodex: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onInstallApp: () => void;
  onResetProgress: () => void;
  onRetryMap: () => void;
  onReturnToMenu: () => void;
}

export class MenuController {
  private menuOverlay = document.getElementById('menu-overlay')!;
  private mapGrid = document.getElementById('map-grid')!;
  private biosPanel = document.getElementById('bios-panel');
  private biosToggleBtn = document.getElementById('btn-bios-toggle') as HTMLButtonElement | null;
  private biosGrid = document.getElementById('bios-grid')!;
  private biosMultPill = document.getElementById('bios-mult-pill')!;
  private menuInstallBtn = document.getElementById('btn-pwa-install') as HTMLButtonElement | null;
  private menuMuteBtn = document.getElementById('menu-mute-btn') as HTMLButtonElement;
  private menuMusicBtn = document.getElementById('menu-music-btn') as HTMLButtonElement;
  private menuResetBtn = document.getElementById('menu-reset-btn') as HTMLButtonElement;
  private resetArmed = false;
  private resetArmTimer: number | null = null;
  private menuDataBalance = document.getElementById('menu-data-balance')!;
  private menuResearchSummary = document.getElementById('menu-research-summary')!;
  private resumeBanner = document.getElementById('resume-banner')!;
  private resumeSummary = document.getElementById('resume-summary')!;

  private endModal = document.getElementById('end-modal')!;
  private endCard = document.getElementById('end-card')!;
  private endEyebrow = document.getElementById('end-eyebrow')!;
  private endTitle = document.getElementById('end-title')!;
  private endSubtitle = document.getElementById('end-subtitle')!;
  private endDataBanner = document.getElementById('end-data-banner')!;
  private endUnlockBanner = document.getElementById('end-unlock-banner')!;
  private endStats = document.getElementById('end-stats')!;
  private callbacks: MenuCallbacks;

  constructor(callbacks: MenuCallbacks) {
    this.callbacks = callbacks;

    document.getElementById('menu-lab-btn')?.addEventListener('click', () => this.callbacks.onOpenLab());
    document.getElementById('menu-codex-btn')?.addEventListener('click', () => this.callbacks.onOpenCodex());
    this.menuInstallBtn?.addEventListener('click', () => this.callbacks.onInstallApp());
    this.biosToggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleBiosExpanded();
    });
    document.getElementById('bios-head')?.addEventListener('click', () => {
      if (window.innerWidth <= 760 || window.innerHeight <= 540) {
        this.toggleBiosExpanded();
      }
    });
    this.menuMuteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.menuMusicBtn.addEventListener('click', () => this.callbacks.onToggleMusic());
    this.menuResetBtn.addEventListener('click', () => this.handleResetTap());

    document.getElementById('btn-resume-run')?.addEventListener('click', () => this.callbacks.onResumeRun());
    document.getElementById('btn-discard-run')?.addEventListener('click', () => this.callbacks.onDiscardSavedRun());

    document.getElementById('btn-end-retry')?.addEventListener('click', () => {
      this.hideEndModal();
      this.callbacks.onRetryMap();
    });
    document.getElementById('btn-end-menu')?.addEventListener('click', () => {
      this.hideEndModal();
      this.callbacks.onReturnToMenu();
    });
  }

  private handleResetTap(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.menuResetBtn.textContent = '⚠ CONFIRM WIPE? (TAP AGAIN)';
      this.menuResetBtn.classList.add('reset-armed');
      if (this.resetArmTimer !== null) window.clearTimeout(this.resetArmTimer);
      this.resetArmTimer = window.setTimeout(() => this.disarmReset(), 4000);
      return;
    }
    this.disarmReset();
    this.callbacks.onResetProgress();
  }

  private disarmReset(): void {
    this.resetArmed = false;
    if (this.resetArmTimer !== null) {
      window.clearTimeout(this.resetArmTimer);
      this.resetArmTimer = null;
    }
    this.menuResetBtn.textContent = 'RESET PROGRESS';
    this.menuResetBtn.classList.remove('reset-armed');
  }

  public showMenu(save: SaveData): void {
    this.disarmReset();
    this.hideEndModal();
    this.refreshMenu(save);
    this.menuOverlay.classList.remove('hidden');
  }

  public refreshMenu(save: SaveData): void {
    this.updateMuteLabel(save.muted);
    this.updateMusicLabel(save.musicMuted);
    this.menuDataBalance.textContent = save.threatData.toLocaleString();

    const totalHw = HARDWARE_UPGRADES.reduce((acc, h) => acc + h.maxRank, 0);
    const ownedHw = HARDWARE_UPGRADES.reduce((acc, h) => acc + (save.hardwareRanks[h.id] ?? 0), 0);
    this.menuResearchSummary.textContent = `R&D: ${save.unlockedResearch.length}/${RESEARCH_NODES.length} MODULES · ${ownedHw}/${totalHw} HW RANKS`;

    if (save.activeRun) {
      const m = MAPS_BY_ID[save.activeRun.mapId];
      const pct = Math.round((save.activeRun.integrity / Math.max(1, save.activeRun.maxIntegrity)) * 100);
      const unbanked = save.activeRun.unbankedData ?? 0;
      const statusLabel = save.activeRun.pendingDraft
        ? `APEX CHECKPOINT READY`
        : `${unbanked} unbanked DATA`;
      this.resumeSummary.textContent = `${m.code} ${m.name} · Wave ${save.activeRun.waveNumber} · CPU ${pct}% · ${statusLabel}`;
      this.resumeBanner.classList.remove('hidden');
    } else {
      this.resumeBanner.classList.add('hidden');
    }

    this.renderBiosPanel(save);
    this.renderMaps(save);
  }

  public hideMenu(): void {
    this.menuOverlay.classList.add('hidden');
  }

  public updateMuteLabel(muted: boolean): void {
    this.menuMuteBtn.textContent = muted ? 'AUDIO: MUTED' : 'AUDIO: ON';
  }

  public updateMusicLabel(musicMuted: boolean): void {
    this.menuMusicBtn.textContent = musicMuted ? 'MUSIC: OFF' : 'MUSIC: ON';
  }

  public setInstallAvailable(available: boolean): void {
    this.menuInstallBtn?.classList.toggle('hidden', !available);
  }

  private toggleBiosExpanded(): void {
    if (!this.biosPanel) return;
    const expanded = this.biosPanel.classList.toggle('bios-expanded');
    if (this.biosToggleBtn) {
      this.biosToggleBtn.setAttribute('aria-expanded', String(expanded));
      this.biosToggleBtn.textContent = expanded ? 'HIDE ▴' : 'EXPAND ▾';
    }
  }

  private renderBiosPanel(save: SaveData): void {
    const activeSet = new Set(save.selectedBiosModifiers);
    const mult = computeBiosDataMultiplier(save.selectedBiosModifiers);
    const pct = Math.round((mult - 1) * 100);
    this.biosMultPill.textContent = pct > 0 ? `BIOS BONUS: +${pct}% DATA` : 'BIOS BONUS: +0% DATA';
    this.biosMultPill.classList.toggle('active', pct > 0);

    this.biosGrid.innerHTML = BIOS_MODIFIERS.map((mod) => {
      const active = activeSet.has(mod.id);
      return `
        <button class="bios-chip${active ? ' active' : ''}" data-bios="${mod.id}" style="--bios-accent:${mod.accentColor}" title="${mod.description}">
          <div class="bios-chip-top">
            <span class="bios-chip-name">${mod.name}</span>
            <span class="bios-chip-bonus">+${Math.round(mod.dataBonus * 100)}%</span>
          </div>
          <div class="bios-chip-effect">${mod.shortEffect}</div>
        </button>
      `;
    }).join('');

    this.biosGrid.querySelectorAll<HTMLButtonElement>('[data-bios]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.bios as BiosModifierId;
        if (id) this.callbacks.onToggleBios(id);
      });
    });
  }

  private renderMaps(save: SaveData): void {
    const biosMult = computeBiosDataMultiplier(save.selectedBiosModifiers);

    this.mapGrid.innerHTML = MAP_LIST.map((map) => {
      const rec = save.maps[map.id];
      const unlocked = isMapUnlocked(save, map.id);
      const totalMult = map.dataMultiplier * biosMult;

      const actionHtml = unlocked
        ? `<button class="primary-btn" data-launch="${map.id}">${!save.tutorialCompleted && map.id === 'nic01' ? 'START TUTORIAL RUN' : 'BOOT ENDLESS RUN'}</button>`
        : `<div class="map-lock-banner">🔒 ${map.unlockRequirement?.label.toUpperCase() ?? 'LOCKED'}</div>`;

      return `
        <article class="map-card${unlocked ? '' : ' locked-map'}">
          <div class="map-card-top">
            <span class="map-card-code">${map.code} · ${map.lanes.length} ${map.lanes.length === 1 ? 'BUS' : 'BUSES'} · ${map.difficulty}</span>
            <span class="data-mult-badge${biosMult > 1 ? ' bios-boosted' : ''}">⬡ ${totalMult.toFixed(2)}× DATA</span>
          </div>
          <h3 class="map-card-title">${map.name}</h3>
          <p class="map-card-desc">${map.subtitle}</p>
          ${this.renderMiniMapSvg(map)}
          <div class="map-meta-row">
            <div>BEST WAVE: <strong>W${rec.bestWave}</strong></div>
            <div>HIGH SCORE: <strong>${rec.highScore.toLocaleString()}</strong></div>
          </div>
          ${actionHtml}
        </article>
      `;
    }).join('');

    this.mapGrid.querySelectorAll<HTMLButtonElement>('[data-launch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mapId = btn.dataset.launch as MapId;
        this.callbacks.onLaunchMap(mapId);
      });
    });
  }

  private renderMiniMapSvg(map: MapDefinition): string {
    const lanesSvg = map.lanes
      .map((lane) => {
        const pts = lane.points.map((p) => `${p.x},${p.y}`).join(' ');
        return `
          <polyline points="${pts}" fill="none" stroke="${lane.color}" stroke-opacity="0.28" stroke-width="28" stroke-linecap="round" stroke-linejoin="round" />
          <polyline points="${pts}" fill="none" stroke="${lane.color}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
        `;
      })
      .join('');

    const padsSvg = map.pads
      .map(
        (p) =>
          `<circle cx="${p.x}" cy="${p.y}" r="14" fill="#0d1e2b" stroke="#eab308" stroke-width="4" />`
      )
      .join('');

    const chipsSvg = map.chips
      .map(
        (c) =>
          `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="8" fill="#10202d" stroke="#334155" stroke-width="3" />`
      )
      .join('');

    return `
      <svg class="map-preview-svg" viewBox="0 0 1200 720" aria-hidden="true">
        <rect width="1200" height="720" fill="${map.themeTint}" fill-opacity="0.45" />
        ${chipsSvg}
        ${lanesSvg}
        ${padsSvg}
        <rect x="${map.cpuPos.x - 36}" y="${map.cpuPos.y - 36}" width="72" height="72" rx="10" fill="#0e2230" stroke="#22d3ee" stroke-width="8" />
        <circle cx="${map.cpuPos.x}" cy="${map.cpuPos.y}" r="16" fill="#34d399" />
      </svg>
    `;
  }

  public showRunEnd(
    engine: GameEngine,
    kind: 'extracted' | 'defeat',
    summary: { totalBankedThisRun: number; lostSectorData: number },
    newlyUnlockedMaps: MapId[]
  ): void {
    this.endCard.className = `modal-card end-card ${kind}`;
    if (kind === 'extracted') {
      this.endEyebrow.textContent = `${engine.map.code} // CHECKPOINT SESSION COMPLETE`;
      this.endTitle.textContent = 'SESSION COMPLETE';
      this.endSubtitle.textContent = `Cleanly closed run at the Wave ${engine.stats.wavesCleared} Apex Checkpoint on ${engine.map.name}. All banked Threat Data and R&D unlocks are permanently secured.`;
      this.endDataBanner.textContent = `⬡ +${summary.totalBankedThisRun.toLocaleString()} TOTAL DATA BANKED THIS RUN`;
    } else {
      this.endEyebrow.textContent = 'STOP: 0x0000DEAD_MALWARE_BREACH';
      this.endTitle.textContent = 'KERNEL PANIC';
      this.endSubtitle.textContent =
        summary.totalBankedThisRun > 0
          ? `CPU collapsed on Wave ${engine.waveNumber}. Lost ${summary.lostSectorData} unbanked sector DATA — earlier Apex Checkpoint DATA (+${summary.totalBankedThisRun}) remains safe.`
          : `CPU collapsed on Wave ${engine.waveNumber} before reaching the Wave 10 Apex Boss. All ${summary.lostSectorData} unbanked sector DATA was wiped — defeat an Apex Boss to bank & spend DATA!`;
      this.endDataBanner.textContent =
        summary.lostSectorData > 0
          ? `✕ ${summary.lostSectorData} UNBANKED DATA LOST · +${summary.totalBankedThisRun} CHECKPOINT DATA KEPT`
          : `⬡ +${summary.totalBankedThisRun} CHECKPOINT DATA KEPT`;
    }

    if (newlyUnlockedMaps.length > 0) {
      const names = newlyUnlockedMaps.map((id) => `${MAPS_BY_ID[id].code} ${MAPS_BY_ID[id].name}`).join(', ');
      this.endUnlockBanner.textContent = `🔓 NEW MOTHERBOARD UNLOCKED: ${names}`;
      this.endUnlockBanner.classList.remove('hidden');
    } else {
      this.endUnlockBanner.classList.add('hidden');
    }

    this.renderEndStats(engine, summary);
    this.endModal.classList.remove('hidden');
  }

  public hideEndModal(): void {
    this.endModal.classList.add('hidden');
  }

  private renderEndStats(
    engine: GameEngine,
    summary: { totalBankedThisRun: number; lostSectorData: number }
  ): void {
    const biosPct = Math.round((engine.getBiosDataMultiplier() - 1) * 100);
    const rows = [
      ['WAVES CLEARED', `${engine.stats.wavesCleared}`],
      ['FINAL SCORE', engine.score.toLocaleString()],
      ['CHECKPOINT BANKED', `+${summary.totalBankedThisRun} DATA`],
      ['SECTOR DATA LOST', `${summary.lostSectorData} DATA`],
      ['BIOS RISK BONUS', biosPct > 0 ? `+${biosPct}% DATA` : 'NONE'],
      ['APEX / MINI BOSSES', `${engine.stats.bossesTerminated} / ${engine.stats.miniBossesTerminated}`],
      ['PATCHES INSTALLED', `${engine.stats.patchesDrafted}`],
      ['RUN SEED', `#${formatSeedCode(engine.runSeed)}`],
    ];
    this.endStats.innerHTML = rows
      .map(
        ([k, v]) => `
        <div class="stat-box">
          <div class="stat-k">${k}</div>
          <div class="stat-v">${v}</div>
        </div>
      `
      )
      .join('');
  }
}
