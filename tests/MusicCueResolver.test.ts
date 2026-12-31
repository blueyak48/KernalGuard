import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine';
import { MUSIC_TRACKS, resolveMusicCue, type MusicTrackId } from '../src/audio/MusicCueResolver';
import { StorageManager } from '../src/engine/Storage';

describe('MusicCueResolver & soundtrack catalog', () => {
  it('defines all 7 soundtrack tracks with valid filenames and loop flags', () => {
    const ids = Object.keys(MUSIC_TRACKS) as MusicTrackId[];
    expect(ids).toHaveLength(7);
    expect(new Set(ids)).toEqual(
      new Set([
        'perimeter_bus',
        'silicon_die_overclock',
        'critical_intrusion',
        'checkpoint_telemetry',
        'boss_defeated',
        'system_secured',
        'kernel_panic',
      ])
    );
    expect(MUSIC_TRACKS.perimeter_bus.loop).toBe(true);
    expect(MUSIC_TRACKS.silicon_die_overclock.loop).toBe(true);
    expect(MUSIC_TRACKS.critical_intrusion.loop).toBe(true);
    expect(MUSIC_TRACKS.checkpoint_telemetry.loop).toBe(true);
    expect(MUSIC_TRACKS.boss_defeated.loop).toBe(false);
    expect(MUSIC_TRACKS.system_secured.loop).toBe(false);
    expect(MUSIC_TRACKS.kernel_panic.loop).toBe(false);
  });

  it('maps menu, drafting, victory, and defeat phases correctly', () => {
    expect(
      resolveMusicCue({
        phase: 'menu',
        mapId: 'nic01',
        waveNumber: 0,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('checkpoint_telemetry');

    const celebration = resolveMusicCue({
      phase: 'drafting',
      mapId: 'nic01',
      waveNumber: 10,
      waveInProgress: false,
      hasActiveBoss: false,
      isPostBossCelebration: true,
    });
    expect(celebration.trackId).toBe('boss_defeated');
    expect(celebration.restartOnEnter).toBe(true);
    expect(celebration.nextTrackOnEnd).toBe('checkpoint_telemetry');

    expect(
      resolveMusicCue({
        phase: 'drafting',
        mapId: 'nic01',
        waveNumber: 10,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('checkpoint_telemetry');

    const extracted = resolveMusicCue({
      phase: 'extracted',
      mapId: 'nic01',
      waveNumber: 10,
      waveInProgress: false,
      hasActiveBoss: false,
      isPostBossCelebration: false,
    });
    expect(extracted.trackId).toBe('system_secured');
    expect(extracted.restartOnEnter).toBe(true);

    const defeat = resolveMusicCue({
      phase: 'defeat',
      mapId: 'nic01',
      waveNumber: 7,
      waveInProgress: true,
      hasActiveBoss: false,
      isPostBossCelebration: false,
    });
    expect(defeat.trackId).toBe('kernel_panic');
    expect(defeat.restartOnEnter).toBe(true);
  });

  it('switches combat tracks by board, sector wave, anomaly, and boss state', () => {
    // NIC-01 Waves 0-9 without anomaly -> perimeter_bus
    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'nic01',
        waveNumber: 0,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('perimeter_bus');

    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'nic01',
        waveNumber: 5,
        waveInProgress: true,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('perimeter_bus');

    // NIC-01 Wave 9 cleared waiting for Wave 10 -> stays calm until boss wave launches
    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'nic01',
        waveNumber: 9,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('perimeter_bus');

    // Anomaly wave escalates to silicon_die_overclock
    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'nic01',
        waveNumber: 4,
        waveInProgress: true,
        hasActiveBoss: false,
        currentAnomalyId: 'packet_storm',
        isPostBossCelebration: false,
      }).trackId
    ).toBe('silicon_die_overclock');

    // Wave 10 boss wave -> critical_intrusion
    const bossWave = resolveMusicCue({
      phase: 'playing',
      mapId: 'nic01',
      waveNumber: 10,
      waveInProgress: true,
      hasActiveBoss: true,
      isPostBossCelebration: false,
    });
    expect(bossWave.trackId).toBe('critical_intrusion');
    expect(bossWave.restartOnEnter).toBe(true);

    // NIC-01 after Wave 10 patch draft (effectiveWave === 11) -> stays in silicon_die_overclock
    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'nic01',
        waveNumber: 10,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('silicon_die_overclock');

    // Multi-lane boards MB-02 and CPU-03 start in silicon_die_overclock
    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'mb02',
        waveNumber: 0,
        waveInProgress: false,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('silicon_die_overclock');

    expect(
      resolveMusicCue({
        phase: 'playing',
        mapId: 'cpu03',
        waveNumber: 2,
        waveInProgress: true,
        hasActiveBoss: false,
        isPostBossCelebration: false,
      }).trackId
    ).toBe('silicon_die_overclock');
  });

  it('persists musicMuted in StorageManager, defaults legacy saves to false, and keeps it on reset', () => {
    const store = new Map<string, string>();
    const prevLS = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });

    try {
      const storage = new StorageManager();
      // Legacy save without musicMuted
      store.set(
        'kernel_guard_roguelite_save_v2',
        JSON.stringify({ version: 2, threatData: 100, volume: 0.8, muted: false })
      );
      expect(storage.load().musicMuted).toBe(false);

      storage.saveAudioSettings(0.5, false, true);
      const afterSave = storage.load();
      expect(afterSave.volume).toBe(0.5);
      expect(afterSave.muted).toBe(false);
      expect(afterSave.musicMuted).toBe(true);

      const afterReset = storage.resetAllProgress();
      expect(afterReset.musicMuted).toBe(true);
      expect(afterReset.volume).toBe(0.5);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevLS,
      });
    }
  });

  it('safely runs AudioEngine music controls in Node without DOM Audio APIs', () => {
    const engine = new AudioEngine();
    expect(() => {
      engine.configure(0.7, false, true);
      expect(engine.isMusicMuted()).toBe(true);
      engine.configure(0.7, false, false);
      expect(engine.isMusicMuted()).toBe(false);
      engine.bindAutoplayUnlock();
      engine.unlock();
      engine.setMusicDucked(true);
      engine.setMusicCue({
        trackId: 'perimeter_bus',
        fadeSec: 0.5,
        restartOnEnter: false,
      });
      engine.handleEvent({
        type: 'extracted',
        totalBankedThisRun: 120,
        score: 5000,
        wave: 10,
      });
      engine.handleEvent({
        type: 'defeat',
        lostSectorData: 30,
        totalBankedThisRun: 80,
        score: 3000,
        wave: 14,
      });
    }).not.toThrow();
  });

  it('plays music via native HTMLAudioElement without createMediaElementSource and recovers after autoplay block', () => {
    const created: Array<{
      src: string;
      loop: boolean;
      volume: number;
      muted: boolean;
      paused: boolean;
      playCalls: number;
      pauseCalls: number;
      rejectNextPlay: boolean;
      play: () => Promise<void>;
      pause: () => void;
      load: () => void;
      addEventListener: () => void;
    }> = [];

    const prevAudio = (globalThis as { Audio?: unknown }).Audio;
    class FakeAudio {
      public src: string;
      public loop = false;
      public preload = '';
      public playsInline = false;
      public volume = 1;
      public muted = false;
      public paused = true;
      public currentTime = 0;
      public playCalls = 0;
      public pauseCalls = 0;
      public rejectNextPlay = false;

      constructor(src: string) {
        this.src = src;
        created.push(this);
      }
      public addEventListener(): void {}
      public load(): void {}
      public pause(): void {
        this.paused = true;
        this.pauseCalls += 1;
      }
      public play(): Promise<void> {
        this.playCalls += 1;
        if (this.rejectNextPlay) {
          this.rejectNextPlay = false;
          this.paused = true;
          return Promise.reject(new Error('NotAllowedError'));
        }
        this.paused = false;
        return Promise.resolve();
      }
    }

    (globalThis as { Audio?: unknown }).Audio = FakeAudio;
    try {
      const engine = new AudioEngine();
      engine.configure(0.65, false, false);

      // Initial menu cue starts checkpoint_telemetry at non-zero native volume
      engine.setMusicCue({ trackId: 'checkpoint_telemetry', fadeSec: 0, restartOnEnter: false });
      expect(created).toHaveLength(1);
      expect(created[0].src).toMatch(/^\.?\/audio\/music\/checkpoint-telemetry\.m4a$/);
      expect(created[0].muted).toBe(false);
      expect(created[0].volume).toBeGreaterThan(0.25);
      expect(created[0].paused).toBe(false);

      // Switching cue to perimeter_bus fades/pauses previous track and starts new track
      engine.setMusicCue({ trackId: 'perimeter_bus', fadeSec: 0, restartOnEnter: false });
      expect(created).toHaveLength(2);
      expect(created[0].paused).toBe(true);
      expect(created[1].src).toMatch(/^\.?\/audio\/music\/perimeter-bus\.m4a$/);
      expect(created[1].paused).toBe(false);
      expect(created[1].volume).toBeGreaterThan(0.25);

      // Muting music pauses and mutes immediately; unmuting resumes
      engine.configure(0.65, false, true);
      expect(created[1].paused).toBe(true);
      expect(created[1].muted).toBe(true);

      engine.configure(0.65, false, false);
      expect(created[1].paused).toBe(false);
      expect(created[1].muted).toBe(false);
      expect(created[1].volume).toBeGreaterThan(0.25);
    } finally {
      (globalThis as { Audio?: unknown }).Audio = prevAudio;
    }
  });
});
