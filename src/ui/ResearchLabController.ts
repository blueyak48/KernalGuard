import { MAPS_BY_ID } from '../data/maps';
import {
  canUnlockResearchNode,
  computeTotalResearchSpent,
  getHardwareUpgradeNextCost,
  HARDWARE_UPGRADES,
  RESEARCH_BRANCHES,
  RESEARCH_BY_ID,
  RESEARCH_NODES,
} from '../data/research';
import type {
  HardwareUpgradeId,
  MapId,
  ResearchBranchId,
  ResearchNodeId,
  SaveData,
} from '../types/game';

export interface CheckpointLabContext {
  waveNumber: number;
  rawData: number;
  bankedData: number;
  cpuRatio: number;
  newlyUnlockedMaps: MapId[];
  requireScannerUnlock: boolean;
  insufficientForScanner: boolean;
}

export interface ResearchLabCallbacks {
  onUnlockNode: (nodeId: ResearchNodeId) => void;
  onUpgradeHardware: (hwId: HardwareUpgradeId) => void;
  onRespec: () => void;
  onContinueToPatchDraft: () => void;
  onFinishAtCheckpoint: () => void;
  onSkipTutorial: () => void;
  onCloseViewOnly: () => void;
}

export class ResearchLabController {
  private modalEl = document.getElementById('lab-modal')!;
  private titleEl = document.getElementById('lab-title')!;
  private bodyEl = document.getElementById('lab-body')!;
  private dataValueEl = document.getElementById('lab-data-value')!;
  private closeBtn = document.getElementById('lab-close') as HTMLButtonElement;
  private readonlyBanner = document.getElementById('lab-readonly-banner')!;
  private checkpointBanner = document.getElementById('lab-checkpoint-banner')!;
  private checkpointText = document.getElementById('lab-checkpoint-text')!;
  private checkpointUnlock = document.getElementById('lab-checkpoint-unlock')!;
  private tutGateEl = document.getElementById('lab-tutorial-gate')!;
  private checkpointFooter = document.getElementById('lab-checkpoint-footer')!;
  private continueBtn = document.getElementById('btn-lab-continue') as HTMLButtonElement;
  private finishBtn = document.getElementById('btn-lab-finish-run') as HTMLButtonElement;
  private respecBtn = document.getElementById('btn-lab-respec') as HTMLButtonElement;
  private tabBtns: HTMLButtonElement[];

  private activeBranch: 'all' | ResearchBranchId = 'all';
  private callbacks: ResearchLabCallbacks;
  private currentSave: SaveData | null = null;
  private readOnly = true;
  private checkpointCtx: CheckpointLabContext | null = null;

  constructor(callbacks: ResearchLabCallbacks) {
    this.callbacks = callbacks;
    this.tabBtns = Array.from(this.modalEl.querySelectorAll<HTMLButtonElement>('[data-branch]'));

    this.closeBtn.addEventListener('click', () => {
      if (this.readOnly) this.closeViewOnly();
    });
    this.modalEl.addEventListener('click', (e) => {
      // Only allow clicking backdrop to close in View-Only mode; Live Checkpoint requires explicit Continue!
      if (e.target === this.modalEl && this.readOnly) {
        this.closeViewOnly();
      }
    });

    this.respecBtn.addEventListener('click', () => {
      if (!this.readOnly) this.callbacks.onRespec();
    });

    this.continueBtn.addEventListener('click', () => {
      if (!this.checkpointCtx || this.checkpointCtx.requireScannerUnlock) return;
      this.modalEl.classList.add('hidden');
      this.callbacks.onContinueToPatchDraft();
    });

    this.finishBtn.addEventListener('click', () => {
      if (!this.checkpointCtx || this.checkpointCtx.requireScannerUnlock) return;
      this.modalEl.classList.add('hidden');
      this.callbacks.onFinishAtCheckpoint();
    });

    document.getElementById('btn-lab-skip-tut')?.addEventListener('click', () => {
      this.callbacks.onSkipTutorial();
    });

    for (const btn of this.tabBtns) {
      btn.addEventListener('click', () => {
        const b = btn.dataset.branch as 'all' | ResearchBranchId;
        if (b) {
          this.activeBranch = b;
          if (this.currentSave) this.render(this.currentSave);
        }
      });
    }
  }

  public isOpen(): boolean {
    return !this.modalEl.classList.contains('hidden');
  }

  public isInCheckpointMode(): boolean {
    return this.isOpen() && !this.readOnly && this.checkpointCtx !== null;
  }

  public openViewOnly(save: SaveData): void {
    this.readOnly = true;
    this.checkpointCtx = null;
    this.activeBranch = 'all';
    this.currentSave = save;
    this.render(save);
    this.modalEl.classList.remove('hidden');
  }

  public openCheckpoint(save: SaveData, ctx: CheckpointLabContext): void {
    this.readOnly = false;
    this.checkpointCtx = { ...ctx };
    // Auto-focus Perimeter tab if Wave 10 Tutorial is highlighting Heuristic Scanner
    this.activeBranch = ctx.requireScannerUnlock || ctx.insufficientForScanner ? 'perimeter' : 'all';
    this.currentSave = save;
    this.render(save);
    this.modalEl.classList.remove('hidden');
  }

  public update(
    save: SaveData,
    requireScannerUnlock?: boolean,
    insufficientForScanner?: boolean
  ): void {
    this.currentSave = save;
    if (this.checkpointCtx) {
      if (typeof requireScannerUnlock === 'boolean') {
        this.checkpointCtx.requireScannerUnlock = requireScannerUnlock;
      }
      if (typeof insufficientForScanner === 'boolean') {
        this.checkpointCtx.insufficientForScanner = insufficientForScanner;
      }
    }
    if (this.isOpen()) {
      this.render(save);
    }
  }

  public closeViewOnly(): void {
    if (!this.isOpen()) return;
    this.modalEl.classList.add('hidden');
    this.checkpointCtx = null;
    this.callbacks.onCloseViewOnly();
  }

  public forceHide(): void {
    this.modalEl.classList.add('hidden');
    this.checkpointCtx = null;
  }

  private render(save: SaveData): void {
    this.dataValueEl.textContent = save.threatData.toLocaleString();
    this.readonlyBanner.classList.toggle('hidden', !this.readOnly);
    this.closeBtn.classList.toggle('hidden', !this.readOnly);

    const isCheckpoint = !this.readOnly && this.checkpointCtx !== null;
    this.checkpointBanner.classList.toggle('hidden', !isCheckpoint);
    this.checkpointFooter.classList.toggle('hidden', !isCheckpoint);

    if (isCheckpoint && this.checkpointCtx) {
      const ctx = this.checkpointCtx;
      const sectorNum = Math.max(1, Math.floor(ctx.waveNumber / 10));
      this.titleEl.textContent = `CHECKPOINT R&D LAB // SECTOR ${sectorNum} (STEP 1 OF 2)`;

      const pct = Math.round(ctx.cpuRatio * 100);
      const lost = Math.max(0, ctx.rawData - ctx.bankedData);
      this.checkpointText.textContent =
        lost > 0
          ? `⬡ +${ctx.bankedData} / ${ctx.rawData} SECTOR DATA BANKED AT ${pct}% CPU (${lost} LOST TO DAMAGE)`
          : `⬡ +${ctx.bankedData} SECTOR DATA BANKED AT 100% FLAWLESS CPU`;

      if (ctx.newlyUnlockedMaps.length > 0) {
        const names = ctx.newlyUnlockedMaps.map((id) => MAPS_BY_ID[id].code).join(', ');
        this.checkpointUnlock.textContent = `🔓 UNLOCKED: ${names}`;
        this.checkpointUnlock.classList.remove('hidden');
      } else {
        this.checkpointUnlock.classList.add('hidden');
      }

      const showTutBanner = ctx.requireScannerUnlock || ctx.insufficientForScanner;
      this.tutGateEl.classList.toggle('hidden', !showTutBanner);
      this.tutGateEl.classList.toggle('warn-gate', ctx.insufficientForScanner);
      if (ctx.requireScannerUnlock) {
        const titleNode = this.tutGateEl.querySelector('strong');
        const bodyNode = this.tutGateEl.querySelector('p');
        if (titleNode) titleNode.textContent = '🎯 STEP 1 OF 2 — COUNTER STEALTH ROOTKITS';
        if (bodyNode) {
          bodyNode.innerHTML =
            'Research <strong>Heuristic Scanner (SCN-05 · 60 DATA)</strong> below first (other R&amp;D unlocks open immediately afterward) so you can detect cloaked Rootkits starting in Wave 12.';
        }
      } else if (ctx.insufficientForScanner) {
        const titleNode = this.tutGateEl.querySelector('strong');
        const bodyNode = this.tutGateEl.querySelector('p');
        if (titleNode) titleNode.textContent = '⚠ INSUFFICIENT DATA FOR HEURISTIC SCANNER (NEED 60 DATA)';
        if (bodyNode) {
          bodyNode.innerHTML = `Heavy CPU damage cut your Wave 10 extraction to <strong>${ctx.bankedData} DATA</strong> (Vault: <strong>${save.threatData} / 60 DATA</strong>). Save your unused DATA below and push cleaner on your next run to unlock Heuristic Scanner!`;
        }
      }

      this.continueBtn.disabled = ctx.requireScannerUnlock;
      this.finishBtn.disabled = ctx.requireScannerUnlock;

      if (ctx.requireScannerUnlock) {
        this.continueBtn.textContent = '🔒 RESEARCH HEURISTIC SCANNER FIRST';
      } else if (save.threatData > 0) {
        this.continueBtn.textContent = `SAVE ${save.threatData} UNUSED DATA & PICK PATCH →`;
      } else {
        this.continueBtn.textContent = 'CONTINUE TO PATCH DRAFT →';
      }
    } else {
      this.titleEl.textContent = 'R&D SECURITY LAB';
      this.tutGateEl.classList.add('hidden');
    }

    const scannerGateLock = Boolean(isCheckpoint && this.checkpointCtx?.requireScannerUnlock);
    const spent = computeTotalResearchSpent(save.unlockedResearch, save.hardwareRanks);
    this.respecBtn.classList.toggle('hidden', this.readOnly);
    this.respecBtn.disabled = this.readOnly || scannerGateLock || spent <= 0;
    this.respecBtn.textContent = spent > 0 ? `FREE RESPEC (+${spent} DATA)` : 'FREE RESPEC';

    for (const btn of this.tabBtns) {
      btn.classList.toggle('active', btn.dataset.branch === this.activeBranch);
    }

    const branches =
      this.activeBranch === 'all'
        ? RESEARCH_BRANCHES
        : RESEARCH_BRANCHES.filter((b) => b.id === this.activeBranch);

    const unlockedSet = new Set(save.unlockedResearch);
    const highlightNodeId: ResearchNodeId | null =
      isCheckpoint && (this.checkpointCtx?.requireScannerUnlock || this.checkpointCtx?.insufficientForScanner)
        ? 'scn_t1'
        : null;

    this.bodyEl.innerHTML = branches
      .map((branch) => {
        if (branch.id === 'hardware') {
          return this.renderHardwareBranch(branch, save, scannerGateLock);
        }

        const nodes = RESEARCH_NODES.filter((n) => n.branch === branch.id);
        const doneCount = nodes.filter((n) => unlockedSet.has(n.id)).length;

        const cardsHtml = nodes
          .map((node) => {
            const isOwned = unlockedSet.has(node.id);
            const reqsMet = node.requires.every((r) => unlockedSet.has(r));
            const blockedByScannerGate = scannerGateLock && node.id !== 'scn_t1';
            const canBuy =
              !this.readOnly &&
              !blockedByScannerGate &&
              canUnlockResearchNode(node.id, save.unlockedResearch, save.threatData);
            const stateClass = isOwned
              ? 'owned'
              : canBuy
                ? 'available'
                : reqsMet && !blockedByScannerGate
                  ? 'unaffordable'
                  : 'locked';

            const reqLabels = node.requires
              .filter((r) => !unlockedSet.has(r))
              .map((r) => RESEARCH_BY_ID[r]?.title ?? r);

            let footerHtml: string;
            if (isOwned) {
              footerHtml = `<span class="rn-badge owned-badge">✓ RESEARCHED</span>`;
            } else if (blockedByScannerGate) {
              footerHtml = `<span class="rn-req">🔒 UNLOCK HEURISTIC SCANNER FIRST</span>`;
            } else if (!reqsMet) {
              footerHtml = `<span class="rn-req">REQUIRES: ${reqLabels.join(', ')}</span>`;
            } else if (this.readOnly) {
              footerHtml = `<span class="rn-req">COST: ⬡ ${node.cost} DATA · BEAT APEX BOSS</span>`;
            } else {
              footerHtml = `<button class="rn-buy-btn" data-node="${node.id}" ${canBuy ? '' : 'disabled'}>
                     ${canBuy ? `RESEARCH · ⬡ ${node.cost} DATA` : `NEED ⬡ ${node.cost} DATA`}
                   </button>`;
            }

            const isHighlighted = !isOwned && highlightNodeId === node.id;
            return `
              <article class="research-node ${stateClass}${isHighlighted ? ' tutorial-highlight' : ''}" style="--node-accent:${node.accentColor}">
                ${isHighlighted ? '<div class="rn-tut-tag">🎯 TUTORIAL: RESEARCH TO COUNTER STEALTH</div>' : ''}
                <div class="rn-top">
                  <span class="rn-tag">${node.tag}</span>
                  <span class="rn-effect">${node.effectLabel}</span>
                </div>
                <h4 class="rn-title">${node.title}</h4>
                <p class="rn-desc">${node.description}</p>
                <div class="rn-footer">${footerHtml}</div>
              </article>
            `;
          })
          .join('');

        return `
          <section class="lab-branch">
            <div class="lab-branch-head" style="--branch-accent:${branch.accent}">
              <div>
                <h3>${branch.title}</h3>
                <p>${branch.subtitle}</p>
              </div>
              <span class="branch-progress">${doneCount} / ${nodes.length}</span>
            </div>
            <div class="research-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join('');

    if (!this.readOnly) {
      this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-node]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.node as ResearchNodeId;
          if (id) this.callbacks.onUnlockNode(id);
        });
      });

      this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-hw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.hw as HardwareUpgradeId;
          if (id) this.callbacks.onUpgradeHardware(id);
        });
      });
    }
  }

  private renderHardwareBranch(
    branch: { title: string; subtitle: string; accent: string },
    save: SaveData,
    scannerGateLock = false
  ): string {
    const totalRanks = HARDWARE_UPGRADES.reduce((acc, h) => acc + h.maxRank, 0);
    const ownedRanks = HARDWARE_UPGRADES.reduce((acc, h) => acc + (save.hardwareRanks[h.id] ?? 0), 0);

    const cardsHtml = HARDWARE_UPGRADES.map((hw) => {
      const rank = save.hardwareRanks[hw.id] ?? 0;
      const isMax = rank >= hw.maxRank;
      const nextCost = getHardwareUpgradeNextCost(hw.id, rank);
      const canBuy = !this.readOnly && !scannerGateLock && nextCost !== null && save.threatData >= nextCost;
      const stateClass = isMax ? 'owned' : scannerGateLock ? 'locked' : canBuy ? 'available' : 'unaffordable';

      const pipsHtml = Array.from({ length: hw.maxRank }, (_, i) =>
        `<span class="hw-pip${i < rank ? ' filled' : ''}"></span>`
      ).join('');

      const currentTotal = this.formatCurrentTotal(hw.id, rank);

      let footerHtml: string;
      if (isMax) {
        footerHtml = `<span class="rn-badge owned-badge">✓ MAX RANK (${hw.maxRank}/${hw.maxRank})</span>`;
      } else if (scannerGateLock) {
        footerHtml = `<span class="rn-req">🔒 UNLOCK HEURISTIC SCANNER FIRST</span>`;
      } else if (this.readOnly) {
        footerHtml = `<span class="rn-req">RANK ${rank + 1}: ⬡ ${nextCost} DATA · BEAT APEX BOSS</span>`;
      } else {
        footerHtml = `<button class="rn-buy-btn" data-hw="${hw.id}" ${canBuy ? '' : 'disabled'}>
             ${canBuy ? `UPGRADE R${rank + 1} · ⬡ ${nextCost} DATA` : `NEED ⬡ ${nextCost} DATA`}
           </button>`;
      }

      return `
        <article class="research-node ${stateClass}" style="--node-accent:${hw.accentColor}">
          <div class="rn-top">
            <span class="rn-tag">${hw.tag} · ${rank}/${hw.maxRank}</span>
            <span class="rn-effect">${hw.perRankLabel}</span>
          </div>
          <h4 class="rn-title">${hw.title}</h4>
          <div class="hw-pip-row">${pipsHtml}</div>
          <div class="hw-current-val">CURRENT: <strong>${currentTotal}</strong></div>
          <p class="rn-desc">${hw.description}</p>
          <div class="rn-footer">${footerHtml}</div>
        </article>
      `;
    }).join('');

    return `
      <section class="lab-branch">
        <div class="lab-branch-head" style="--branch-accent:${branch.accent}">
          <div>
            <h3>${branch.title}</h3>
            <p>${branch.subtitle}</p>
          </div>
          <span class="branch-progress">${ownedRanks} / ${totalRanks} RANKS</span>
        </div>
        <div class="research-grid">${cardsHtml}</div>
      </section>
    `;
  }

  private formatCurrentTotal(id: HardwareUpgradeId, rank: number): string {
    switch (id) {
      case 'hw_clk':
        return `+${rank * 10} CLK`;
      case 'hw_hp':
        return `+${rank * 2} MAX HP`;
      case 'hw_dmg':
        return `+${rank * 4}% DMG`;
      case 'hw_salvage':
        return `${40 + rank * 5}% REFUND`;
      case 'hw_data':
        return `+${rank * 8}% DATA`;
      case 'hw_reroll':
        return `${1 + rank} REROLLS`;
    }
  }
}
