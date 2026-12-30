import { BIOS_BY_ID } from '../data/bios';
import { MAP_LIST, MAPS_BY_ID } from '../data/maps';
import {
  canUnlockResearchNode,
  computeTotalResearchSpent,
  createDefaultHardwareRanks,
  DEFAULT_RESEARCH_NODES,
  getHardwareUpgradeNextCost,
  HARDWARE_UPGRADES,
  RESEARCH_BY_ID,
} from '../data/research';
import type {
  BiosModifierId,
  HardwareUpgradeId,
  MapId,
  MapProgressRecord,
  ResearchNodeId,
  SaveData,
  SavedRunSnapshot,
} from '../types/game';

const STORAGE_KEY = 'kernel_guard_roguelite_save_v2';

function createEmptyMapRecord(): MapProgressRecord {
  return {
    bestWave: 0,
    highScore: 0,
    totalRuns: 0,
  };
}

export function createDefaultSaveData(): SaveData {
  return {
    version: 2,
    threatData: 0,
    totalDataEarned: 0,
    unlockedResearch: [...DEFAULT_RESEARCH_NODES],
    hardwareRanks: createDefaultHardwareRanks(),
    selectedBiosModifiers: [],
    maps: {
      nic01: createEmptyMapRecord(),
      mb02: createEmptyMapRecord(),
      cpu03: createEmptyMapRecord(),
    },
    activeRun: null,
    tutorialCompleted: false,
    volume: 0.65,
    muted: false,
    musicMuted: false,
  };
}

export function isMapUnlocked(save: SaveData, mapId: MapId): boolean {
  const map = MAPS_BY_ID[mapId];
  if (!map.unlockRequirement) return true;
  const req = map.unlockRequirement;
  return (save.maps[req.mapId]?.bestWave ?? 0) >= req.wave;
}

export class StorageManager {
  public load(): SaveData {
    const fallback = createDefaultSaveData();
    try {
      if (typeof globalThis.localStorage === 'undefined') return fallback;
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveData>;

      const researchList: ResearchNodeId[] = Array.isArray(parsed.unlockedResearch)
        ? Array.from(
            new Set<ResearchNodeId>([
              'fw_t1',
              ...parsed.unlockedResearch.filter((id): id is ResearchNodeId => Boolean(RESEARCH_BY_ID[id])),
            ])
          )
        : [...DEFAULT_RESEARCH_NODES];

      const hardwareRanks = createDefaultHardwareRanks();
      if (parsed.hardwareRanks) {
        for (const hw of HARDWARE_UPGRADES) {
          const val = parsed.hardwareRanks[hw.id];
          if (typeof val === 'number') {
            hardwareRanks[hw.id] = Math.max(0, Math.min(hw.maxRank, Math.floor(val)));
          }
        }
      }

      const selectedBiosModifiers: BiosModifierId[] = Array.isArray(parsed.selectedBiosModifiers)
        ? Array.from(
            new Set(
              parsed.selectedBiosModifiers.filter((id): id is BiosModifierId => Boolean(BIOS_BY_ID[id]))
            )
          )
        : [];

      return {
        version: 2,
        threatData: typeof parsed.threatData === 'number' ? Math.max(0, Math.round(parsed.threatData)) : 0,
        totalDataEarned:
          typeof parsed.totalDataEarned === 'number' ? Math.max(0, Math.round(parsed.totalDataEarned)) : 0,
        unlockedResearch: researchList,
        hardwareRanks,
        selectedBiosModifiers,
        maps: {
          nic01: { ...createEmptyMapRecord(), ...parsed.maps?.nic01 },
          mb02: { ...createEmptyMapRecord(), ...parsed.maps?.mb02 },
          cpu03: { ...createEmptyMapRecord(), ...parsed.maps?.cpu03 },
        },
        activeRun: parsed.activeRun ?? null,
        tutorialCompleted: Boolean(parsed.tutorialCompleted),
        volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.65,
        muted: Boolean(parsed.muted),
        musicMuted: Boolean(parsed.musicMuted),
      };
    } catch {
      return fallback;
    }
  }

  public save(data: SaveData): void {
    try {
      if (typeof globalThis.localStorage === 'undefined') return;
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }

  public unlockResearchNode(nodeId: ResearchNodeId): { save: SaveData; unlocked: boolean } {
    const data = this.load();
    if (!canUnlockResearchNode(nodeId, data.unlockedResearch, data.threatData)) {
      return { save: data, unlocked: false };
    }
    const node = RESEARCH_BY_ID[nodeId];
    data.threatData -= node.cost;
    data.unlockedResearch.push(nodeId);
    this.save(data);
    return { save: data, unlocked: true };
  }

  public upgradeHardwareRank(id: HardwareUpgradeId): { save: SaveData; upgraded: boolean } {
    const data = this.load();
    const currentRank = data.hardwareRanks[id] ?? 0;
    const cost = getHardwareUpgradeNextCost(id, currentRank);
    if (cost === null || data.threatData < cost) {
      return { save: data, upgraded: false };
    }
    data.threatData -= cost;
    data.hardwareRanks[id] = currentRank + 1;
    this.save(data);
    return { save: data, upgraded: true };
  }

  public toggleBiosModifier(id: BiosModifierId): SaveData {
    const data = this.load();
    if (!BIOS_BY_ID[id]) return data;
    if (data.selectedBiosModifiers.includes(id)) {
      data.selectedBiosModifiers = data.selectedBiosModifiers.filter((x) => x !== id);
    } else {
      data.selectedBiosModifiers = [...data.selectedBiosModifiers, id];
    }
    this.save(data);
    return data;
  }

  public respecResearch(): SaveData {
    const data = this.load();
    const refunded = computeTotalResearchSpent(data.unlockedResearch, data.hardwareRanks);
    data.threatData += refunded;
    data.unlockedResearch = [...DEFAULT_RESEARCH_NODES];
    data.hardwareRanks = createDefaultHardwareRanks();
    this.save(data);
    return data;
  }

  public saveActiveRun(snapshot: SavedRunSnapshot): SaveData {
    const data = this.load();
    data.activeRun = snapshot;
    this.save(data);
    return data;
  }

  public clearActiveRun(): SaveData {
    const data = this.load();
    data.activeRun = null;
    this.save(data);
    return data;
  }

  /** Bank Threat Data & record milestones live at an Apex Boss Checkpoint without ending the run. */
  public bankApexCheckpoint(
    mapId: MapId,
    result: { wave: number; score: number; dataBanked: number }
  ): { save: SaveData; newlyUnlockedMaps: MapId[] } {
    const data = this.load();
    const previouslyUnlocked = new Set<MapId>(
      MAP_LIST.filter((m) => isMapUnlocked(data, m.id)).map((m) => m.id)
    );

    const gained = Math.max(0, Math.round(result.dataBanked));
    data.threatData += gained;
    data.totalDataEarned += gained;

    const rec = data.maps[mapId];
    rec.bestWave = Math.max(rec.bestWave, result.wave);
    rec.highScore = Math.max(rec.highScore, Math.round(result.score));
    this.save(data);

    const newlyUnlockedMaps = MAP_LIST.filter(
      (m) => !previouslyUnlocked.has(m.id) && isMapUnlocked(data, m.id)
    ).map((m) => m.id);

    return { save: data, newlyUnlockedMaps };
  }

  /** Record run end (Kernel Panic or clean Checkpoint exit) without double-banking already-banked DATA. */
  public recordRunEnd(
    mapId: MapId,
    result: { wave: number; score: number }
  ): { save: SaveData; newlyUnlockedMaps: MapId[] } {
    const data = this.load();
    const previouslyUnlocked = new Set<MapId>(
      MAP_LIST.filter((m) => isMapUnlocked(data, m.id)).map((m) => m.id)
    );

    const rec = data.maps[mapId];
    rec.bestWave = Math.max(rec.bestWave, result.wave);
    rec.highScore = Math.max(rec.highScore, Math.round(result.score));
    rec.totalRuns += 1;
    data.activeRun = null;

    this.save(data);

    const newlyUnlockedMaps = MAP_LIST.filter(
      (m) => !previouslyUnlocked.has(m.id) && isMapUnlocked(data, m.id)
    ).map((m) => m.id);

    return { save: data, newlyUnlockedMaps };
  }

  public markTutorialCompleted(): SaveData {
    const data = this.load();
    data.tutorialCompleted = true;
    this.save(data);
    return data;
  }

  public resetAllProgress(): SaveData {
    const current = this.load();
    const fresh = createDefaultSaveData();
    // Preserve audio comfort settings while wiping all progression, R&D, maps, active run, and tutorial flag
    fresh.volume = current.volume;
    fresh.muted = current.muted;
    fresh.musicMuted = current.musicMuted;
    this.save(fresh);
    return fresh;
  }

  public saveAudioSettings(volume: number, muted: boolean, musicMuted?: boolean): SaveData {
    const data = this.load();
    data.volume = Math.max(0, Math.min(1, volume));
    data.muted = muted;
    if (musicMuted !== undefined) {
      data.musicMuted = musicMuted;
    }
    this.save(data);
    return data;
  }
}
