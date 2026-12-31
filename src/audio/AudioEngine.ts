import type { GameEvent } from '../types/game';
import { MUSIC_TRACKS, type MusicCueDecision, type MusicTrackId } from './MusicCueResolver';

interface ActiveVoice {
  id: MusicTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  duration: number;
  loop: boolean;
  startOffset: number;
  startedAtCtxTime: number;
  stopping: boolean;
  stopTimer: number | null;
}

const SFX_BUS_LEVEL = 0.42;
const MUSIC_BUS_LEVEL = 0.42;
const MUSIC_DUCK_FACTOR = 0.45;
const MAX_DECODED_BUFFERS = 3;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private volume = 0.65;
  private muted = false;
  private musicMuted = false;
  private musicDucked = false;
  private tabHidden = false;
  private lastPlayed = new Map<string, number>();

  private currentCue: MusicCueDecision | null = null;
  private activeVoices = new Map<MusicTrackId, ActiveVoice>();
  private decodedBuffers = new Map<MusicTrackId, AudioBuffer>();
  private pendingDecodes = new Map<MusicTrackId, Promise<AudioBuffer | null>>();
  private trackOffsets = new Map<MusicTrackId, number>();
  private finishedTracks = new Set<MusicTrackId>();

  private onTrackEndedCallback: ((trackId: MusicTrackId) => void) | null = null;
  private autoplayListenersBound = false;
  private unlockHandler: (() => void) | null = null;
  private visibilityListenerBound = false;

  public configure(volume: number, muted: boolean, musicMuted?: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (musicMuted !== undefined) {
      this.musicMuted = musicMuted;
    }
    this.syncGain();

    if (this.muted || this.musicMuted) {
      this.stopAllMusicVoices(0.02, true);
    } else if (!this.tabHidden && this.currentCue) {
      this.ensureCurrentTrackPlaying(0.35);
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
    this.syncGain();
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
          this.stopAllMusicVoices(0.02, true);
          if (this.ctx && this.ctx.state === 'running') {
            void this.ctx.suspend().catch(() => undefined);
          }
        } else {
          if (this.ctx && this.ctx.state === 'suspended') {
            void this.ctx
              .resume()
              .then(() => {
                if (!this.muted && !this.musicMuted && !this.tabHidden && this.currentCue) {
                  this.ensureCurrentTrackPlaying(0.35);
                }
              })
              .catch(() => undefined);
          } else if (!this.muted && !this.musicMuted && this.currentCue) {
            this.ensureCurrentTrackPlaying(0.35);
          }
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

  private ensureAudioContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Route SFX through its own gentle limiter so dense combat bursts never clip or duck the music bus
    this.sfxGain = ctx.createGain();
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-10, ctx.currentTime);
      limiter.knee.setValueAtTime(12, ctx.currentTime);
      limiter.ratio.setValueAtTime(6, ctx.currentTime);
      limiter.attack.setValueAtTime(0.003, ctx.currentTime);
      limiter.release.setValueAtTime(0.12, ctx.currentTime);
      this.sfxGain.connect(limiter);
      limiter.connect(ctx.destination);
    } else {
      this.sfxGain.connect(ctx.destination);
    }

    // Parallel music bus mixed cleanly inside the exact same OS audio stream
    this.musicBusGain = ctx.createGain();
    this.musicBusGain.connect(ctx.destination);
    this.syncGain();
    return ctx;
  }

  public unlock(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const kickMusic = () => {
      if (ctx.state === 'running') {
        this.removeAutoplayListeners();
        if (this.currentCue && !this.muted && !this.musicMuted && !this.tabHidden) {
          this.ensureCurrentTrackPlaying(0.35);
        }
      }
    };

    if (ctx.state === 'suspended') {
      const resumePromise = ctx.resume();
      if (resumePromise && typeof resumePromise.then === 'function') {
        void resumePromise.then(kickMusic).catch(() => undefined);
      }
    } else {
      kickMusic();
    }
  }

  private getMusicBusTarget(): number {
    if (this.muted || this.musicMuted) return 0;
    return this.volume * MUSIC_BUS_LEVEL * (this.musicDucked ? MUSIC_DUCK_FACTOR : 1.0);
  }

  private syncGain(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxGain) {
      const sfxTarget = this.muted ? 0 : this.volume * SFX_BUS_LEVEL;
      this.sfxGain.gain.setTargetAtTime(sfxTarget, now, 0.02);
    }
    if (this.musicBusGain) {
      const musicTarget = this.getMusicBusTarget();
      this.musicBusGain.gain.setTargetAtTime(musicTarget, now, 0.06);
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

  private touchDecodedBuffer(trackId: MusicTrackId, buffer: AudioBuffer): void {
    this.decodedBuffers.delete(trackId);
    this.decodedBuffers.set(trackId, buffer);

    // Keep mobile RAM lean by retaining only the most recent active/fading decoded buffers
    while (this.decodedBuffers.size > MAX_DECODED_BUFFERS) {
      const oldest = Array.from(this.decodedBuffers.keys()).find(
        (id) => id !== trackId && !this.activeVoices.has(id)
      );
      if (!oldest) break;
      this.decodedBuffers.delete(oldest);
    }
  }

  private async loadDecodedBuffer(trackId: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.decodedBuffers.get(trackId);
    if (cached) {
      this.touchDecodedBuffer(trackId, cached);
      return cached;
    }

    const existingPromise = this.pendingDecodes.get(trackId);
    if (existingPromise) return existingPromise;

    const ctx = this.ctx;
    if (!ctx || typeof fetch === 'undefined') return null;

    const cfg = MUSIC_TRACKS[trackId];
    const url = this.getTrackUrl(cfg.file);

    const decodePromise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.touchDecodedBuffer(trackId, decoded);
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.pendingDecodes.delete(trackId);
      });

    this.pendingDecodes.set(trackId, decodePromise);
    return decodePromise;
  }

  private recordVoiceOffset(voice: ActiveVoice): void {
    if (!this.ctx || voice.duration <= 0) return;
    const elapsed = Math.max(0, this.ctx.currentTime - voice.startedAtCtxTime);
    const pos = voice.startOffset + elapsed;
    if (voice.loop) {
      this.trackOffsets.set(voice.id, pos % voice.duration);
    } else {
      this.trackOffsets.set(voice.id, Math.min(voice.duration, pos));
    }
  }

  private clearVoiceStopTimer(voice: ActiveVoice): void {
    if (voice.stopTimer !== null) {
      if (typeof window !== 'undefined') {
        window.clearTimeout(voice.stopTimer);
      }
      voice.stopTimer = null;
    }
  }

  private stopVoice(voice: ActiveVoice, fadeSec: number, saveOffset: boolean): void {
    if (saveOffset) {
      this.recordVoiceOffset(voice);
    }
    this.clearVoiceStopTimer(voice);
    voice.stopping = true;

    const ctx = this.ctx;
    const safeFade = Math.max(0.02, fadeSec);
    if (ctx) {
      const now = ctx.currentTime;
      const currentVal = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(currentVal, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + safeFade);
    }

    const finalizeStop = () => {
      voice.stopTimer = null;
      try {
        voice.source.onended = null;
        voice.source.stop();
      } catch {
        // Ignore already-stopped source
      }
      try {
        voice.source.disconnect();
        voice.gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      if (this.activeVoices.get(voice.id) === voice) {
        this.activeVoices.delete(voice.id);
      }
    };

    if (typeof window !== 'undefined' && safeFade > 0.03) {
      voice.stopTimer = window.setTimeout(finalizeStop, Math.round(safeFade * 1000) + 40);
    } else {
      finalizeStop();
    }
  }

  private stopAllMusicVoices(fadeSec: number, saveOffset: boolean): void {
    for (const voice of Array.from(this.activeVoices.values())) {
      this.stopVoice(voice, fadeSec, saveOffset);
    }
  }

  private startVoiceWithBuffer(
    trackId: MusicTrackId,
    buffer: AudioBuffer,
    fadeSec: number,
    restart: boolean
  ): void {
    if (!this.ctx || !this.musicBusGain) return;
    if (this.muted || this.musicMuted || this.tabHidden) return;
    if (this.currentCue?.trackId !== trackId) return;

    const existing = this.activeVoices.get(trackId);
    if (existing && !existing.stopping) {
      if (!restart) return;
      this.stopVoice(existing, 0.04, false);
    }

    const cfg = MUSIC_TRACKS[trackId];
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = cfg.loop;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const safeFade = Math.max(0.02, fadeSec);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(cfg.trimGain, now + safeFade);

    source.connect(gain);
    gain.connect(this.musicBusGain);

    const savedOffset = restart ? 0 : this.trackOffsets.get(trackId) ?? 0;
    const safeOffset =
      buffer.duration > 0.05
        ? cfg.loop
          ? savedOffset % buffer.duration
          : Math.min(savedOffset, Math.max(0, buffer.duration - 0.05))
        : 0;

    const voice: ActiveVoice = {
      id: trackId,
      source,
      gain,
      duration: buffer.duration,
      loop: cfg.loop,
      startOffset: safeOffset,
      startedAtCtxTime: now,
      stopping: false,
      stopTimer: null,
    };

    source.onended = () => {
      if (this.activeVoices.get(trackId) === voice) {
        this.activeVoices.delete(trackId);
      }
      if (voice.stopping || voice.loop) return;

      this.finishedTracks.add(trackId);
      this.trackOffsets.set(trackId, 0);
      this.onTrackEndedCallback?.(trackId);
      if (this.currentCue?.trackId === trackId && this.currentCue.nextTrackOnEnd) {
        this.setMusicCue({
          trackId: this.currentCue.nextTrackOnEnd,
          fadeSec: 1.0,
          restartOnEnter: false,
        });
      }
    };

    this.activeVoices.set(trackId, voice);
    source.start(now, safeOffset);
  }

  private ensureCurrentTrackPlaying(fadeSec: number, restart = false): void {
    if (!this.currentCue || this.muted || this.musicMuted || this.tabHidden) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    const trackId = this.currentCue.trackId;
    if (this.finishedTracks.has(trackId) && !restart) return;

    const existing = this.activeVoices.get(trackId);
    if (existing && !existing.stopping && !restart) {
      return;
    }

    const cached = this.decodedBuffers.get(trackId);
    if (cached) {
      this.touchDecodedBuffer(trackId, cached);
      this.startVoiceWithBuffer(trackId, cached, fadeSec, restart);
      return;
    }

    void this.loadDecodedBuffer(trackId).then((buffer) => {
      if (!buffer) return;
      if (this.currentCue?.trackId !== trackId) return;
      if (this.muted || this.musicMuted || this.tabHidden) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.startVoiceWithBuffer(trackId, buffer, fadeSec, restart);
    });
  }

  public setMusicCue(cue: MusicCueDecision, forceRestart = false): void {
    const sameTrack = this.currentCue?.trackId === cue.trackId;
    this.currentCue = cue;

    if (sameTrack && !forceRestart) {
      if (!this.muted && !this.musicMuted && !this.tabHidden) {
        this.ensureCurrentTrackPlaying(0.35, false);
      }
      return;
    }

    // Fade out all other playing voices cleanly
    for (const voice of Array.from(this.activeVoices.values())) {
      if (voice.id === cue.trackId) continue;
      this.stopVoice(voice, cue.fadeSec, true);
    }

    const shouldRestart = cue.restartOnEnter || forceRestart || this.finishedTracks.has(cue.trackId);
    if (shouldRestart) {
      this.finishedTracks.delete(cue.trackId);
      this.trackOffsets.set(cue.trackId, 0);
    }

    if (this.muted || this.musicMuted || this.tabHidden) {
      return;
    }

    this.ensureCurrentTrackPlaying(cue.fadeSec, shouldRestart);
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
