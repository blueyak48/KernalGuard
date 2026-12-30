import type { AnomalyId, GamePhase, MapId } from '../types/game';

export type MusicTrackId =
  | 'perimeter_bus'
  | 'silicon_die_overclock'
  | 'critical_intrusion'
  | 'checkpoint_telemetry'
  | 'boss_defeated'
  | 'system_secured'
  | 'kernel_panic';

export interface MusicTrackConfig {
  id: MusicTrackId;
  file: string;
  loop: boolean;
  trimGain: number;
}

export const MUSIC_TRACKS: Record<MusicTrackId, MusicTrackConfig> = {
  perimeter_bus: {
    id: 'perimeter_bus',
    file: 'perimeter-bus.m4a',
    loop: true,
    trimGain: 0.95,
  },
  silicon_die_overclock: {
    id: 'silicon_die_overclock',
    file: 'silicon-die-overclock.m4a',
    loop: true,
    trimGain: 0.95,
  },
  critical_intrusion: {
    id: 'critical_intrusion',
    file: 'critical-intrusion.m4a',
    loop: true,
    trimGain: 0.92,
  },
  checkpoint_telemetry: {
    id: 'checkpoint_telemetry',
    file: 'checkpoint-telemetry.m4a',
    loop: true,
    trimGain: 1.05,
  },
  boss_defeated: {
    id: 'boss_defeated',
    file: 'boss-defeated.m4a',
    loop: false,
    trimGain: 0.92,
  },
  system_secured: {
    id: 'system_secured',
    file: 'system-secured.m4a',
    loop: false,
    trimGain: 1.0,
  },
  kernel_panic: {
    id: 'kernel_panic',
    file: 'kernel-panic.m4a',
    loop: false,
    trimGain: 1.0,
  },
};

export interface MusicStateInput {
  phase: GamePhase;
  mapId: MapId;
  waveNumber: number;
  waveInProgress: boolean;
  hasActiveBoss: boolean;
  currentAnomalyId?: AnomalyId;
  isPostBossCelebration: boolean;
}

export interface MusicCueDecision {
  trackId: MusicTrackId;
  fadeSec: number;
  restartOnEnter: boolean;
  nextTrackOnEnd?: MusicTrackId;
}

export function resolveMusicCue(input: MusicStateInput): MusicCueDecision {
  switch (input.phase) {
    case 'menu':
      return {
        trackId: 'checkpoint_telemetry',
        fadeSec: 0.8,
        restartOnEnter: false,
      };
    case 'defeat':
      return {
        trackId: 'kernel_panic',
        fadeSec: 0.15,
        restartOnEnter: true,
      };
    case 'extracted':
      return {
        trackId: 'system_secured',
        fadeSec: 0.5,
        restartOnEnter: true,
      };
    case 'drafting':
      if (input.isPostBossCelebration) {
        return {
          trackId: 'boss_defeated',
          fadeSec: 0.35,
          restartOnEnter: true,
          nextTrackOnEnd: 'checkpoint_telemetry',
        };
      }
      return {
        trackId: 'checkpoint_telemetry',
        fadeSec: 0.8,
        restartOnEnter: false,
      };
    case 'playing': {
      if (
        input.hasActiveBoss ||
        (input.waveInProgress && input.waveNumber > 0 && input.waveNumber % 10 === 0)
      ) {
        return {
          trackId: 'critical_intrusion',
          fadeSec: 0.45,
          restartOnEnter: true,
        };
      }
      const effectiveWave = input.waveInProgress ? input.waveNumber : input.waveNumber + 1;
      if (
        input.mapId === 'mb02' ||
        input.mapId === 'cpu03' ||
        effectiveWave >= 11 ||
        Boolean(input.currentAnomalyId)
      ) {
        return {
          trackId: 'silicon_die_overclock',
          fadeSec: 1.0,
          restartOnEnter: false,
        };
      }
      return {
        trackId: 'perimeter_bus',
        fadeSec: 1.0,
        restartOnEnter: false,
      };
    }
  }
}
