import {
  DEFAULT_TURN_DURATION_SEC,
  LOSS_PENALTY_COINS,
  STARTING_COINS,
  WIN_REWARD_COINS,
} from '../config/constants';
import { getSkinById, type SkinCategory } from '../config/skins';

const STORAGE_KEY = 'shboin_brawl_profile_v1';

export interface EquippedSkins {
  hat: string | null;
  accessory: string | null;
  outfit: string | null;
}

export interface ProfileSettings {
  showTrajectory: boolean;
  turnTimeSec: number;
}

export interface PlayerProfile {
  coins: number;
  wins: number;
  losses: number;
  ownedSkins: string[];
  equipped: EquippedSkins;
  settings: ProfileSettings;
}

function createDefaultProfile(): PlayerProfile {
  return {
    coins: STARTING_COINS,
    wins: 0,
    losses: 0,
    ownedSkins: [],
    equipped: {
      hat: null,
      accessory: null,
      outfit: null,
    },
    settings: {
      showTrajectory: true,
      turnTimeSec: DEFAULT_TURN_DURATION_SEC,
    },
  };
}

export class ProfileStore {
  private profile: PlayerProfile;
  private listeners = new Set<(profile: PlayerProfile) => void>();

  constructor() {
    this.profile = this.load();
  }

  public getProfile(): PlayerProfile {
    return this.profile;
  }

  public subscribe(fn: (profile: PlayerProfile) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn(this.profile);
    }
  }

  public load(): PlayerProfile {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultProfile();
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      const def = createDefaultProfile();
      return {
        coins: typeof parsed.coins === 'number' ? Math.max(0, parsed.coins) : def.coins,
        wins: typeof parsed.wins === 'number' ? Math.max(0, parsed.wins) : def.wins,
        losses: typeof parsed.losses === 'number' ? Math.max(0, parsed.losses) : def.losses,
        ownedSkins: Array.isArray(parsed.ownedSkins) ? parsed.ownedSkins : def.ownedSkins,
        equipped: {
          hat: parsed.equipped?.hat ?? null,
          accessory: parsed.equipped?.accessory ?? null,
          outfit: parsed.equipped?.outfit ?? null,
        },
        settings: {
          showTrajectory:
            typeof parsed.settings?.showTrajectory === 'boolean'
              ? parsed.settings.showTrajectory
              : def.settings.showTrajectory,
          turnTimeSec:
            typeof parsed.settings?.turnTimeSec === 'number'
              ? parsed.settings.turnTimeSec
              : def.settings.turnTimeSec,
        },
      };
    } catch {
      return createDefaultProfile();
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // Ignore storage quota errors
    }
    this.notify();
  }

  public addCoins(delta: number): void {
    this.profile.coins = Math.max(0, this.profile.coins + delta);
    this.save();
  }

  public buySkin(id: string): boolean {
    const item = getSkinById(id);
    if (!item) return false;
    if (this.profile.ownedSkins.includes(id)) return false;
    if (this.profile.coins < item.price) return false;

    this.profile.coins -= item.price;
    this.profile.ownedSkins.push(id);
    this.profile.equipped[item.category] = id;
    this.save();
    return true;
  }

  public equipSkin(category: SkinCategory, id: string | null): void {
    if (id !== null && !this.profile.ownedSkins.includes(id)) return;
    this.profile.equipped[category] = id;
    this.save();
  }

  public recordMatchResult(winner: 'player' | 'ai' | 'draw'): number {
    let delta = 0;
    if (winner === 'player') {
      this.profile.wins += 1;
      delta = WIN_REWARD_COINS;
    } else if (winner === 'ai') {
      this.profile.losses += 1;
      delta = -Math.min(this.profile.coins, LOSS_PENALTY_COINS);
    }
    this.profile.coins = Math.max(0, this.profile.coins + delta);
    this.save();
    return delta;
  }

  public updateSettings(partial: Partial<ProfileSettings>): void {
    this.profile.settings = { ...this.profile.settings, ...partial };
    this.save();
  }

  public resetProfile(): void {
    this.profile = createDefaultProfile();
    this.save();
  }
}
