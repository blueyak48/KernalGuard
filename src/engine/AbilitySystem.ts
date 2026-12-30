import { ABILITIES_BY_ID, ABILITY_LIST } from '../data/abilities';
import type { AbilityId, AbilityRuntime } from '../types/game';

export class AbilitySystem {
  private states: Record<AbilityId, AbilityRuntime>;

  constructor() {
    this.states = this.createInitialStates();
  }

  private createInitialStates(): Record<AbilityId, AbilityRuntime> {
    return {
      purge: { id: 'purge', cooldownRemaining: 0, activeRemaining: 0 },
      overclock: { id: 'overclock', cooldownRemaining: 0, activeRemaining: 0 },
      sandbox: { id: 'sandbox', cooldownRemaining: 0, activeRemaining: 0 },
    };
  }

  public reset(): void {
    this.states = this.createInitialStates();
  }

  public exportCooldowns(): Record<AbilityId, number> {
    return {
      purge: this.states.purge.cooldownRemaining,
      overclock: this.states.overclock.cooldownRemaining,
      sandbox: this.states.sandbox.cooldownRemaining,
    };
  }

  public importCooldowns(cds: Partial<Record<AbilityId, number>>): void {
    this.reset();
    for (const def of ABILITY_LIST) {
      const val = cds[def.id];
      if (typeof val === 'number' && val > 0) {
        this.states[def.id].cooldownRemaining = Math.min(def.cooldown, val);
      }
    }
  }

  public getAll(): AbilityRuntime[] {
    return ABILITY_LIST.map((def) => this.states[def.id]);
  }

  public getState(id: AbilityId): AbilityRuntime {
    return this.states[id];
  }

  public canUse(id: AbilityId): boolean {
    return this.states[id].cooldownRemaining <= 0;
  }

  public activate(id: AbilityId, cooldownMult = 1): boolean {
    if (!this.canUse(id)) return false;
    const def = ABILITIES_BY_ID[id];
    const runtime = this.states[id];
    runtime.cooldownRemaining = def.cooldown * cooldownMult;
    runtime.activeRemaining = def.duration;
    return true;
  }

  public step(dt: number): void {
    for (const def of ABILITY_LIST) {
      const runtime = this.states[def.id];
      if (runtime.cooldownRemaining > 0) {
        runtime.cooldownRemaining = Math.max(0, runtime.cooldownRemaining - dt);
      }
      if (runtime.activeRemaining > 0) {
        runtime.activeRemaining = Math.max(0, runtime.activeRemaining - dt);
      }
    }
  }

  public isGlobalOverclockActive(): boolean {
    return this.states.overclock.activeRemaining > 0;
  }
}
