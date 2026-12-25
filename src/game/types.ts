import type { BotControlKey } from './BotSystem';

export type AppScreen =
  | 'MENU'
  | 'MATCHMAKING'
  | 'BOT_SELECT'
  | 'GARAGE'
  | 'RECORDS'
  | 'STORE'
  | 'COLLECTION'
  | 'SETTINGS'
  | 'GAME'
  | 'LAB_3D';

export type GamePhase =
  | 'TURN_INTRO'
  | 'PLAYER_TURN'
  | 'PROJECTILE_FLIGHT'
  | 'POST_ACTION'
  | 'AI_TURN'
  | 'KO_DELAY'
  | 'GAME_OVER';

export type ActiveTool = 'MOVE' | 'SHOOT';

export type Side = 'player' | 'ai';

export type BodyPart = 'head' | 'torso' | 'limb';

export type WeaponId = 'arbalet' | 'gun' | 'shotgun' | 'f1' | 'c4' | 'molotov';

export type BlockType = 'wood';

export interface FighterMeta {
  side: Side;
  part: BodyPart;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  lifeMs: number;
  maxLifeMs: number;
  gravity: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
  scale: number;
}

export interface GameHudState {
  phase: GamePhase;
  activeTool: ActiveTool;
  turnNumber: number;
  turnTimeRemaining: number;
  turnDurationSec: number;
  activeSide: Side;
  mapName: string;
  selectedWeapon: WeaponId | null;
  playerAmmo: Record<WeaponId, number>;
  playerHp: number;
  playerMaxHp: number;
  playerDamageDealt: number;
  playerBotHp: number;
  playerBotMaxHp: number;
  aiHp: number;
  aiMaxHp: number;
  aiDamageDealt: number;
  aiBotHp: number;
  aiBotMaxHp: number;
  coins: number;
  coinDelta: number;
  xpGain: number;
  leveledUp: boolean;
  playerLevel: number;
  playerFloatingInWater: boolean;
  botCommandOpen: boolean;
  botCommandPos: { x: number; y: number } | null;
  botCapabilities: BotControlKey[];
  botControls: Record<BotControlKey, boolean> | null;
  bannerText: string;
  toastText: string;
  winner: Side | 'draw' | null;
  winReason: string;
}
