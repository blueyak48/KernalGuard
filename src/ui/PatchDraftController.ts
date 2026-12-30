import { MAPS_BY_ID } from '../data/maps';
import { PATCHES_BY_ID } from '../data/patches';
import type { MapId, PendingDraft } from '../types/game';

export interface PatchDraftCallbacks {
  onSelectPatch: (patchId: string) => void;
  onReroll: () => void;
  onBackToCheckpointLab: () => void;
  onFinishAtCheckpoint: () => void;
}

export class PatchDraftController {
  private modalEl = document.getElementById('draft-modal')!;
  private eyebrowEl = document.getElementById('draft-eyebrow')!;
  private titleEl = document.getElementById('draft-title')!;
  private cardsEl = document.getElementById('draft-cards')!;
  private rerollBtn = document.getElementById('btn-draft-reroll') as HTMLButtonElement;
  private rerollsCountEl = document.getElementById('draft-rerolls-count')!;
  private vaultDataEl = document.getElementById('checkpoint-vault-data')!;
  private bankTextEl = document.getElementById('checkpoint-bank-text')!;
  private unlockPillEl = document.getElementById('checkpoint-unlock-pill')!;
  private callbacks: PatchDraftCallbacks;

  constructor(callbacks: PatchDraftCallbacks) {
    this.callbacks = callbacks;
    this.rerollBtn.addEventListener('click', () => this.callbacks.onReroll());
    document.getElementById('btn-checkpoint-lab')?.addEventListener('click', () => {
      this.callbacks.onBackToCheckpointLab();
    });
    document.getElementById('btn-checkpoint-finish')?.addEventListener('click', () => {
      this.callbacks.onFinishAtCheckpoint();
    });
  }

  public isOpen(): boolean {
    return !this.modalEl.classList.contains('hidden');
  }

  public show(
    draft: PendingDraft,
    rerollsLeft: number,
    activePatchIds: string[],
    vaultData: number,
    newlyUnlockedMaps: MapId[] = []
  ): void {
    const sectorNum = Math.max(1, Math.floor(draft.waveNumber / 10));
    this.eyebrowEl.textContent = `STEP 2 OF 2 // SECTOR ${sectorNum} APEX BOSS PATCH (WAVE ${draft.waveNumber})`;
    this.titleEl.textContent = 'INSTALL 1 APEX BOSS PATCH';

    this.vaultDataEl.textContent = vaultData.toLocaleString();
    this.rerollsCountEl.textContent = String(rerollsLeft);
    this.rerollBtn.disabled = rerollsLeft <= 0;

    const raw = draft.checkpointRawData ?? 0;
    const banked = draft.checkpointBankedData ?? 0;
    const pct = Math.round((draft.checkpointCpuRatio ?? 1) * 100);
    const lost = Math.max(0, raw - banked);
    this.bankTextEl.textContent =
      lost > 0
        ? `⬡ +${banked} / ${raw} SECTOR DATA BANKED (${pct}% CPU) · VAULT SAVED: ⬡ ${vaultData}`
        : `⬡ +${banked} SECTOR DATA BANKED (100% CPU) · VAULT SAVED: ⬡ ${vaultData}`;

    if (newlyUnlockedMaps.length > 0) {
      const names = newlyUnlockedMaps.map((id) => `${MAPS_BY_ID[id].code}`).join(', ');
      this.unlockPillEl.textContent = `🔓 UNLOCKED: ${names}`;
      this.unlockPillEl.classList.remove('hidden');
    } else {
      this.unlockPillEl.classList.add('hidden');
    }

    const stackCounts = new Map<string, number>();
    for (const id of activePatchIds) {
      stackCounts.set(id, (stackCounts.get(id) ?? 0) + 1);
    }

    this.cardsEl.innerHTML = draft.choices
      .map((patchId, idx) => {
        const def = PATCHES_BY_ID[patchId];
        if (!def) return '';
        const owned = stackCounts.get(def.id) ?? 0;
        const rarityLabel =
          def.rarity === 'overclocked'
            ? 'OVERCLOCKED'
            : def.rarity === 'corrupted'
              ? 'CORRUPTED'
              : def.rarity === 'rare'
                ? 'RARE'
                : 'STANDARD';

        return `
          <button class="patch-card rarity-${def.rarity}" data-patch="${def.id}">
            <div class="patch-card-head">
              <span class="patch-rarity-pill ${def.rarity}">${rarityLabel}</span>
              <span class="patch-hotkey"><kbd>${idx + 1}</kbd></span>
            </div>
            <div class="patch-code">${def.code}${owned > 0 ? ` · STACK ${owned + 1}/${def.maxStacks}` : ''}</div>
            <h3 class="patch-name">${def.name}</h3>
            <p class="patch-summary">${def.summary}</p>
            ${def.downside ? `<div class="patch-downside">⚠ RISK: ${def.downside}</div>` : ''}
            <div class="patch-cta">INSTALL &amp; ENTER WAVE ${draft.waveNumber + 1}</div>
          </button>
        `;
      })
      .join('');

    this.cardsEl.querySelectorAll<HTMLButtonElement>('[data-patch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.patch;
        if (id) this.callbacks.onSelectPatch(id);
      });
    });

    this.modalEl.classList.remove('hidden');
  }

  public hide(): void {
    this.modalEl.classList.add('hidden');
  }
}
