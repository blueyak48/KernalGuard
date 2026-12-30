import type { GameEngine } from '../engine/GameEngine';
import type { GameEvent, SaveData } from '../types/game';

export interface TutorialCallbacks {
  onSkipTutorial: () => void;
}

type TutorialStepId =
  | 'mount_towers'
  | 'deploy_wave1'
  | 'inspect_economy'
  | 'miniboss_sector'
  | 'armor_prep'
  | 'rootkit_alert'
  | 'rootkit_breached';

interface TutorialMessage {
  id: TutorialStepId;
  stepNum: number;
  totalSteps: number;
  title: string;
  body: string;
  variant: 'info' | 'warn' | 'stealth';
  dismissible: boolean;
}

export class TutorialController {
  private bannerEl = document.getElementById('tutorial-banner')!;
  private stepEl = document.getElementById('tutorial-step-label')!;
  private titleEl = document.getElementById('tutorial-title')!;
  private bodyEl = document.getElementById('tutorial-body')!;
  private dismissBtn = document.getElementById('btn-tutorial-next') as HTMLButtonElement;
  private skipBtn = document.getElementById('btn-tutorial-skip') as HTMLButtonElement;

  private active = false;
  private inspectedAnyTower = false;
  private rootkitBreachedOnW10 = false;
  private dismissedSteps = new Set<TutorialStepId>();
  private lastRenderedKey = '';
  private callbacks: TutorialCallbacks;

  constructor(callbacks: TutorialCallbacks) {
    this.callbacks = callbacks;

    this.dismissBtn.addEventListener('click', () => {
      if (this.lastRenderedKey) {
        this.dismissedSteps.add(this.lastRenderedKey as TutorialStepId);
        this.hideBanner();
      }
    });

    this.skipBtn.addEventListener('click', () => {
      this.active = false;
      this.hideBanner();
      this.callbacks.onSkipTutorial();
    });
  }

  public startForRun(engine: GameEngine, save: SaveData): void {
    this.active = !save.tutorialCompleted && engine.map.id === 'nic01';
    this.inspectedAnyTower = false;
    this.rootkitBreachedOnW10 = false;
    this.dismissedSteps.clear();
    this.lastRenderedKey = '';
    if (!this.active) {
      this.hideBanner();
    }
  }

  public stop(): void {
    this.active = false;
    this.hideBanner();
  }

  public isActive(): boolean {
    return this.active;
  }

  public notifyTowerInspected(): void {
    this.inspectedAnyTower = true;
  }

  public handleEvent(event: GameEvent, engine: GameEngine): void {
    if (!this.active) return;
    if (event.type === 'enemyBreached' && event.enemy.typeId === 'rootkit' && engine.waveNumber === 10) {
      this.rootkitBreachedOnW10 = true;
      this.dismissedSteps.delete('rootkit_breached');
    }
  }

  /** Whether the Wave 10 Checkpoint should lock & require unlocking Heuristic Scanner (scn_t1). */
  public requiresScannerUnlock(save: SaveData, waveNumber: number): boolean {
    if (!this.active) return false;
    if (save.tutorialCompleted) return false;
    if (waveNumber !== 10) return false;
    if (save.unlockedResearch.includes('scn_t1')) return false;
    return save.threatData >= 60;
  }

  /** True when a tutorial player reaches Wave 10 with < 60 DATA due to heavy CPU damage. */
  public isInsufficientForScanner(save: SaveData, waveNumber: number): boolean {
    if (!this.active) return false;
    if (save.tutorialCompleted) return false;
    if (waveNumber !== 10) return false;
    if (save.unlockedResearch.includes('scn_t1')) return false;
    return save.threatData < 60;
  }

  public getHighlightedPadIds(engine: GameEngine): string[] {
    if (!this.active || engine.phase !== 'playing') return [];
    if (engine.waveNumber === 0 && engine.towers.length < 2) {
      return ['n5', 'n8'].filter((id) => !engine.getTowerAtPad(id) && !engine.isPadDisabled(id));
    }
    return [];
  }

  public sync(engine: GameEngine): void {
    if (!this.active || engine.phase !== 'playing') {
      this.hideBanner();
      return;
    }

    const msg = this.resolveCurrentMessage(engine);
    if (!msg || this.dismissedSteps.has(msg.id)) {
      this.hideBanner();
      return;
    }

    if (this.lastRenderedKey !== msg.id) {
      this.lastRenderedKey = msg.id;
      this.stepEl.textContent = `TUTORIAL // STEP ${msg.stepNum} OF ${msg.totalSteps}`;
      this.titleEl.textContent = msg.title;
      this.bodyEl.textContent = msg.body;
      this.bannerEl.className = `tutorial-banner variant-${msg.variant}`;
      this.dismissBtn.classList.toggle('hidden', !msg.dismissible);
    }
    this.bannerEl.classList.remove('hidden');
  }

  private resolveCurrentMessage(engine: GameEngine): TutorialMessage | null {
    const w = engine.waveNumber;

    if (w === 0 && engine.towers.length < 2) {
      return {
        id: 'mount_towers',
        stepNum: 1,
        totalSteps: 7,
        title: 'MOUNT YOUR FIRST FIREWALLS',
        body: 'Tap Firewall [1] below, then tap the pulsing green sockets (U2 & U5) in the center island — central pads cover two data bus lanes at once.',
        variant: 'info',
        dismissible: false,
      };
    }

    if (w === 0 && engine.towers.length >= 2) {
      return {
        id: 'deploy_wave1',
        stepNum: 2,
        totalSteps: 7,
        title: 'DEPLOY WAVE 1',
        body: 'Press DEPLOY WAVE 1 in the bottom-right to start traffic. Tip: tap 1× in the top bar (or press F) anytime to toggle 2× or 3× speed.',
        variant: 'info',
        dismissible: false,
      };
    }

    if (w >= 1 && w <= 3 && !this.inspectedAnyTower) {
      return {
        id: 'inspect_economy',
        stepNum: 3,
        totalSteps: 7,
        title: 'BUILD MORE & INSPECT MODULES',
        body: 'Terminated viruses drop CLK (gold) to mount more Firewalls. Tap any mounted Firewall to view its range and change Target Priority (FIRST / STRONG / LAST / CLOSE).',
        variant: 'info',
        dismissible: true,
      };
    }

    if (w === 5) {
      return {
        id: 'miniboss_sector',
        stepNum: 4,
        totalSteps: 7,
        title: 'MINI-BOSS & UNBANKED SECTOR DATA',
        body: 'Trojan Alpha splits into Worms when destroyed! Watch blue Sector DATA in the top bar: it stays UNBANKED until you beat Wave 10, and wipes to 0 if CPU hits 0%.',
        variant: 'warn',
        dismissible: true,
      };
    }

    if (w === 7 || w === 8) {
      return {
        id: 'armor_prep',
        stepNum: 5,
        totalSteps: 7,
        title: 'ARMORED WAVES — FORTIFY FOR WAVE 10',
        body: 'Ransomware carries 45% armor plating. Fill the central islands (U2–U11) with Firewalls so your CPU Integrity stays high for the Wave 10 Apex Checkpoint.',
        variant: 'info',
        dismissible: true,
      };
    }

    if (w === 10 && this.rootkitBreachedOnW10) {
      return {
        id: 'rootkit_breached',
        stepNum: 7,
        totalSteps: 7,
        title: 'CPU DAMAGED — EXTRACTION % DROPPED!',
        body: 'That cloaked Rootkit reduced your CPU Integrity, cutting your Sector DATA payout! Defeat STUX-CLASS WORM now, then unlock the Heuristic Scanner in the Post-Boss R&D Lab.',
        variant: 'stealth',
        dismissible: true,
      };
    }

    if (w === 10) {
      return {
        id: 'rootkit_alert',
        stepNum: 6,
        totalSteps: 7,
        title: '⚠ CLOAKED ROOTKIT INBOUND!',
        body: 'A stealthed Rootkit is scouting ahead of STUX-CLASS WORM! Standard Firewalls cannot target stealth malware — watch what happens to your CPU % when it slips past!',
        variant: 'stealth',
        dismissible: true,
      };
    }

    return null;
  }

  private hideBanner(): void {
    this.bannerEl.classList.add('hidden');
  }
}
