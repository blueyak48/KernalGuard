import type { GameEvent } from '../types/game';
import { MUSIC_TRACKS, type MusicCueDecision, type MusicTrackId } from './MusicCueResolver';

interface TrackChannel {
  id: MusicTrackId;
  audio: HTMLAudioElement;
  finished: boolean;
  needsReload: boolean;
  fadeVolume: number;
  fadeStart: number;
  fadeTarget: number;
  fadeStartTime: number;
  fadeDurationMs: number;
  pauseAtZero: boolean;
}

const SFX_BUS_LEVEL = 0.42;
const MUSIC_BUS_LEVEL = 0.45;
const MUSIC_DUCK_FACTOR = 0.45;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private volume = 0.65;
  private muted = false;
  private musicMuted = false;
  private musicDucked = false;
  private tabHidden = false;
  private lastPlayed = new Map<string, number>();

  private currentCue: MusicCueDecision | null = null;
  private channels = new Map<MusicTrackId, TrackChannel>();
  private onTrackEndedCallback: ((trackId: MusicTrackId) => void) | null = null;
  private autoplayListenersBound = false;
  private unlockHandler: (() => void) | null = null;
  private visibilityListenerBound = false;
  private fadeRafId: number | null = null;

  public configure(volume: number, muted: boolean, musicMuted?: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (musicMuted !== undefined) {
      this.musicMuted = musicMuted;
    }
    this.syncGain();
    this.syncAllChannelVolumes();

    if (this.muted || this.musicMuted) {
      for (const ch of this.channels.values()) {
        ch.fadeVolume = 0;
        ch.fadeTarget = 0;
        ch.fadeDurationMs = 0;
        ch.pauseAtZero = false;
        this.applyChannelVolume(ch);
        if (!ch.audio.paused) {
          ch.audio.pause();
        }
      }
      this.stopFadeLoop();
    } else if (!this.tabHidden && this.currentCue) {
      this.ensureCurrentChannelPlaying();
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMusicDucked(ducked: boolean): void {
    if (this.musicDucked === ducked) return;
    this.musicDucked = ducked;
    this.syncAllChannelVolumes();
  }

  public setOnTrackEnded(cb: (trackId: MusicTrackId) => void): void {
    this.onTrackEndedCallback = cb;
  }

  public bindAutoplayUnlock(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (!this.visibilityListenerBound) {
      this.visibilityListenerBound = true;
      document.addEventListener('visibilitychange', () => {
        this.tabHidden = document.hidden;
        if (this.tabHidden) {
          for (const ch of this.channels.values()) {
            if (!ch.audio.paused) {
              ch.audio.pause();
            }
          }
        } else if (!this.muted && !this.musicMuted && this.currentCue) {
          this.ensureCurrentChannelPlaying();
        }
      });
    }

    if (this.autoplayListenersBound) return;
    this.autoplayListenersBound = true;

    const onGesture = (): void => {
      this.unlock();
    };

    this.unlockHandler = onGesture;
    window.addEventListener('pointerdown', onGesture, { capture: true });
    window.addEventListener('click', onGesture, { capture: true });
    window.addEventListener('touchend', onGesture, { capture: true });
    window.addEventListener('keydown', onGesture, { capture: true });
  }

  private removeAutoplayListeners(): void {
    if (!this.autoplayListenersBound || !this.unlockHandler || typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', this.unlockHandler, { capture: true });
    window.removeEventListener('click', this.unlockHandler, { capture: true });
    window.removeEventListener('touchend', this.unlockHandler, { capture: true });
    window.removeEventListener('keydown', this.unlockHandler, { capture: true });
    this.autoplayListenersBound = false;
    this.unlockHandler = null;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.connect(this.ctx.destination);
        this.syncGain();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.currentCue && !this.muted && !this.musicMuted && !this.tabHidden) {
      this.ensureCurrentChannelPlaying();
    }
  }

  private getMusicBusTarget(): number {
    if (this.muted || this.musicMuted) return 0;
    return this.volume * MUSIC_BUS_LEVEL * (this.musicDucked ? MUSIC_DUCK_FACTOR : 1.0);
  }

  private syncGain(): void {
    if (!this.ctx || !this.sfxGain) return;
    const sfxTarget = this.muted ? 0 : this.volume * SFX_BUS_LEVEL;
    this.sfxGain.gain.setTargetAtTime(sfxTarget, this.ctx.currentTime, 0.02);
  }

  private applyChannelVolume(ch: TrackChannel): void {
    const isSilent = this.muted || this.musicMuted;
    ch.audio.muted = isSilent;
    const target = isSilent ? 0 : this.getMusicBusTarget() * ch.fadeVolume;
    try {
      ch.audio.volume = Math.max(0, Math.min(1, target));
    } catch {
      // iOS Safari treats HTMLAudioElement.volume as read-only; audio.muted handles muting cleanly
    }
  }

  private syncAllChannelVolumes(): void {
    for (const ch of this.channels.values()) {
      this.applyChannelVolume(ch);
    }
  }

  private getTrackUrl(file: string): string {
    const rawBase =
      (typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
      './';
    const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    return `${base}audio/music/${file}`;
  }

  private getOrCreateChannel(trackId: MusicTrackId): TrackChannel | null {
    const existing = this.channels.get(trackId);
    if (existing) return existing;
    if (typeof Audio === 'undefined') return null;

    const cfg = MUSIC_TRACKS[trackId];
    const audio = new Audio(this.getTrackUrl(cfg.file));
    audio.loop = cfg.loop;
    audio.preload = 'metadata';
    (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;

    const channel: TrackChannel = {
      id: trackId,
      audio,
      finished: false,
      needsReload: false,
      fadeVolume: 0,
      fadeStart: 0,
      fadeTarget: 0,
      fadeStartTime: 0,
      fadeDurationMs: 0,
      pauseAtZero: false,
    };

    audio.addEventListener('ended', () => {
      channel.finished = true;
      this.onTrackEndedCallback?.(cfg.id);
      if (this.currentCue?.trackId === cfg.id && this.currentCue.nextTrackOnEnd) {
        this.setMusicCue({
          trackId: this.currentCue.nextTrackOnEnd,
          fadeSec: 1.0,
          restartOnEnter: false,
        });
      }
    });

    audio.addEventListener('error', () => {
      channel.needsReload = true;
      this.bindAutoplayUnlock();
    });

    this.applyChannelVolume(channel);
    this.channels.set(trackId, channel);
    return channel;
  }

  private startFadeLoop(): void {
    if (this.fadeRafId !== null || typeof requestAnimationFrame === 'undefined') return;
    const tick = (now: number) => {
      let anyActive = false;
      for (const ch of this.channels.values()) {
        if (ch.fadeDurationMs <= 0) continue;
        const elapsed = Math.max(0, now - ch.fadeStartTime);
        const t = Math.min(1, elapsed / ch.fadeDurationMs);
        ch.fadeVolume = ch.fadeStart + (ch.fadeTarget - ch.fadeStart) * t;
        this.applyChannelVolume(ch);

        if (t >= 1) {
          ch.fadeVolume = ch.fadeTarget;
          ch.fadeDurationMs = 0;
          if (ch.pauseAtZero && ch.fadeTarget <= 0.001) {
            ch.pauseAtZero = false;
            if (this.currentCue?.trackId !== ch.id && !ch.audio.paused) {
              ch.audio.pause();
            }
          }
        } else {
          anyActive = true;
        }
      }

      if (anyActive) {
        this.fadeRafId = requestAnimationFrame(tick);
      } else {
        this.fadeRafId = null;
      }
    };
    this.fadeRafId = requestAnimationFrame(tick);
  }

  private stopFadeLoop(): void {
    if (this.fadeRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.fadeRafId);
      this.fadeRafId = null;
    }
  }

  private fadeChannelTo(
    channel: TrackChannel,
    targetGain: number,
    fadeSec: number,
    pauseAtZero = false
  ): void {
    const durationMs = Math.max(0, Math.round(fadeSec * 1000));
    if (durationMs <= 20 || typeof requestAnimationFrame === 'undefined' || typeof performance === 'undefined') {
      channel.fadeVolume = targetGain;
      channel.fadeStart = targetGain;
      channel.fadeTarget = targetGain;
      channel.fadeDurationMs = 0;
      channel.pauseAtZero = false;
      this.applyChannelVolume(channel);
      if (pauseAtZero && targetGain <= 0.001 && !channel.audio.paused) {
        channel.audio.pause();
      }
      return;
    }

    channel.fadeStart = channel.fadeVolume;
    channel.fadeTarget = targetGain;
    channel.fadeStartTime = performance.now();
    channel.fadeDurationMs = durationMs;
    channel.pauseAtZero = pauseAtZero;
    this.applyChannelVolume(channel);
    this.startFadeLoop();
  }

  private tryPlayChannel(ch: TrackChannel): void {
    if (ch.needsReload) {
      ch.needsReload = false;
      try {
        ch.audio.load();
      } catch {
        // Ignore load errors
      }
    }

    if (!ch.audio.paused) return;
    const playPromise = ch.audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      void playPromise
        .then(() => {
          if (this.ctx?.state === 'running' && this.currentCue?.trackId === ch.id) {
            this.removeAutoplayListeners();
          }
        })
        .catch(() => {
          // Re-arm gesture unlock so the next user tap starts playback cleanly
          this.bindAutoplayUnlock();
        });
    }
  }

  private ensureCurrentChannelPlaying(): void {
    if (!this.currentCue || this.muted || this.musicMuted || this.tabHidden) return;
    const cfg = MUSIC_TRACKS[this.currentCue.trackId];
    const ch = this.getOrCreateChannel(cfg.id);
    if (!ch || ch.finished) return;

    // Fade cleanly in if paused or quiet
    if (ch.audio.paused && ch.fadeVolume < 0.05) {
      ch.fadeVolume = Math.min(0.25, cfg.trimGain);
    }
    this.fadeChannelTo(ch, cfg.trimGain, 0.35, false);
    this.tryPlayChannel(ch);
  }

  public setMusicCue(cue: MusicCueDecision, forceRestart = false): void {
    if (this.currentCue?.trackId === cue.trackId && !forceRestart) {
      this.currentCue = cue;
      if (!this.muted && !this.musicMuted && !this.tabHidden) {
        this.ensureCurrentChannelPlaying();
      }
      return;
    }

    const incomingCfg = MUSIC_TRACKS[cue.trackId];
    this.currentCue = cue;

    // Fade out all other playing/active channels
    for (const ch of this.channels.values()) {
      if (ch.id === cue.trackId) continue;
      if (!ch.audio.paused || ch.fadeVolume > 0) {
        this.fadeChannelTo(ch, 0, cue.fadeSec, true);
      }
    }

    const incoming = this.getOrCreateChannel(cue.trackId);
    if (!incoming) return;

    if (cue.restartOnEnter || forceRestart || incoming.finished) {
      try {
        incoming.audio.currentTime = 0;
      } catch {
        // Ignore if metadata not loaded yet
      }
      incoming.finished = false;
    }

    if (this.muted || this.musicMuted || this.tabHidden) {
      this.fadeChannelTo(incoming, 0, 0.02, true);
      return;
    }

    if (incoming.audio.paused) {
      incoming.fadeVolume = 0;
      this.applyChannelVolume(incoming);
    }

    this.fadeChannelTo(incoming, incomingCfg.trimGain, cue.fadeSec, false);
    this.tryPlayChannel(incoming);
  }

  private throttle(key: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private tone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainLevel: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + duration);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainLevel, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noiseBurst(duration: number, filterFreq: number, gainLevel: number): void {
    if (this.muted || !this.ctx || !this.sfxGain) return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const g = this.ctx.createGain();
    g.gain.value = gainLevel;

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start();
  }

  public handleEvent(event: GameEvent): void {
    if (this.muted || !this.ctx) return;

    switch (event.type) {
      case 'shotFired':
        if (event.towerType === 'scanner' || event.isBeam) {
          if (this.throttle('beam', 90)) {
            this.tone('sawtooth', 980, 210, 0.14, 0.24);
          }
        } else if (event.towerType === 'mortar') {
          if (this.throttle('mortar', 140)) {
            this.tone('triangle', 190, 62, 0.18, 0.28);
          }
        } else if (this.throttle('laser', 55)) {
          this.tone('square', event.crit ? 920 : 680, 280, 0.065, 0.12);
        }
        break;

      case 'pulseWave':
        if (this.throttle('pulse', 180)) {
          this.tone('sine', 240, 120, 0.22, 0.2);
        }
        break;

      case 'lightningArc':
        if (this.throttle('arc', 90)) {
          this.tone('sawtooth', 1400, 420, 0.09, 0.16);
          this.noiseBurst(0.07, 2600, 0.14);
        }
        break;

      case 'explosion':
        if (this.throttle('boom', event.heavy ? 50 : 120)) {
          this.tone('sine', event.heavy ? 150 : 120, 32, event.heavy ? 0.42 : 0.2, event.heavy ? 0.55 : 0.28);
          this.noiseBurst(event.heavy ? 0.35 : 0.16, event.heavy ? 900 : 1200, event.heavy ? 0.35 : 0.2);
        }
        break;

      case 'enemyKilled':
        if (event.enemy.isBoss) {
          this.tone('sawtooth', 220, 55, 0.6, 0.45);
          this.tone('triangle', 440, 880, 0.3, 0.25, 0.15);
        } else if (this.throttle('kill', 60)) {
          this.tone('triangle', 520, 780, 0.06, 0.12);
        }
        break;

      case 'towerPlaced':
        this.tone('triangle', 340, 620, 0.12, 0.26);
        this.tone('sine', 620, 880, 0.1, 0.2, 0.06);
        break;

      case 'towerUpgraded':
        this.tone('triangle', 440, 660, 0.12, 0.25);
        this.tone('triangle', 660, 990, 0.15, 0.25, 0.08);
        break;

      case 'towerSold':
        this.tone('triangle', 580, 290, 0.14, 0.22);
        break;

      case 'padUnlocked':
        this.tone('sine', 380, 720, 0.14, 0.24);
        this.tone('triangle', 720, 1080, 0.14, 0.22, 0.07);
        break;

      case 'enemyBreached':
        if (this.throttle('breach', 120)) {
          this.tone('sawtooth', 180, 95, 0.24, 0.4);
          this.tone('square', 140, 75, 0.2, 0.25, 0.06);
        }
        break;

      case 'abilityUsed':
        if (event.abilityId === 'overclock') {
          this.tone('sawtooth', 220, 880, 0.38, 0.3);
          this.tone('triangle', 440, 1320, 0.35, 0.22, 0.08);
        } else if (event.abilityId === 'sandbox') {
          this.tone('sine', 740, 320, 0.28, 0.3);
          this.tone('triangle', 1040, 520, 0.22, 0.2, 0.06);
        }
        break;

      case 'waveStarted':
        if (event.isBossWave) {
          this.tone('sawtooth', 160, 120, 0.35, 0.4);
          this.tone('sawtooth', 140, 95, 0.45, 0.4, 0.38);
        } else {
          this.tone('triangle', 330, 520, 0.14, 0.22);
        }
        break;

      case 'waveCompleted':
        this.tone('triangle', 523, 659, 0.12, 0.22);
        this.tone('triangle', 659, 784, 0.16, 0.22, 0.1);
        break;

      case 'apexCheckpoint':
      case 'draftAvailable':
        this.tone('sine', 520, 780, 0.14, 0.22);
        this.tone('sine', 780, 1040, 0.16, 0.22, 0.08);
        break;

      case 'patchApplied':
        this.tone('triangle', 440, 660, 0.12, 0.25);
        this.tone('triangle', 660, 1100, 0.18, 0.24, 0.08);
        break;

      case 'extracted':
        if (this.musicMuted) {
          [523, 659, 784, 1046].forEach((freq, idx) => {
            this.tone('triangle', freq, freq * 1.01, 0.22, 0.26, idx * 0.1);
          });
        }
        break;

      case 'defeat':
        if (this.musicMuted) {
          [320, 240, 175, 95].forEach((freq, idx) => {
            this.tone('sawtooth', freq, freq * 0.85, 0.26, 0.32, idx * 0.12);
          });
        }
        break;
    }
  }
}
