import {
  STARTER_BLUEPRINTS,
  PART_CATALOG,
  type BotBlueprint,
  type BotPartType,
} from '../config/botParts';
import {
  DEFAULT_TURN_DURATION_SEC,
  LOSS_PENALTY_COINS,
  STARTING_COINS,
  WIN_REWARD_COINS,
} from '../config/constants';
import { getSkinById, type SkinCategory } from '../config/skins';

const STORAGE_KEY = 'shboin_brawl_profile_v3';

export interface EquippedSkins {
  hat: string | null;
  accessory: string | null;
  outfit: string | null;
}

export interface ProfileSettings {
  showTrajectory: boolean;
  turnTimeSec: number;
}

export interface MatchRecord {
  id: number;
  result: 'win' | 'loss' | 'draw';
  botId: string;
  botName: string;
  mapName: string;
  damageDealt: number;
  coinDelta: number;
  xpGain: number;
  timestamp: number;
}

export interface BotStatRecord {
  wins: number;
  losses: number;
  draws: number;
  matches: number;
}

export interface PlayerProfile {
  coins: number;
  level: number;
  xp: number;
  wins: number;
  losses: number;
  ownedSkins: string[];
  equipped: EquippedSkins;
  partUpgrades: Record<BotPartType, number>; // 0 = locked/unowned, 1..5 = tier
  blueprints: BotBlueprint[];
  activeBotId: string;
  matchHistory: MatchRecord[];
  botStats: Record<string, BotStatRecord>;
  settings: ProfileSettings;
}

export function xpForNextLevel(level: number): number {
  return 100 + (level - 1) * 75;
}

function createDefaultProfile(): PlayerProfile {
  return {
    coins: STARTING_COINS,
    level: 1,
    xp: 0,
    wins: 0,
    losses: 0,
    ownedSkins: [],
    equipped: {
      hat: null,
      accessory: null,
      outfit: null,
    },
    partUpgrades: {
      frame: 1,
      wheel: 1,
      tank_tread: 0,
      engine: 0,
      saw: 0,
      drill: 0,
      chainsaw: 0,
      gas: 0,
      bomb: 0,
    },
    blueprints: JSON.parse(JSON.stringify(STARTER_BLUEPRINTS)) as BotBlueprint[],
    activeBotId: STARTER_BLUEPRINTS[0].id,
    matchHistory: [],
    botStats: {},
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
        level: typeof parsed.level === 'number' ? Math.max(1, parsed.level) : def.level,
        xp: typeof parsed.xp === 'number' ? Math.max(0, parsed.xp) : def.xp,
        wins: typeof parsed.wins === 'number' ? Math.max(0, parsed.wins) : def.wins,
        losses: typeof parsed.losses === 'number' ? Math.max(0, parsed.losses) : def.losses,
        ownedSkins: Array.isArray(parsed.ownedSkins) ? parsed.ownedSkins : def.ownedSkins,
        equipped: {
          hat: parsed.equipped?.hat ?? null,
          accessory: parsed.equipped?.accessory ?? null,
          outfit: parsed.equipped?.outfit ?? null,
        },
        partUpgrades: {
          frame: parsed.partUpgrades?.frame ?? def.partUpgrades.frame,
          wheel: parsed.partUpgrades?.wheel ?? def.partUpgrades.wheel,
          tank_tread: parsed.partUpgrades?.tank_tread ?? def.partUpgrades.tank_tread,
          engine: parsed.partUpgrades?.engine ?? def.partUpgrades.engine,
          saw: parsed.partUpgrades?.saw ?? def.partUpgrades.saw,
          drill: parsed.partUpgrades?.drill ?? def.partUpgrades.drill,
          chainsaw: parsed.partUpgrades?.chainsaw ?? def.partUpgrades.chainsaw,
          gas: parsed.partUpgrades?.gas ?? def.partUpgrades.gas,
          bomb: parsed.partUpgrades?.bomb ?? def.partUpgrades.bomb,
        },
        blueprints:
          Array.isArray(parsed.blueprints) && parsed.blueprints.length > 0
            ? parsed.blueprints
            : def.blueprints,
        activeBotId: parsed.activeBotId ?? def.activeBotId,
        matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory.slice(0, 20) : [],
        botStats: parsed.botStats ?? {},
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

  public upgradePart(type: BotPartType): boolean {
    const curTier = this.profile.partUpgrades[type] ?? 0;
    const def = PART_CATALOG[type];
    if (curTier >= def.tiers.length) return false;

    const nextSpec = def.tiers[curTier]; // curTier 0 -> tiers[0] (Tier 1)
    if (this.profile.level < nextSpec.reqLevel) return false;
    if (this.profile.coins < nextSpec.cost) return false;

    this.profile.coins -= nextSpec.cost;
    this.profile.partUpgrades[type] = curTier + 1;
    this.save();
    return true;
  }

  public saveBlueprint(bp: BotBlueprint): void {
    const idx = this.profile.blueprints.findIndex((b) => b.id === bp.id);
    const copy = JSON.parse(JSON.stringify(bp)) as BotBlueprint;
    if (idx !== -1) {
      this.profile.blueprints[idx] = copy;
    } else {
      this.profile.blueprints.push(copy);
    }
    this.save();
  }

  public setActiveBot(id: string): void {
    if (this.profile.blueprints.some((b) => b.id === id)) {
      this.profile.activeBotId = id;
      this.save();
    }
  }

  public getBlueprintById(id?: string): BotBlueprint {
    const targetId = id ?? this.profile.activeBotId;
    return (
      this.profile.blueprints.find((b) => b.id === targetId) ??
      this.profile.blueprints[0]
    );
  }

  public getMostPlayedBotId(): string {
    let bestId = this.profile.activeBotId || this.profile.blueprints[0]?.id || 'bot_1';
    let bestMatches = -1;
    for (const bp of this.profile.blueprints) {
      const m = this.profile.botStats[bp.id]?.matches ?? 0;
      if (m > bestMatches) {
        bestMatches = m;
        bestId = bp.id;
      }
    }
    return bestId;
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

  public recordMatchResult(
    winner: 'player' | 'ai' | 'draw',
    info: { botId: string; botName: string; mapName: string; damageDealt: number }
  ): { coinDelta: number; xpGain: number; leveledUp: boolean } {
    let coinDelta = 0;
    let xpGain = 45;
    let result: MatchRecord['result'] = 'draw';

    if (winner === 'player') {
      this.profile.wins += 1;
      coinDelta = WIN_REWARD_COINS;
      xpGain = 85;
      result = 'win';
    } else if (winner === 'ai') {
      this.profile.losses += 1;
      coinDelta = -Math.min(this.profile.coins, LOSS_PENALTY_COINS);
      xpGain = 35;
      result = 'loss';
    }

    this.profile.coins = Math.max(0, this.profile.coins + coinDelta);

    // XP & Level Up
    const prevLevel = this.profile.level;
    this.profile.xp += xpGain;
    while (this.profile.xp >= xpForNextLevel(this.profile.level)) {
      this.profile.xp -= xpForNextLevel(this.profile.level);
      this.profile.level += 1;
    }
    const leveledUp = this.profile.level > prevLevel;

    // Per-bot win-rate stats
    const stat = this.profile.botStats[info.botId] ?? {
      wins: 0,
      losses: 0,
      draws: 0,
      matches: 0,
    };
    stat.matches += 1;
    if (result === 'win') stat.wins += 1;
    else if (result === 'loss') stat.losses += 1;
    else stat.draws += 1;
    this.profile.botStats[info.botId] = stat;

    // Keep last 20 match results
    this.profile.matchHistory.unshift({
      id: Date.now(),
      result,
      botId: info.botId,
      botName: info.botName,
      mapName: info.mapName,
      damageDealt: info.damageDealt,
      coinDelta,
      xpGain,
      timestamp: Date.now(),
    });
    if (this.profile.matchHistory.length > 20) {
      this.profile.matchHistory = this.profile.matchHistory.slice(0, 20);
    }

    this.save();
    return { coinDelta, xpGain, leveledUp };
  }

  public updateSettings(partial: Partial<ProfileSettings>): void {
    this.profile.settings = { ...this.profile.settings, ...partial };
    this.save();
  }

  public resetProfile(): void {
    this.profile = createDefaultProfile();
    this.save();
  }

  public enableDevMode(): void {
    this.profile.coins = 99999;
    this.profile.level = 20;
    this.profile.xp = 0;
    this.save();
  }
}
