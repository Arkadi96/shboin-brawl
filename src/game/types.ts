export type AppScreen = 'MENU' | 'STORE' | 'COLLECTION' | 'SETTINGS' | 'GAME';

export type GamePhase =
  | 'PREP'
  | 'PLAYER_TURN'
  | 'PROJECTILE_FLIGHT'
  | 'AI_TURN'
  | 'GAME_OVER';

export type ActiveTool = 'MOVE' | 'BUILD' | 'SHOOT';

export type Side = 'player' | 'ai';

export type BodyPart = 'head' | 'torso' | 'limb';

export type WeaponId = 'arbalet' | 'gun' | 'shotgun' | 'f1' | 'c4';

export type BlockType = 'wood' | 'sandbag' | 'stone';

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
  prepTimeRemaining: number;
  budget: number;
  selectedBlock: BlockType | null;
  selectedWeapon: WeaponId | null;
  playerAmmo: Record<WeaponId, number>;
  playerHp: number;
  playerMaxHp: number;
  playerDamageDealt: number;
  aiHp: number;
  aiMaxHp: number;
  aiDamageDealt: number;
  coins: number;
  coinDelta: number;
  bannerText: string;
  winner: Side | 'draw' | null;
  winReason: string;
  canUndoPrep: boolean;
}
