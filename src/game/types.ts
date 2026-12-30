import type { BeadColor } from '../config/palette';

export type CellSpec =
  | { kind: 'bead'; colorId: BeadColor; frozen?: boolean }
  | { kind: 'crate' };

export interface Bead {
  id: number;
  kind: 'bead' | 'crate';
  colorId: BeadColor | null;
  frozen: boolean;
  col: number;
  row: number; // row = 0 is the bottom row directly above the rail
  visualY: number; // animated row coordinate (smoothly drops to `row`)
  vy: number;
}

export type MagnetState = 'queued' | 'sweeping' | 'parked' | 'completing';

export interface MagnetData {
  id: number;
  colorId: BeadColor;
  maxCapacity: number;
  currentCount: number;
  state: MagnetState;
  slotIndex: number | null;
  railCol: number; // continuous column position [0..cols-1]
  direction: 1 | -1;
  recoil: number; // 0..1 squash/stretch pulse
  flashMs: number; // bright white completion flash
  completeProgress: number; // 0..1 zip-away animation
}

export interface FlyingBead {
  colorId: BeadColor;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  targetX: number;
  targetY: number;
  t: number;
  duration: number;
  magnetId: number;
}

export interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
}

export type LevelDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

export interface CustomMagnetSpec {
  colorId: BeadColor;
  maxCapacity: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  cols: number;
  rows: number;
  splitSize: number;
  slotCount: number;
  garageCols: number;
  colorCount: number;
  difficulty: LevelDifficulty;
  featureTag?: string;
  tutorialId?: string;
  tutorialTitle?: string;
  tutorialHint?: string;
  grid: Array<Array<CellSpec | null>>; // [col][row], row 0 = bottom
  customQueue?: CustomMagnetSpec[];
}

export type GameStatus = 'playing' | 'paused' | 'won' | 'lost';

export interface ColorProgress {
  colorId: BeadColor;
  collected: number;
  total: number;
}

export interface GameSnapshot {
  levelId: number;
  totalLevels: number;
  levelName: string;
  difficulty: LevelDifficulty;
  featureTag?: string;
  tutorialId?: string;
  tutorialTitle?: string;
  tutorialHint?: string;
  score: number;
  status: GameStatus;
  remainingBeads: number;
  muted: boolean;
  devMode: boolean;
}
