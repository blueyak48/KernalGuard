import './style.css';
import { ABILITIES_BY_ID } from './data/abilities';
import { PAD_MODIFIERS_BY_ID } from './data/padModifiers';
import { buildResearchProfile } from './data/research';
import { TOWER_LIST, TOWERS_BY_ID } from './data/towers';
import { AudioEngine } from './audio/AudioEngine';
import { resolveMusicCue } from './audio/MusicCueResolver';
import { GameEngine } from './engine/GameEngine';
import { dist } from './engine/PathUtils';
import { isMapUnlocked, StorageManager } from './engine/Storage';
import { PwaManager } from './pwa/PwaManager';
import { GameRenderer } from './render/GameRenderer';
import { CodexController } from './ui/CodexController';
import { HudController } from './ui/HudController';
import { MenuController } from './ui/MenuController';
import { PatchDraftController } from './ui/PatchDraftController';
import { ResearchLabController } from './ui/ResearchLabController';
import { TutorialController } from './ui/TutorialController';
import type {
  AbilityId,
  BiosModifierId,
  HardwareUpgradeId,
  MapId,
  PadDefinition,
  ResearchNodeId,
  TowerTypeId,
  Vec2,
} from './types/game';

const MOUSE_PAD_HIT_RADIUS = 29;
const TOUCH_PAD_HIT_RADIUS = 38;
const APEX_CHECKPOINT_OPEN_DELAY_SEC = 1.8;

class KernelGuardApp {
  private storage = new StorageManager();
  private engine: GameEngine;
  private audio = new AudioEngine();
  private renderer: GameRenderer;
  private hud: HudController;
  private menu: MenuController;
  private codex: CodexController;
  private lab: ResearchLabController;
  private draftModal: PatchDraftController;
  private tutorial: TutorialController;
  private pwa: PwaManager;

  private gameScreen = document.getElementById('game-screen')!;
  private canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private btnResetZoom = document.getElementById('btn-reset-zoom') as HTMLButtonElement | null;
  private pwaUpdateToast = document.getElementById('pwa-update-toast');
  private rotateOverlay = document.getElementById('rotate-overlay');
  private portraitOverride = false;

  private activeTouches = new Map<number, Vec2>();
  private isPinching = false;
  private lastPinchDist = 0;
  private lastPinchMid: Vec2 | null = null;
  private touchDragPointerId: number | null = null;
  private touchDownPos: Vec2 | null = null;
  private touchLastPos: Vec2 | null = null;
  private touchDragged = false;

  private selectedTowerId: string | null = null;
  private buildTowerId: TowerTypeId | null = null;
  private targetingAbilityId: AbilityId | null = null;
  private armedUnlockPadId: string | null = null;
  private hoveredPad: PadDefinition | null = null;
  private pointerBoardPos: Vec2 | null = null;
  private wasPausedBeforeCodex = false;
  private lastFrameTime = 0;
  private pendingCheckpointDelay = 0;
  private checkpointNewlyUnlockedMaps: MapId[] = [];
  private checkpointUnlockedNewTower = false;
  private isPostBossCelebration = false;

  constructor() {
    const saved = this.storage.load();
    this.audio.configure(saved.volume, saved.muted, saved.musicMuted);
    this.audio.bindAutoplayUnlock();
    this.audio.setOnTrackEnded((trackId) => {
      if (trackId === 'boss_defeated') {
        this.isPostBossCelebration = false;
        this.syncMusic();
      }
    });
    this.engine = new GameEngine('nic01', buildResearchProfile(saved.unlockedResearch, saved.hardwareRanks));

    this.renderer = new GameRenderer(this.canvas);

    this.codex = new CodexController(() => {
      if (this.engine.phase === 'playing' && !this.wasPausedBeforeCodex) {
        this.engine.setPaused(false);
      }
      this.syncMusic();
    });

    this.tutorial = new TutorialController({
      onSkipTutorial: () => {
        this.storage.markTutorialCompleted();
        const save = this.storage.load();
        if (this.lab.isInCheckpointMode()) {
          this.lab.update(save, false, false);
        }
      },
    });

    this.lab = new ResearchLabController({
      onUnlockNode: (nodeId) => this.unlockResearch(nodeId),
      onUpgradeHardware: (hwId) => this.upgradeHardware(hwId),
      onRespec: () => this.respecResearch(),
      onContinueToPatchDraft: () => this.proceedFromLabToPatchDraft(),
      onFinishAtCheckpoint: () => {
        this.audio.unlock();
        this.engine.finishRunAtCheckpoint();
      },
      onSkipTutorial: () => {
        this.storage.markTutorialCompleted();
        this.tutorial.stop();
        this.lab.update(this.storage.load(), false, false);
      },
      onCloseViewOnly: () => {
        if (this.engine.phase === 'menu') {
          this.menu.refreshMenu(this.storage.load());
        }
      },
    });

    this.draftModal = new PatchDraftController({
      onSelectPatch: (patchId) => {
        this.audio.unlock();
        if (this.engine.selectPatch(patchId)) {
          this.draftModal.hide();
          this.checkpointNewlyUnlockedMaps = [];
          this.checkpointUnlockedNewTower = false;
          this.storage.saveActiveRun(this.engine.exportSnapshot());
        }
      },
      onReroll: () => {
        this.audio.unlock();
        this.engine.rerollDraft();
      },
      onBackToCheckpointLab: () => {
        this.audio.unlock();
        this.draftModal.hide();
        this.openStage1CheckpointLab(this.storage.load());
      },
      onFinishAtCheckpoint: () => {
        this.audio.unlock();
        this.engine.finishRunAtCheckpoint();
      },
    });

    this.menu = new MenuController({
      onLaunchMap: (mapId) => this.launchMap(mapId),
      onResumeRun: () => this.resumeSavedRun(),
      onDiscardSavedRun: () => this.abandonSavedRunFromMenu(),
      onToggleBios: (id) => this.toggleBios(id),
      onOpenLab: () => this.openLabViewOnly(),
      onOpenCodex: () => this.openCodex(),
      onToggleMute: () => this.toggleMute(),
      onToggleMusic: () => this.toggleMusicMute(),
      onInstallApp: () => {
        void this.pwa.promptInstall();
      },
      onResetProgress: () => this.resetAllProgress(),
      onRetryMap: () => this.launchMap(this.engine.map.id),
      onReturnToMenu: () => this.showMainMenu(false),
    });

    this.hud = new HudController({
      onSelectBuildTower: (typeId) => this.selectBuildTower(typeId),
      onSelectAbility: (abilityId) => this.selectAbility(abilityId),
      onStartNextWave: () => {
        this.audio.unlock();
        this.engine.startNextWave();
      },
      onUpgradeTower: (towerId, branch) => {
        this.audio.unlock();
        this.engine.upgradeTower(towerId, branch);
      },
      onSellTower: (towerId) => {
        this.audio.unlock();
        if (this.engine.sellTower(towerId) > 0) {
          this.selectedTowerId = null;
        }
      },
      onSetPriority: (towerId, prio) => this.engine.setTowerPriority(towerId, prio),
      onCloseInspector: () => {
        this.selectedTowerId = null;
      },
      onConfirmUnlockPad: () => this.confirmArmedPadUnlock(),
      onCancelAction: () => this.cancelActiveTool(),
      onToggleSpeed: () => this.engine.cycleSpeed(),
      onTogglePause: () => this.engine.togglePause(),
      onToggleFullscreen: () => {
        void this.pwa.toggleFullscreen().then((entered) => {
          if (entered) void this.pwa.tryLockLandscape();
          this.renderer.resize();
        });
      },
      onToggleMute: () => this.toggleMute(),
      onToggleMusic: () => this.toggleMusicMute(),
      onVolumeChange: (v) => this.setVolume(v),
      onOpenCodex: () => this.openCodex(),
      onMenu: () => this.showMainMenu(true),
    });

    this.pwa = new PwaManager({
      onInstallAvailabilityChange: (available) => {
        this.menu.setInstallAvailable(available);
      },
      onUpdateReady: () => {
        this.pwaUpdateToast?.classList.remove('hidden');
      },
      onFullscreenChange: (active) => {
        this.hud.syncFullscreenControl(this.pwa.isFullscreenSupported(), active);
        this.renderer.resize();
      },
    });
    this.pwa.init();
    this.hud.syncFullscreenControl(this.pwa.isFullscreenSupported(), this.pwa.isFullscreen());

    document.getElementById('btn-pwa-reload')?.addEventListener('click', () => {
      this.pwa.applyUpdate();
    });
    document.getElementById('btn-pwa-dismiss')?.addEventListener('click', () => {
      this.pwaUpdateToast?.classList.add('hidden');
    });
    this.btnResetZoom?.addEventListener('click', () => {
      this.renderer.resetCamera();
      this.syncZoomUi();
    });
    document.getElementById('btn-rotate-dismiss')?.addEventListener('click', () => {
      this.portraitOverride = true;
      this.rotateOverlay?.classList.add('dismissed');
      this.renderer.resize();
    });

    this.hud.syncAudioControls(saved.volume, saved.muted, saved.musicMuted);
    this.bindEngineEvents();
    this.bindCanvasInput();
    this.bindKeyboard();
    this.observeResize();

    this.showMainMenu(false);
    this.lastFrameTime = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  private bindEngineEvents(): void {
    this.engine.on((event) => {
      this.renderer.effects.handleEvent(event);
      this.audio.handleEvent(event);
      this.tutorial.handleEvent(event, this.engine);

      if (event.type === 'waveStarted' && (event.isBossWave || event.isMiniBossWave)) {
        this.hud.showBossBanner(
          event.title,
          event.isBossWave ? 'APEX BOSS INTRUSION' : 'MINI-BOSS DETECTED'
        );
        this.syncMusic();
      } else if (event.type === 'waveStarted') {
        this.syncMusic();
      } else if (event.type === 'waveCompleted') {
        this.storage.saveActiveRun(this.engine.exportSnapshot());
        this.syncMusic();
      } else if (event.type === 'apexCheckpoint') {
        const { newlyUnlockedMaps } = this.storage.bankApexCheckpoint(this.engine.map.id, {
          wave: event.waveNumber,
          score: this.engine.score,
          dataBanked: event.dataBanked,
        });
        this.checkpointNewlyUnlockedMaps = newlyUnlockedMaps;
        this.checkpointUnlockedNewTower = false;
        this.isPostBossCelebration = true;
        this.syncMusic();
        this.storage.saveActiveRun(this.engine.exportSnapshot());
        // Let the boss death shockwave, particles, projectiles & +DATA popups finish before opening R&D Lab
        this.draftModal.hide();
        this.cancelActiveTool();
        this.selectedTowerId = null;
        this.pendingCheckpointDelay = APEX_CHECKPOINT_OPEN_DELAY_SEC;
        const pct = Math.round(event.extractionRatio * 100);
        this.hud.showBossBanner(
          `WAVE ${event.waveNumber} CLEARED · +${event.dataBanked} DATA BANKED (${pct}% CPU)`,
          'APEX BOSS TERMINATED',
          'victory',
          Math.round(APEX_CHECKPOINT_OPEN_DELAY_SEC * 1000)
        );
      } else if (event.type === 'draftAvailable') {
        const save = this.storage.load();
        this.storage.saveActiveRun(this.engine.exportSnapshot());
        if (this.draftModal.isOpen()) {
          // Reroll pressed while already in Stage 2 Patch Draft
          this.draftModal.show(
            event.draft,
            this.engine.rerollsLeft,
            this.engine.activePatchIds,
            save.threatData,
            this.checkpointNewlyUnlockedMaps
          );
        } else {
          // Resumed a suspended Checkpoint — always start at Stage 1 R&D Lab so spending is never missed
          this.openStage1CheckpointLab(save);
        }
        this.syncMusic();
      } else if (event.type === 'patchApplied') {
        this.isPostBossCelebration = false;
        this.syncMusic();
      } else if (event.type === 'extracted') {
        this.pendingCheckpointDelay = 0;
        this.isPostBossCelebration = false;
        this.syncMusic();
        this.draftModal.hide();
        this.lab.forceHide();
        const { newlyUnlockedMaps } = this.storage.recordRunEnd(this.engine.map.id, {
          wave: event.wave,
          score: event.score,
        });
        this.menu.showRunEnd(
          this.engine,
          'extracted',
          { totalBankedThisRun: event.totalBankedThisRun, lostSectorData: 0 },
          newlyUnlockedMaps
        );
      } else if (event.type === 'defeat') {
        this.pendingCheckpointDelay = 0;
        this.isPostBossCelebration = false;
        this.syncMusic();
        this.draftModal.hide();
        this.lab.forceHide();
        const { newlyUnlockedMaps } = this.storage.recordRunEnd(this.engine.map.id, {
          wave: event.wave,
          score: event.score,
        });
        this.menu.showRunEnd(
          this.engine,
          'defeat',
          {
            totalBankedThisRun: event.totalBankedThisRun,
            lostSectorData: event.lostSectorData,
          },
          newlyUnlockedMaps
        );
      } else if (event.type === 'stateChanged') {
        this.syncMusic();
      }
    });
  }

  private launchMap(mapId: MapId): void {
    const save = this.storage.load();
    if (!isMapUnlocked(save, mapId)) return;

    this.audio.unlock();
    this.pendingCheckpointDelay = 0;
    this.selectedTowerId = null;
    this.buildTowerId = null;
    this.targetingAbilityId = null;
    this.armedUnlockPadId = null;
    this.hoveredPad = null;
    this.renderer.effects.clear();
    this.hud.resetForNewRun();
    this.draftModal.hide();
    this.storage.clearActiveRun();

    this.menu.hideMenu();
    this.gameScreen.classList.remove('hidden');
    this.engine.startMap(
      mapId,
      buildResearchProfile(save.unlockedResearch, save.hardwareRanks),
      save.selectedBiosModifiers,
      { isTutorialRun: !save.tutorialCompleted && mapId === 'nic01' }
    );
    this.tutorial.startForRun(this.engine, save);
    this.isPostBossCelebration = false;
    this.portraitOverride = false;
    this.rotateOverlay?.classList.remove('dismissed');
    if (this.pwa.isTouchMobile()) {
      void this.pwa.enterFullscreen().finally(() => {
        void this.pwa.tryLockLandscape();
        this.renderer.resize();
      });
    } else {
      void this.pwa.tryLockLandscape();
    }
    this.syncMusic();
    this.renderer.resetCamera();
    this.renderer.resize();
    this.syncZoomUi();
  }

  private resumeSavedRun(): void {
    const save = this.storage.load();
    if (!save.activeRun) return;

    this.audio.unlock();
    this.pendingCheckpointDelay = 0;
    this.selectedTowerId = null;
    this.buildTowerId = null;
    this.targetingAbilityId = null;
    this.armedUnlockPadId = null;
    this.hoveredPad = null;
    this.renderer.effects.clear();
    this.hud.resetForNewRun();
    this.draftModal.hide();

    this.menu.hideMenu();
    this.gameScreen.classList.remove('hidden');
    this.engine.resumeRun(save.activeRun, buildResearchProfile(save.unlockedResearch, save.hardwareRanks));
    this.tutorial.startForRun(this.engine, save);
    this.isPostBossCelebration = false;
    this.portraitOverride = false;
    this.rotateOverlay?.classList.remove('dismissed');
    if (this.pwa.isTouchMobile()) {
      void this.pwa.enterFullscreen().finally(() => {
        void this.pwa.tryLockLandscape();
        this.renderer.resize();
      });
    } else {
      void this.pwa.tryLockLandscape();
    }
    this.syncMusic();
    this.renderer.resetCamera();
    this.renderer.resize();
    this.syncZoomUi();
  }

  private resetAllProgress(): void {
    this.audio.unlock();
    const fresh = this.storage.resetAllProgress();
    this.tutorial.stop();
    this.menu.refreshMenu(fresh);
  }

  private abandonSavedRunFromMenu(): void {
    this.storage.clearActiveRun();
    this.menu.refreshMenu(this.storage.load());
  }

  private showMainMenu(saveCurrentIfActive: boolean): void {
    if (
      saveCurrentIfActive &&
      (this.engine.phase === 'playing' || this.engine.phase === 'drafting') &&
      (this.engine.waveNumber > 0 || this.engine.towers.length > 0)
    ) {
      this.storage.saveActiveRun(this.engine.exportSnapshot());
    }
    this.pendingCheckpointDelay = 0;
    this.cancelActiveTool();
    this.selectedTowerId = null;
    this.draftModal.hide();
    this.lab.forceHide();
    this.engine.returnToMenu();
    this.isPostBossCelebration = false;
    this.syncMusic();
    this.gameScreen.classList.add('hidden');
    this.menu.showMenu(this.storage.load());
  }

  private openLabViewOnly(): void {
    this.audio.unlock();
    this.lab.openViewOnly(this.storage.load());
  }

  private openStage1CheckpointLab(save: ReturnType<StorageManager['load']>): void {
    const draft = this.engine.pendingDraft;
    if (!draft) return;
    const requireScanner = this.tutorial.requiresScannerUnlock(save, draft.waveNumber);
    const insufficientForScanner = this.tutorial.isInsufficientForScanner(save, draft.waveNumber);
    this.lab.openCheckpoint(save, {
      waveNumber: draft.waveNumber,
      rawData: draft.checkpointRawData ?? 0,
      bankedData: draft.checkpointBankedData ?? 0,
      cpuRatio: draft.checkpointCpuRatio ?? this.engine.getExtractionRatio(),
      newlyUnlockedMaps: this.checkpointNewlyUnlockedMaps,
      requireScannerUnlock: requireScanner,
      insufficientForScanner,
    });
  }

  private proceedFromLabToPatchDraft(): void {
    this.audio.unlock();
    if (!this.engine.pendingDraft) return;
    if (this.checkpointUnlockedNewTower) {
      this.engine.refreshDraftChoicesForUnlockedTowers();
      this.checkpointUnlockedNewTower = false;
    }
    const save = this.storage.load();
    this.storage.saveActiveRun(this.engine.exportSnapshot());
    this.draftModal.show(
      this.engine.pendingDraft,
      this.engine.rerollsLeft,
      this.engine.activePatchIds,
      save.threatData,
      this.checkpointNewlyUnlockedMaps
    );
  }

  private syncLiveResearchAfterLabChange(save: ReturnType<StorageManager['load']>): void {
    if (this.engine.phase === 'drafting') {
      const requireScanner = this.tutorial.requiresScannerUnlock(save, this.engine.waveNumber);
      const insufficientForScanner = this.tutorial.isInsufficientForScanner(save, this.engine.waveNumber);
      this.engine.applyLiveResearch(buildResearchProfile(save.unlockedResearch, save.hardwareRanks));
      this.lab.update(save, requireScanner, insufficientForScanner);
      this.storage.saveActiveRun(this.engine.exportSnapshot());
    } else {
      this.lab.update(save);
      this.menu.refreshMenu(save);
    }
  }

  private unlockResearch(nodeId: ResearchNodeId): void {
    if (this.engine.phase !== 'drafting') return;
    const before = this.storage.load();
    if (this.tutorial.requiresScannerUnlock(before, this.engine.waveNumber) && nodeId !== 'scn_t1') {
      return;
    }
    this.audio.unlock();
    const { save, unlocked } = this.storage.unlockResearchNode(nodeId);
    if (unlocked) {
      let currentSave = save;
      if (nodeId.endsWith('_t1')) {
        this.checkpointUnlockedNewTower = true;
      }
      if (nodeId === 'scn_t1' && !save.tutorialCompleted) {
        currentSave = this.storage.markTutorialCompleted();
        this.tutorial.stop();
        this.hud.flashHint('✓ TUTORIAL COMPLETE — Mount Heuristic Scanner (SCN-05) before Wave 12 Rootkits!');
      }
      this.syncLiveResearchAfterLabChange(currentSave);
    }
  }

  private upgradeHardware(hwId: HardwareUpgradeId): void {
    if (this.engine.phase !== 'drafting') return;
    const before = this.storage.load();
    if (this.tutorial.requiresScannerUnlock(before, this.engine.waveNumber)) return;
    this.audio.unlock();
    const { save, upgraded } = this.storage.upgradeHardwareRank(hwId);
    if (upgraded) this.syncLiveResearchAfterLabChange(save);
  }

  private toggleBios(id: BiosModifierId): void {
    this.audio.unlock();
    const save = this.storage.toggleBiosModifier(id);
    this.menu.refreshMenu(save);
  }

  private respecResearch(): void {
    if (this.engine.phase !== 'drafting') return;
    const before = this.storage.load();
    if (this.tutorial.requiresScannerUnlock(before, this.engine.waveNumber)) return;
    this.audio.unlock();
    const save = this.storage.respecResearch();
    this.syncLiveResearchAfterLabChange(save);
  }

  private openCodex(): void {
    if (this.engine.phase === 'playing') {
      this.wasPausedBeforeCodex = this.engine.paused;
      this.engine.setPaused(true);
    }
    this.codex.open();
    this.syncMusic();
  }

  private syncMusic(): void {
    const cue = resolveMusicCue({
      phase: this.engine.phase,
      mapId: this.engine.map.id,
      waveNumber: this.engine.waveNumber,
      waveInProgress: this.engine.isWaveInProgress(),
      hasActiveBoss: this.engine.enemies.some((e) => e.isBoss && e.hp > 0),
      currentAnomalyId: this.engine.currentAnomalyId,
      isPostBossCelebration: this.isPostBossCelebration,
    });
    this.audio.setMusicCue(cue);
    const shouldDuck = this.engine.phase === 'playing' && (this.engine.paused || this.codex.isOpen());
    this.audio.setMusicDucked(shouldDuck);
  }

  private toggleMute(): void {
    this.audio.unlock();
    const nextMuted = !this.audio.isMuted();
    const musicMuted = this.audio.isMusicMuted();
    this.audio.configure(this.audio.getVolume(), nextMuted, musicMuted);
    this.storage.saveAudioSettings(this.audio.getVolume(), nextMuted, musicMuted);
    this.hud.syncAudioControls(this.audio.getVolume(), nextMuted, musicMuted);
    this.menu.updateMuteLabel(nextMuted);
  }

  private toggleMusicMute(): void {
    this.audio.unlock();
    const nextMusicMuted = !this.audio.isMusicMuted();
    const vol = this.audio.getVolume();
    const muted = this.audio.isMuted();
    this.audio.configure(vol, muted, nextMusicMuted);
    this.storage.saveAudioSettings(vol, muted, nextMusicMuted);
    this.hud.syncAudioControls(vol, muted, nextMusicMuted);
    this.menu.updateMusicLabel(nextMusicMuted);
    this.syncMusic();
  }

  private setVolume(vol: number): void {
    this.audio.unlock();
    const muted = vol <= 0.001;
    const musicMuted = this.audio.isMusicMuted();
    this.audio.configure(vol, muted, musicMuted);
    this.storage.saveAudioSettings(vol, muted, musicMuted);
    this.hud.syncAudioControls(vol, muted, musicMuted);
    this.menu.updateMuteLabel(muted);
  }

  private selectBuildTower(typeId: TowerTypeId): void {
    this.audio.unlock();
    if (!this.engine.isTowerUnlocked(typeId)) {
      const def = TOWERS_BY_ID[typeId];
      this.hud.flashHint(`🔒 ${def.name} locked — research it in the R&D Lab between runs`);
      return;
    }
    this.targetingAbilityId = null;
    this.selectedTowerId = null;
    this.armedUnlockPadId = null;
    this.buildTowerId = this.buildTowerId === typeId ? null : typeId;
  }

  private selectAbility(abilityId: AbilityId): void {
    this.audio.unlock();
    if (!this.engine.isAbilityUnlocked(abilityId)) {
      const def = ABILITIES_BY_ID[abilityId];
      this.hud.flashHint(`🔒 ${def.name} locked — research it in the R&D Lab`);
      return;
    }
    const def = ABILITIES_BY_ID[abilityId];
    const rt = this.engine.getAbilities().find((a) => a.id === abilityId);
    if (!rt || rt.cooldownRemaining > 0) return;

    const cost = this.engine.getAbilityCost(abilityId);
    if (this.engine.clk < cost) {
      this.hud.flashHint(`Insufficient CLK — ${def.name} requires ${cost} CLK`);
      return;
    }

    if (!def.targeted) {
      this.buildTowerId = null;
      this.targetingAbilityId = null;
      this.engine.triggerAbility(abilityId);
      return;
    }

    this.buildTowerId = null;
    this.selectedTowerId = null;
    this.armedUnlockPadId = null;
    this.targetingAbilityId = this.targetingAbilityId === abilityId ? null : abilityId;
  }

  private confirmArmedPadUnlock(): void {
    if (!this.armedUnlockPadId) return;
    this.audio.unlock();
    const padId = this.armedUnlockPadId;
    if (this.engine.unlockPad(padId)) {
      this.armedUnlockPadId = null;
    } else {
      const cost = this.engine.getNextPadUnlockCost();
      this.hud.flashHint(`Insufficient CLK — powering up a sealed socket costs ⚡ ${cost} CLK`);
      this.armedUnlockPadId = null;
    }
  }

  private cancelActiveTool(): void {
    this.buildTowerId = null;
    this.targetingAbilityId = null;
    this.armedUnlockPadId = null;
  }

  private findPadNear(pos: Vec2, hitRadius: number): PadDefinition | null {
    let best: PadDefinition | null = null;
    let bestDist = hitRadius;
    for (const pad of this.engine.map.pads) {
      const d = dist(pos, pad);
      if (d <= bestDist) {
        bestDist = d;
        best = pad;
      }
    }
    return best;
  }

  private syncZoomUi(): void {
    if (!this.btnResetZoom) return;
    const z = this.renderer.getZoom();
    const zoomed = z > 1.04;
    this.btnResetZoom.classList.toggle('hidden', !zoomed);
    if (zoomed) {
      this.btnResetZoom.textContent = `🔍 ${z.toFixed(1)}× · RESET`;
    }
  }

  private getPinchMetrics(): { dist: number; mid: Vec2 } | null {
    const pts = Array.from(this.activeTouches.values());
    if (pts.length < 2) return null;
    const a = pts[0];
    const b = pts[1];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  private handleBoardTap(
    clientX: number,
    clientY: number,
    hitRadius: number,
    shiftHeld: boolean
  ): void {
    const boardPos = this.renderer.clientToBoard(clientX, clientY);
    this.pointerBoardPos = boardPos;

    if (this.targetingAbilityId) {
      const abId = this.targetingAbilityId;
      const ok = this.engine.triggerAbility(abId, boardPos);
      if (!ok) {
        const def = ABILITIES_BY_ID[abId];
        this.hud.flashHint(`Insufficient CLK — ${def.name} requires ${def.clkCost} CLK`);
      }
      this.targetingAbilityId = null;
      return;
    }

    const pad = this.findPadNear(boardPos, hitRadius);
    if (!pad) {
      this.selectedTowerId = null;
      this.armedUnlockPadId = null;
      return;
    }

    if (this.engine.isPadDisabled(pad.id)) {
      this.armedUnlockPadId = null;
      this.hud.flashHint(`⚠ Socket ${pad.label} shorted out by BIOS Dead Sockets modifier`);
      return;
    }

    if (this.engine.isPadLocked(pad.id)) {
      this.selectedTowerId = null;
      const cost = this.engine.getNextPadUnlockCost();
      if (this.engine.clk < cost) {
        this.armedUnlockPadId = null;
        const padModId = this.engine.getPadModifier(pad.id);
        const bonusTxt = padModId ? ` (${PAD_MODIFIERS_BY_ID[padModId].label})` : '';
        this.hud.flashHint(`🔒 Socket ${pad.label}${bonusTxt} sealed — needs ⚡ ${cost} CLK to power up`);
        return;
      }
      if (this.armedUnlockPadId === pad.id) {
        this.engine.unlockPad(pad.id);
        this.armedUnlockPadId = null;
      } else {
        this.armedUnlockPadId = pad.id;
      }
      return;
    }

    this.armedUnlockPadId = null;

    const existing = this.engine.getTowerAtPad(pad.id);
    if (existing) {
      this.buildTowerId = null;
      this.selectedTowerId = this.selectedTowerId === existing.id ? null : existing.id;
      if (this.selectedTowerId) this.tutorial.notifyTowerInspected();
      return;
    }

    if (this.buildTowerId) {
      const placed = this.engine.placeTower(pad.id, this.buildTowerId);
      if (placed && !shiftHeld) {
        this.buildTowerId = null;
        this.selectedTowerId = placed.id;
      } else if (!placed) {
        this.hud.flashHint('Insufficient Clock Cycles (CLK) to mount this module');
      }
    } else {
      const padModId = this.engine.getPadModifier(pad.id);
      if (padModId) {
        const mod = PAD_MODIFIERS_BY_ID[padModId];
        this.hud.flashHint(`Socket ${pad.label} (${mod.label}) — tap a module below to mount`);
      } else {
        this.hud.flashHint(`Socket ${pad.label} ready — tap Firewall [1] below to mount`);
      }
    }
  }

  private bindCanvasInput(): void {
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (!this.activeTouches.has(e.pointerId)) return;
        this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.activeTouches.size >= 2) {
          const metrics = this.getPinchMetrics();
          if (metrics) {
            if (this.lastPinchDist > 12 && this.lastPinchMid) {
              this.renderer.panBy(
                metrics.mid.x - this.lastPinchMid.x,
                metrics.mid.y - this.lastPinchMid.y
              );
              const nextZoom = this.renderer.getZoom() * (metrics.dist / this.lastPinchDist);
              this.renderer.zoomAtClientPoint(nextZoom, metrics.mid.x, metrics.mid.y);
              this.syncZoomUi();
            }
            this.lastPinchDist = metrics.dist;
            this.lastPinchMid = metrics.mid;
          }
          return;
        }

        if (
          this.touchDragPointerId === e.pointerId &&
          this.touchDownPos &&
          this.touchLastPos &&
          this.renderer.getZoom() > 1.02
        ) {
          const moved = Math.hypot(
            e.clientX - this.touchDownPos.x,
            e.clientY - this.touchDownPos.y
          );
          if (moved > 10) {
            this.touchDragged = true;
            this.renderer.panBy(
              e.clientX - this.touchLastPos.x,
              e.clientY - this.touchLastPos.y
            );
          }
          this.touchLastPos = { x: e.clientX, y: e.clientY };
        }
        return;
      }

      if (this.engine.phase !== 'playing') return;
      const boardPos = this.renderer.clientToBoard(e.clientX, e.clientY);
      this.pointerBoardPos = boardPos;
      this.hoveredPad = this.findPadNear(boardPos, MOUSE_PAD_HIT_RADIUS);
      this.canvas.style.cursor = this.targetingAbilityId
        ? 'crosshair'
        : this.hoveredPad
          ? 'pointer'
          : 'default';
    });

    this.canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      this.pointerBoardPos = null;
      this.hoveredPad = null;
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.cancelActiveTool();
      this.selectedTowerId = null;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        this.audio.unlock();
        this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.activeTouches.size >= 2) {
          this.isPinching = true;
          this.touchDragged = true;
          const metrics = this.getPinchMetrics();
          this.lastPinchDist = metrics?.dist ?? 0;
          this.lastPinchMid = metrics?.mid ?? null;
          return;
        }
        this.touchDragPointerId = e.pointerId;
        this.touchDownPos = { x: e.clientX, y: e.clientY };
        this.touchLastPos = { x: e.clientX, y: e.clientY };
        this.touchDragged = false;
        this.isPinching = false;
        return;
      }

      if (e.button !== 0 || this.engine.phase !== 'playing') return;
      this.audio.unlock();
      this.handleBoardTap(e.clientX, e.clientY, MOUSE_PAD_HIT_RADIUS, e.shiftKey);
    });

    const handleTouchEnd = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerType !== 'touch') return;
      const wasSingleTap =
        !cancelled &&
        !this.isPinching &&
        !this.touchDragged &&
        this.touchDragPointerId === e.pointerId;

      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) {
        this.lastPinchDist = 0;
        this.lastPinchMid = null;
      }
      if (this.activeTouches.size === 0) {
        this.isPinching = false;
        this.touchDragPointerId = null;
        this.touchDownPos = null;
        this.touchLastPos = null;
        this.touchDragged = false;
      }

      if (!wasSingleTap || this.engine.phase !== 'playing') return;
      this.handleBoardTap(e.clientX, e.clientY, TOUCH_PAD_HIT_RADIUS, false);
    };

    this.canvas.addEventListener('pointerup', (e) => handleTouchEnd(e, false));
    this.canvas.addEventListener('pointercancel', (e) => handleTouchEnd(e, true));
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        if (this.lab.isOpen()) {
          // Only Esc-close in View-Only Menu mode; Live Checkpoint Lab requires clicking Continue
          if (!this.lab.isInCheckpointMode()) {
            this.lab.closeViewOnly();
          }
          return;
        }
        if (this.codex.isOpen()) {
          this.codex.close();
          return;
        }
        if (this.buildTowerId || this.targetingAbilityId || this.armedUnlockPadId) {
          this.cancelActiveTool();
        } else {
          this.selectedTowerId = null;
        }
        return;
      }

      if (e.key.toLowerCase() === 'm') {
        this.toggleMusicMute();
        return;
      }

      // Keyboard shortcuts ONLY when Stage 2 Patch Draft modal is actually visible!
      if (this.engine.phase === 'drafting' && this.engine.pendingDraft && this.draftModal.isOpen()) {
        if (e.key === '1' || e.key === '2' || e.key === '3') {
          const choice = this.engine.pendingDraft.choices[Number(e.key) - 1];
          if (choice && this.engine.selectPatch(choice)) {
            this.draftModal.hide();
            this.checkpointNewlyUnlockedMaps = [];
            this.checkpointUnlockedNewTower = false;
            this.storage.saveActiveRun(this.engine.exportSnapshot());
          }
          return;
        }
        if (e.key.toLowerCase() === 'r') {
          this.engine.rerollDraft();
          return;
        }
        return;
      }

      if (this.engine.phase !== 'playing' || this.codex.isOpen() || this.lab.isOpen()) return;

      const towerDef = TOWER_LIST.find((t) => t.hotkey === e.key);
      if (towerDef) {
        this.selectBuildTower(towerDef.id);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'q') this.selectAbility('purge');
      else if (lower === 'w') this.selectAbility('overclock');
      else if (lower === 'e') this.selectAbility('sandbox');
      else if (e.code === 'Space') {
        e.preventDefault();
        this.engine.togglePause();
      } else if (lower === 'f') {
        this.engine.cycleSpeed();
      } else if (lower === 'u' && this.selectedTowerId) {
        const t = this.engine.getTowerById(this.selectedTowerId);
        if (t && t.tier === 1) {
          this.audio.unlock();
          this.engine.upgradeTower(t.id);
        }
      } else if (lower === 's' && this.selectedTowerId) {
        this.audio.unlock();
        if (this.engine.sellTower(this.selectedTowerId) > 0) {
          this.selectedTowerId = null;
        }
      } else if (e.key === 'Tab' && this.selectedTowerId) {
        e.preventDefault();
        this.engine.cycleTowerPriority(this.selectedTowerId);
      }
    });
  }

  private observeResize(): void {
    const stageWrap = document.getElementById('stage-wrap');
    if (stageWrap && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.renderer.resize());
      ro.observe(stageWrap);
    }
    const handleOrientationOrViewport = () => {
      if (window.innerWidth > window.innerHeight && this.portraitOverride) {
        this.portraitOverride = false;
        this.rotateOverlay?.classList.remove('dismissed');
      }
      this.renderer.resetCamera();
      this.renderer.resize();
      this.syncZoomUi();
    };
    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('orientationchange', handleOrientationOrViewport);
    window.visualViewport?.addEventListener('resize', () => this.renderer.resize());
  }

  private frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.engine.phase === 'playing' || this.engine.phase === 'drafting') {
      const animatingCheckpoint = this.engine.phase === 'drafting' && this.pendingCheckpointDelay > 0;
      if (this.engine.phase === 'playing') {
        this.engine.update(dt);
      } else if (animatingCheckpoint) {
        this.engine.stepPostWaveVisuals(dt);
        this.pendingCheckpointDelay = Math.max(0, this.pendingCheckpointDelay - dt);
        if (this.pendingCheckpointDelay <= 0) {
          this.openStage1CheckpointLab(this.storage.load());
        }
      }
      this.renderer.render(
        this.engine,
        {
          selectedTowerId: this.selectedTowerId,
          buildTowerId: this.buildTowerId,
          targetingAbilityId: this.targetingAbilityId,
          hoveredPad: this.hoveredPad,
          pointerBoardPos: this.pointerBoardPos,
          highlightedPadIds: this.tutorial.getHighlightedPadIds(this.engine),
          armedUnlockPadId: this.armedUnlockPadId,
        },
        this.engine.phase === 'playing' || animatingCheckpoint ? dt : 0
      );
      this.hud.sync(
        this.engine,
        this.selectedTowerId,
        this.buildTowerId,
        this.targetingAbilityId,
        this.armedUnlockPadId
      );
      this.tutorial.sync(this.engine);
    }

    requestAnimationFrame((t) => this.frame(t));
  }
}

new KernelGuardApp();
