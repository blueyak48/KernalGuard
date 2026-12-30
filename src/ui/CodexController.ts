import { ABILITY_LIST } from '../data/abilities';
import { ANOMALY_LIST } from '../data/anomalies';
import { ENEMY_LIST } from '../data/enemies';
import { TOWER_LIST } from '../data/towers';

type CodexTab = 'towers' | 'enemies' | 'abilities' | 'anomalies';

export class CodexController {
  private modalEl: HTMLElement;
  private bodyEl: HTMLElement;
  private tabButtons: HTMLButtonElement[];
  private activeTab: CodexTab = 'towers';
  private onCloseCallback: (() => void) | null = null;

  constructor(onClose?: () => void) {
    this.modalEl = document.getElementById('codex-modal')!;
    this.bodyEl = document.getElementById('codex-body')!;
    this.tabButtons = Array.from(this.modalEl.querySelectorAll<HTMLButtonElement>('.codex-tab'));
    this.onCloseCallback = onClose ?? null;

    document.getElementById('codex-close')?.addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });

    for (const btn of this.tabButtons) {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as CodexTab;
        if (tab) {
          this.activeTab = tab;
          this.render();
        }
      });
    }
  }

  public isOpen(): boolean {
    return !this.modalEl.classList.contains('hidden');
  }

  public open(tab?: CodexTab): void {
    if (tab) this.activeTab = tab;
    this.render();
    this.modalEl.classList.remove('hidden');
  }

  public close(): void {
    if (!this.isOpen()) return;
    this.modalEl.classList.add('hidden');
    this.onCloseCallback?.();
  }

  private render(): void {
    for (const btn of this.tabButtons) {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    }

    if (this.activeTab === 'towers') {
      this.bodyEl.innerHTML = TOWER_LIST.map(
        (t) => `
        <article class="codex-item">
          <div class="codex-item-head">
            <div class="codex-item-title">
              <span class="codex-swatch" style="background:${t.accentColor}"></span>
              ${t.name}
            </div>
            <span class="codex-code">${t.tag} · [${t.hotkey}]</span>
          </div>
          <p class="codex-desc">${t.description}</p>
          <div class="codex-meta">
            <span class="codex-pill">COST: ${t.tier1.cost} CLK</span>
            <span class="codex-pill">RNG: ${t.tier1.range}</span>
            ${t.tier1.damage > 0 ? `<span class="codex-pill">DMG: ${t.tier1.damage}</span>` : ''}
            ${t.tier1.fireRate > 0 ? `<span class="codex-pill">RATE: ${t.tier1.fireRate}/s</span>` : ''}
            ${t.tier1.revealsStealth ? `<span class="codex-pill">DETECTS STEALTH</span>` : ''}
          </div>
          <div class="codex-forks">
            <div><strong>3A ${t.tier3A.name}</strong> (${t.tier3A.cost} CLK): ${t.tier3A.summary}</div>
            <div><strong>3B ${t.tier3B.name}</strong> (${t.tier3B.cost} CLK): ${t.tier3B.summary}</div>
          </div>
        </article>
      `
      ).join('');
    } else if (this.activeTab === 'enemies') {
      this.bodyEl.innerHTML = ENEMY_LIST.map((e) => {
        const badges: string[] = [];
        if (e.isBoss) badges.push('APEX BOSS');
        if (e.stealthed) badges.push('STEALTH');
        if (e.splitsInto) badges.push(`SPLITS ×${e.splitsInto.count}`);
        if (e.shield > 0) badges.push(`SHIELD ${e.shield}`);
        if (e.armor > 0) badges.push(`ARMOR ${Math.round(e.armor * 100)}%`);
        if (e.stealsClk) badges.push(`-${e.stealsClk} CLK`);

        return `
        <article class="codex-item">
          <div class="codex-item-head">
            <div class="codex-item-title">
              <span class="codex-swatch" style="background:${e.color}"></span>
              ${e.name}
            </div>
            <span class="codex-code">${e.code}</span>
          </div>
          <p class="codex-desc">${e.description}</p>
          <div class="codex-meta">
            <span class="codex-pill">HP: ${e.hp}</span>
            <span class="codex-pill">SPD: ${e.speed}</span>
            <span class="codex-pill">BOUNTY: +${e.bounty} CLK</span>
            <span class="codex-pill">BREACH: -${e.breachDamage} HP</span>
            ${badges.map((b) => `<span class="codex-pill">${b}</span>`).join('')}
          </div>
          <div class="codex-tip">COUNTER: ${e.counterTip}</div>
        </article>
      `;
      }).join('');
    } else if (this.activeTab === 'abilities') {
      this.bodyEl.innerHTML = ABILITY_LIST.map(
        (a) => `
        <article class="codex-item">
          <div class="codex-item-head">
            <div class="codex-item-title">
              <span class="codex-swatch" style="background:${a.accentColor}"></span>
              ${a.name}
            </div>
            <span class="codex-code">${a.code} · [${a.hotkey}]</span>
          </div>
          <p class="codex-desc">${a.description}</p>
          <div class="codex-meta">
            <span class="codex-pill">COST: ${a.clkCost} CLK</span>
            <span class="codex-pill">COOLDOWN: ${a.cooldown}s</span>
            <span class="codex-pill">${a.targeted ? `TARGET RADIUS: ${a.radius}px` : 'GLOBAL BOARD BUFF'}</span>
            ${a.duration > 0 ? `<span class="codex-pill">DURATION: ${a.duration}s</span>` : ''}
          </div>
        </article>
      `
      ).join('');
    } else {
      this.bodyEl.innerHTML = ANOMALY_LIST.map(
        (a) => `
        <article class="codex-item">
          <div class="codex-item-head">
            <div class="codex-item-title">
              <span class="codex-swatch" style="background:${a.color}"></span>
              ${a.name}
            </div>
            <span class="codex-code">${a.code}</span>
          </div>
          <p class="codex-desc">${a.description}</p>
          <div class="codex-meta">
            <span class="codex-pill">DATA MULT: ${a.dataMult.toFixed(2)}×</span>
            <span class="codex-pill">CLK MULT: ${a.clkBountyMult.toFixed(2)}×</span>
            ${a.bonusDataPerKill > 0 ? `<span class="codex-pill">+${a.bonusDataPerKill} DATA / KILL</span>` : ''}
          </div>
        </article>
      `
      ).join('');
    }
  }
}
