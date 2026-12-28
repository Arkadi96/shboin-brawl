import type { CellSpec, LevelConfig, MagnetData } from '../game/types';
import { COLOR_ORDER, createColorRecord, type BeadColor } from './palette';

const CHAR_MAP: Record<string, BeadColor | null> = {
  '.': null,
  R: 'red',
  B: 'blue',
  Y: 'yellow',
  T: 'teal',
  P: 'purple',
  G: 'green',
  O: 'orange',
  K: 'pink',
};

function parseArt(rowsTopToBottom: string[]): Array<Array<CellSpec | null>> {
  const height = rowsTopToBottom.length;
  const width = rowsTopToBottom[0].length;
  const grid: Array<Array<CellSpec | null>> = Array.from({ length: width }, () =>
    Array<CellSpec | null>(height).fill(null)
  );

  for (let topR = 0; topR < height; topR++) {
    const row = height - 1 - topR; // row = 0 is bottom
    const line = rowsTopToBottom[topR];
    for (let col = 0; col < width; col++) {
      const color = CHAR_MAP[line[col]] ?? null;
      if (color) {
        grid[col][row] = { kind: 'bead', colorId: color, frozen: false };
      }
    }
  }
  return grid;
}

// Level 1: 14x14 Heart Figure
const HEART_ART = [
  '..............',
  '..RRR....RRR..',
  '.RRRRR..RRRRR.',
  '.RRRRRRRRRRRR.',
  '.RRRRRRRRRRRR.',
  '.RRYYYYYYYYRR.',
  '..YYYYYYYYYY..',
  '...YYYYYYYY...',
  '....TTTTTT....',
  '.....TTTT.....',
  '.....PPPP.....',
  '......PP......',
  '..............',
  '..............',
];

// Level 4: 16x16 Rocket Figure
const ROCKET_ART = [
  '................',
  '.......RR.......',
  '......RRRR......',
  '.....RRRRRR.....',
  '.....BBBBBB.....',
  '.....BBTTBB.....',
  '.....BTTTTB.....',
  '.....BBTTBB.....',
  '.....BBBBBB.....',
  '....RBBBBBBR....',
  '...RRBBBBBBRR...',
  '..RRRBBBBBBRRR..',
  '..RR.OOOOOO.RR..',
  '.....OOOOOO.....',
  '......YYYY......',
  '.......YY.......',
];

// Level 8: 18x18 Butterfly Figure
const BUTTERFLY_ART = [
  '..................',
  '.....P......P.....',
  '......P....P......',
  '.RRRR..PPPP..RRRR.',
  '.RRRRR..PP..RRRRR.',
  '.RRYYRR.PP.RRYYRR.',
  '.RYYYYR.PP.RYYYYR.',
  '..YYYY..PP..YYYY..',
  '...BBBB.PP.BBBB...',
  '..BBBBBBBBBBBBBB..',
  '..BBTTBBBBBBTTBB..',
  '...TTTBBBBBBTTT...',
  '....TTGGGGGGTT....',
  '.....GGGGGGGG.....',
  '......GGGGGG......',
  '.......GGGG.......',
  '........PP........',
  '..................',
];

// Level 30: 32x32 Christmas Tree Figure (with sparse interior crates & ice applied below)
const CHRISTMAS_TREE_ART = [
  '................................',
  '...............YY...............',
  '..............YYYY..............',
  '.............YYYYYY.............',
  '..............YYYY..............',
  '..............GGGG..............',
  '.............GGGGGG.............',
  '............GGKGGGKG............',
  '...........GGGGGGGGGG...........',
  '..........GKKKKKKKKKKG..........',
  '...........GGGGGGGGGG...........',
  '..........GGGGGGGGGGGG..........',
  '.........GGPPGGGGGGPPGG.........',
  '........GGGGPPPPPPPPGGGG........',
  '.......GGGGGGGGGGGGGGGGGG.......',
  '.........GGGGGGGGGGGGGG.........',
  '........GGGGTTTTTTTTGGGG........',
  '.......GGTTTTTTTTTTTTTTGG.......',
  '......GGGGGGGGGGGGGGGGGGGG......',
  '.....GGGGBBBBBBBBBBBBBBGGGG.....',
  '......GGGGGGGGGGGGGGGGGGGG......',
  '.....GGGRRRRRRRRRRRRRRRRGGG.....',
  '....GGGGGRRRRRRRRRRRRRRGGGGG....',
  '...GGGGGGGGGGGGGGGGGGGGGGGGGG...',
  '..GGGGGGGGGGGGGGGGGGGGGGGGGGGG..',
  '..YYYYYYYYYYYYYYYYYYYYYYYYYYYY..',
  '.............OOOOOO.............',
  '.............OOOOOO.............',
  '.............OOOOOO.............',
  '............OOOOOOOO............',
  '............OOOOOOOO............',
  '................................',
];

type MaskFn = (nx: number, ny: number) => boolean;

const SILHOUETTES: Record<string, MaskFn> = {
  Diamond: (x, y) => Math.abs(x) + Math.abs(y) <= 0.84,
  Star: (x, y) => {
    const a = Math.atan2(y, x);
    const r = Math.hypot(x, y);
    const limit = 0.56 + 0.3 * Math.cos(5 * a - Math.PI / 2);
    return r <= limit;
  },
  Crown: (x, y) => {
    if (Math.abs(x) > 0.84 || y < -0.68 || y > 0.72) return false;
    if (y <= -0.15) return true;
    const peak = Math.max(
      0.72 - Math.abs(x) * 1.4,
      0.66 - Math.abs(Math.abs(x) - 0.62) * 1.7
    );
    return y <= peak;
  },
  Bell: (x, y) => {
    if (y < -0.82 || y > 0.82) return false;
    if (y < -0.58) return Math.abs(x) <= 0.24;
    const w = 0.32 + Math.max(0, 0.52 - y) * 0.48 + (y < -0.35 ? 0.14 : 0);
    return Math.abs(x) <= w && Math.abs(x) <= 0.86;
  },
  Mushroom: (x, y) => {
    if (y >= 0.0) return x * x * 1.1 + (y - 0.02) * (y - 0.02) * 1.35 <= 0.74;
    return Math.abs(x) <= 0.32 && y >= -0.78;
  },
  Anchor: (x, y) => {
    if (Math.abs(x) <= 0.14 && y >= -0.76 && y <= 0.76) return true;
    if (Math.abs(y - 0.44) <= 0.12 && Math.abs(x) <= 0.48) return true;
    const r = Math.hypot(x, y + 0.15);
    return r >= 0.52 && r <= 0.78 && y <= -0.05;
  },
  Shield: (x, y) => {
    if (y > 0.78 || y < -0.82) return false;
    const w = y > 0 ? 0.76 : 0.76 * Math.max(0, (y + 0.82) / 0.82);
    return Math.abs(x) <= w;
  },
  Snowflake: (x, y) => {
    const r = Math.hypot(x, y);
    if (r > 0.84) return false;
    if (r < 0.26) return true;
    const a = Math.atan2(y, x);
    return Math.abs(Math.sin(3 * a)) <= 0.28 || (r > 0.52 && r < 0.66);
  },
  Gem: (x, y) => {
    if (y > 0.74 || y < -0.82) return false;
    if (y > 0.22) return Math.abs(x) <= 0.84 - (y - 0.22) * 0.65;
    return Math.abs(x) <= 0.84 * ((y + 0.82) / 1.04);
  },
  Chalice: (x, y) => {
    if (y > 0.78 || y < -0.82) return false;
    if (y > 0.08) return Math.abs(x) <= 0.34 + (y - 0.08) * 0.65;
    if (y > -0.56) return Math.abs(x) <= 0.18;
    return Math.abs(x) <= 0.56;
  },
  Owl: (x, y) => {
    const body = x * x * 1.45 + (y + 0.06) * (y + 0.06) * 1.2 <= 0.72;
    const ear = y > 0.45 && y < 0.82 && Math.abs(Math.abs(x) - 0.42) < 0.18;
    return body || ear;
  },
  Sword: (x, y) => {
    if (y > 0.86 || y < -0.86) return false;
    if (y > -0.24) return Math.abs(x) <= Math.min(0.2, (0.86 - y) * 0.55);
    if (y > -0.44) return Math.abs(x) <= 0.74;
    return Math.abs(x) <= 0.16;
  },
  Tower: (x, y) => {
    if (y < -0.84 || y > 0.84) return false;
    if (y > 0.48) return Math.abs(x) <= (0.84 - y) * 1.45;
    if (y > 0.24) return Math.abs(x) <= 0.56;
    return Math.abs(x) <= 0.48;
  },
  Leaf: (x, y) => {
    if (y < -0.84 || y > 0.84) return false;
    if (y < -0.54) return Math.abs(x) <= 0.1;
    const t = (y + 0.54) / 1.38;
    const w = Math.sin(t * Math.PI) * 0.76;
    return Math.abs(x) <= w;
  },
  Lantern: (x, y) => {
    if (y < -0.84 || y > 0.84) return false;
    if (Math.abs(y) > 0.6) return Math.abs(x) <= 0.34;
    return x * x * 1.25 + y * y * 1.35 <= 0.72;
  },
  Cactus: (x, y) => {
    if (y < -0.84 || y > 0.82) return false;
    const trunk = Math.abs(x) <= 0.24;
    const leftArm = x <= -0.24 && x >= -0.72 && y >= -0.2 && y <= 0.42 && (y <= 0.04 || x <= -0.48);
    const rightArm = x >= 0.24 && x <= 0.72 && y >= -0.05 && y <= 0.56 && (y <= 0.18 || x >= 0.48);
    return trunk || leftArm || rightArm;
  },
  Octopus: (x, y) => {
    const head = x * x * 1.35 + (y - 0.26) * (y - 0.26) * 1.45 <= 0.52;
    if (head) return true;
    if (y < -0.82 || y > 0.1) return false;
    return Math.abs(Math.sin(x * Math.PI * 3)) > 0.35 && Math.abs(x) <= 0.82;
  },
  Hourglass: (x, y) => {
    if (Math.abs(y) > 0.84) return false;
    return Math.abs(x) <= Math.max(0.18, Math.abs(y) * 0.95);
  },
  Trophy: (x, y) => {
    if (y > 0.82 || y < -0.84) return false;
    if (y > 0.05) return Math.abs(x) <= 0.45 + (y - 0.05) * 0.5;
    if (y > -0.52) return Math.abs(x) <= 0.18;
    return Math.abs(x) <= 0.62;
  },
  Spaceship: (x, y) => {
    if (y > 0.86 || y < -0.84) return false;
    if (y > 0.32) return Math.abs(x) <= (0.86 - y) * 0.85;
    if (y > -0.45) return Math.abs(x) <= 0.42 + (0.32 - y) * 0.45;
    return Math.abs(x) <= 0.26;
  },
  Crest: (x, y) => {
    if (y > 0.82 || y < -0.84) return false;
    const w = y > 0.15 ? 0.82 : 0.82 * Math.max(0.18, (y + 0.84) / 0.99);
    return Math.abs(x) <= w && (Math.abs(x) > 0.14 || Math.abs(y) > 0.14);
  },
  Wings: (x, y) => {
    if (Math.abs(y) > 0.78 || Math.abs(x) > 0.88) return false;
    if (Math.abs(x) <= 0.18) return Math.abs(y) <= 0.64;
    return y <= 0.68 && y >= -0.45 + Math.abs(x) * 0.45;
  },
  Compass: (x, y) => {
    const r = Math.hypot(x, y);
    return (
      r <= 0.52 ||
      (Math.abs(x) <= 0.18 && Math.abs(y) <= 0.86) ||
      (Math.abs(y) <= 0.18 && Math.abs(x) <= 0.86)
    );
  },
  Pagoda: (x, y) => {
    if (y < -0.84 || y > 0.84) return false;
    if (y > 0.45) return Math.abs(x) <= (0.84 - y) * 1.4;
    if (y > 0.15) return Math.abs(x) <= 0.55;
    if (y > -0.15) return Math.abs(x) <= 0.76 - (y + 0.15) * 0.45;
    if (y > -0.5) return Math.abs(x) <= 0.62;
    return Math.abs(x) <= 0.84;
  },
  'Royal Crown': (x, y) => {
    if (Math.abs(x) > 0.86 || y < -0.74 || y > 0.78) return false;
    if (y <= -0.15) return true;
    const wave = 0.25 + 0.5 * Math.abs(Math.cos(x * Math.PI * 2.2));
    return y <= wave;
  },
  'Holiday Bell': (x, y) => {
    if (y < -0.86 || y > 0.86) return false;
    if (y > 0.58) return Math.abs(x) <= 0.22;
    if (y < -0.62) return Math.abs(x) <= 0.24;
    const w = 0.34 + (0.62 - y) * 0.42;
    return Math.abs(x) <= Math.min(0.86, w);
  },
};

function applyObstacles(
  grid: Array<Array<CellSpec | null>>,
  cols: number,
  rows: number,
  levelId: number,
  frozenPct: number,
  enableCrates: boolean
): void {
  if (frozenPct > 0) {
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const cell = grid[c][r];
        if (cell && cell.kind === 'bead') {
          if ((c * 7 + r * 11 + levelId * 3) % 100 < frozenPct) {
            cell.frozen = true;
          }
        }
      }
    }
  }

  if (enableCrates) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let c = 1; c < cols - 1; c++) {
      for (let r = 1; r < rows - 1; r++) {
        const cell = grid[c][r];
        if (!cell || cell.kind !== 'bead') continue;
        if (c % 3 !== 1 || r % 3 !== 1) continue;
        // Ensure at least 2 orthogonal neighbors are beads so the crate is always shatterable
        let adjBeads = 0;
        for (const [dc, dr] of dirs) {
          const nb = grid[c + dc]?.[r + dr];
          if (nb && nb.kind === 'bead') adjBeads++;
        }
        if (adjBeads >= 2) {
          grid[c][r] = { kind: 'crate' };
        }
      }
    }
  }
}

function buildFigureGrid(
  cols: number,
  rows: number,
  mask: MaskFn,
  colors: BeadColor[],
  levelId: number,
  frozenPct: number,
  enableCrates: boolean
): Array<Array<CellSpec | null>> {
  const grid: Array<Array<CellSpec | null>> = Array.from({ length: cols }, () =>
    Array<CellSpec | null>(rows).fill(null)
  );

  for (let c = 0; c < cols; c++) {
    const nx = ((c + 0.5) / cols) * 2 - 1;
    for (let r = 0; r < rows; r++) {
      const ny = ((r + 0.5) / rows) * 2 - 1; // -1 = bottom, +1 = top
      if (!mask(nx, ny)) continue;
      const t = Math.max(0, Math.min(0.999, (ny + 0.88) / 1.76));
      const bandIdx = Math.floor(t * colors.length);
      grid[c][r] = { kind: 'bead', colorId: colors[bandIdx], frozen: false };
    }
  }

  applyObstacles(grid, cols, rows, levelId, frozenPct, enableCrates);
  return grid;
}

interface LevelBlueprint {
  name: string;
  cols: number;
  rows: number;
  slotCount: number;
  colors: BeadColor[];
  frozenPct: number;
  enableCrates: boolean;
  featureTag?: string;
  art?: string[];
}

const BLUEPRINTS: LevelBlueprint[] = [
  // Levels 1–10: Core (No Obstructions)
  {
    name: 'Heart',
    cols: 14,
    rows: 14,
    slotCount: 3,
    colors: ['purple', 'teal', 'yellow', 'red'],
    frozenPct: 0,
    enableCrates: false,
    art: HEART_ART,
  },
  {
    name: 'Diamond',
    cols: 14,
    rows: 14,
    slotCount: 3,
    colors: ['blue', 'teal', 'yellow', 'red'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Star',
    cols: 15,
    rows: 15,
    slotCount: 3,
    colors: ['purple', 'blue', 'teal', 'yellow', 'red'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Rocket',
    cols: 16,
    rows: 16,
    slotCount: 3,
    colors: ['yellow', 'orange', 'blue', 'teal', 'red'],
    frozenPct: 0,
    enableCrates: false,
    art: ROCKET_ART,
  },
  {
    name: 'Crown',
    cols: 16,
    rows: 16,
    slotCount: 3,
    colors: ['purple', 'blue', 'red', 'orange', 'yellow'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Bell',
    cols: 16,
    rows: 16,
    slotCount: 3,
    colors: ['yellow', 'red', 'blue', 'teal', 'green'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Mushroom',
    cols: 17,
    rows: 17,
    slotCount: 3,
    colors: ['green', 'yellow', 'teal', 'orange', 'red'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Butterfly',
    cols: 18,
    rows: 18,
    slotCount: 3,
    colors: ['purple', 'green', 'teal', 'blue', 'yellow', 'red'],
    frozenPct: 0,
    enableCrates: false,
    art: BUTTERFLY_ART,
  },
  {
    name: 'Anchor',
    cols: 18,
    rows: 18,
    slotCount: 3,
    colors: ['teal', 'blue', 'purple', 'orange', 'yellow', 'red'],
    frozenPct: 0,
    enableCrates: false,
  },
  {
    name: 'Shield',
    cols: 18,
    rows: 18,
    slotCount: 3,
    colors: ['green', 'teal', 'blue', 'purple', 'orange', 'yellow'],
    frozenPct: 0,
    enableCrates: false,
  },

  // Levels 11–20: Feature #1 — Ice Crust (Frozen Beads)
  {
    name: 'Snowflake',
    cols: 18,
    rows: 18,
    slotCount: 3,
    colors: ['blue', 'teal', 'purple', 'pink', 'yellow'],
    frozenPct: 18,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Gem',
    cols: 19,
    rows: 19,
    slotCount: 3,
    colors: ['purple', 'blue', 'teal', 'green', 'yellow', 'pink'],
    frozenPct: 20,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Chalice',
    cols: 20,
    rows: 20,
    slotCount: 3,
    colors: ['orange', 'yellow', 'red', 'purple', 'teal', 'blue'],
    frozenPct: 22,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Owl',
    cols: 20,
    rows: 20,
    slotCount: 3,
    colors: ['green', 'teal', 'blue', 'purple', 'orange', 'yellow'],
    frozenPct: 24,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Sword',
    cols: 21,
    rows: 21,
    slotCount: 3,
    colors: ['purple', 'orange', 'red', 'blue', 'teal', 'yellow'],
    frozenPct: 25,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Tower',
    cols: 22,
    rows: 22,
    slotCount: 4,
    colors: ['green', 'teal', 'blue', 'purple', 'orange', 'red', 'yellow'],
    frozenPct: 26,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Leaf',
    cols: 22,
    rows: 22,
    slotCount: 4,
    colors: ['orange', 'green', 'teal', 'yellow', 'blue', 'pink', 'red'],
    frozenPct: 28,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Lantern',
    cols: 23,
    rows: 23,
    slotCount: 4,
    colors: ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'],
    frozenPct: 30,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Cactus',
    cols: 24,
    rows: 24,
    slotCount: 4,
    colors: ['orange', 'green', 'teal', 'blue', 'purple', 'pink', 'yellow'],
    frozenPct: 32,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },
  {
    name: 'Octopus',
    cols: 24,
    rows: 24,
    slotCount: 4,
    colors: ['pink', 'purple', 'blue', 'teal', 'green', 'orange', 'red'],
    frozenPct: 34,
    enableCrates: false,
    featureTag: '❄️ Ice Crust',
  },

  // Levels 21–30: Feature #2 — Wooden Crates + Ice Crust
  {
    name: 'Hourglass',
    cols: 24,
    rows: 24,
    slotCount: 4,
    colors: ['orange', 'yellow', 'teal', 'blue', 'purple', 'red'],
    frozenPct: 20,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Trophy',
    cols: 25,
    rows: 25,
    slotCount: 4,
    colors: ['purple', 'blue', 'teal', 'green', 'orange', 'yellow', 'red'],
    frozenPct: 22,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Spaceship',
    cols: 26,
    rows: 26,
    slotCount: 4,
    colors: ['yellow', 'orange', 'red', 'blue', 'teal', 'purple', 'pink'],
    frozenPct: 24,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Crest',
    cols: 27,
    rows: 27,
    slotCount: 4,
    colors: ['green', 'teal', 'blue', 'purple', 'pink', 'orange', 'red'],
    frozenPct: 25,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Wings',
    cols: 28,
    rows: 28,
    slotCount: 4,
    colors: ['purple', 'blue', 'teal', 'green', 'yellow', 'orange', 'pink'],
    frozenPct: 26,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Compass',
    cols: 28,
    rows: 28,
    slotCount: 4,
    colors: ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'],
    frozenPct: 27,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Pagoda',
    cols: 29,
    rows: 29,
    slotCount: 4,
    colors: ['orange', 'red', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'],
    frozenPct: 28,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Royal Crown',
    cols: 30,
    rows: 30,
    slotCount: 4,
    colors: ['purple', 'blue', 'teal', 'green', 'orange', 'red', 'pink', 'yellow'],
    frozenPct: 29,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Holiday Bell',
    cols: 30,
    rows: 30,
    slotCount: 4,
    colors: ['yellow', 'red', 'green', 'teal', 'blue', 'purple', 'pink', 'orange'],
    frozenPct: 30,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
  },
  {
    name: 'Christmas Tree',
    cols: 32,
    rows: 32,
    slotCount: 4,
    colors: ['orange', 'yellow', 'red', 'blue', 'teal', 'purple', 'pink', 'green'],
    frozenPct: 26,
    enableCrates: true,
    featureTag: '📦 Crates & ❄️ Ice',
    art: CHRISTMAS_TREE_ART,
  },
];

export const LEVELS: LevelConfig[] = BLUEPRINTS.map((bp, idx) => {
  const id = idx + 1;
  let grid: Array<Array<CellSpec | null>>;
  if (bp.art) {
    grid = parseArt(bp.art);
    applyObstacles(grid, bp.cols, bp.rows, id, bp.frozenPct, bp.enableCrates);
  } else {
    grid = buildFigureGrid(
      bp.cols,
      bp.rows,
      SILHOUETTES[bp.name],
      bp.colors,
      id,
      bp.frozenPct,
      bp.enableCrates
    );
  }
  let totalBeads = 0;
  const seenColors = new Set<BeadColor>();
  for (let c = 0; c < bp.cols; c++) {
    for (let r = 0; r < bp.rows; r++) {
      const cell = grid[c][r];
      if (cell && cell.kind === 'bead') {
        totalBeads++;
        seenColors.add(cell.colorId);
      }
    }
  }
  const splitSize = Math.max(
    12,
    Math.min(34, Math.round(totalBeads / (Math.max(1, seenColors.size) * 1.9)))
  );

  return {
    id,
    name: bp.name,
    cols: bp.cols,
    rows: bp.rows,
    splitSize,
    slotCount: bp.slotCount,
    featureTag: bp.featureTag,
    grid,
  };
});

/**
 * Splits each color into limited-capacity magnets with dynamic end-game full
 * capacities (when <=2 unallocated colors remain) and bottom-up solvability.
 */
export function generateExactMagnetQueue(level: LevelConfig): {
  queue: MagnetData[];
  totalsByColor: Record<BeadColor, number>;
} {
  const totalsByColor = createColorRecord(0);

  for (let c = 0; c < level.cols; c++) {
    for (let r = 0; r < level.rows; r++) {
      const cell = level.grid[c][r];
      if (cell && cell.kind === 'bead') {
        totalsByColor[cell.colorId] += 1;
      }
    }
  }

  const remainingByColor: Record<BeadColor, number> = { ...totalsByColor };
  const simGrid: Array<Array<CellSpec | null>> = level.grid.map((col) =>
    col.map((cell) => (cell ? { ...cell } : null))
  );
  const simParked: Array<{ color: BeadColor; remaining: number }> = [];

  const defaultCap = (rem: number): number => {
    let cap = Math.min(rem, level.splitSize);
    if (rem > level.splitSize && rem - level.splitSize < 6) {
      cap = Math.ceil(rem / 2);
    }
    return cap;
  };

  const getSimLowestRow = (g: Array<Array<CellSpec | null>>, col: number): number => {
    for (let r = 0; r < level.rows; r++) {
      if (g[col][r] !== null) return r;
    }
    return -1;
  };

  const shatterAdjacentCrates = (
    g: Array<Array<CellSpec | null>>,
    col: number,
    row: number
  ): void => {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc >= 0 && nc < level.cols && nr >= 0 && nr < level.rows) {
        if (g[nc][nr]?.kind === 'crate') {
          g[nc][nr] = null;
        }
      }
    }
  };

  const applySweepLimited = (
    g: Array<Array<CellSpec | null>>,
    color: BeadColor,
    cap: number
  ): number => {
    let pulled = 0;
    while (pulled < cap) {
      let passProgress = 0;
      for (let c = 0; c < level.cols && pulled < cap; c++) {
        const r = getSimLowestRow(g, c);
        if (r === -1) continue;
        const cell = g[c][r];
        if (cell && cell.kind === 'bead' && cell.colorId === color) {
          if (cell.frozen) {
            cell.frozen = false;
            passProgress += 1;
          } else {
            g[c][r] = null;
            shatterAdjacentCrates(g, c, r);
            pulled += 1;
            passProgress += 1;
          }
        }
      }
      if (passProgress === 0) break;
    }
    return pulled;
  };

  const dryRunPull = (color: BeadColor, cap: number): number => {
    const clone = simGrid.map((col) => col.map((cell) => (cell ? { ...cell } : null)));
    return applySweepLimited(clone, color, cap);
  };

  const drainParked = (): void => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = simParked.length - 1; i >= 0; i--) {
        const pm = simParked[i];
        const pulled = applySweepLimited(simGrid, pm.color, pm.remaining);
        if (pulled > 0) {
          pm.remaining -= pulled;
          changed = true;
          if (pm.remaining <= 0) {
            simParked.splice(i, 1);
          }
        }
      }
    }
  };

  const queue: MagnetData[] = [];
  let nextId = 1;

  while (true) {
    const unallocatedColors = COLOR_ORDER.filter((c) => remainingByColor[c] > 0);
    if (unallocatedColors.length === 0) break;

    const isEndGame = unallocatedColors.length <= 2;
    let bestColor: BeadColor | null = null;
    let bestCap = 0;
    let bestCompletes = false;
    let bestPulled = -1;

    for (const color of unallocatedColors) {
      const stdCap = isEndGame ? remainingByColor[color] : defaultCap(remainingByColor[color]);
      const pulled = dryRunPull(color, stdCap);
      const completes = pulled >= stdCap;

      if (
        bestColor === null ||
        (completes && !bestCompletes) ||
        (completes === bestCompletes && pulled > bestPulled)
      ) {
        bestColor = color;
        bestCap = stdCap;
        bestCompletes = completes;
        bestPulled = pulled;
      }
    }

    // Slot-deadlock guard: if only 1 slot remains and no standard chunk completes,
    // size this magnet to the largest reachable exposed amount so it completes immediately.
    if (!bestCompletes && simParked.length >= level.slotCount - 1) {
      let guardColor: BeadColor | null = null;
      let guardReachable = 0;
      for (const color of unallocatedColors) {
        const maxTry = isEndGame
          ? remainingByColor[color]
          : Math.min(remainingByColor[color], level.splitSize);
        const reachable = dryRunPull(color, maxTry);
        if (reachable > guardReachable) {
          guardColor = color;
          guardReachable = reachable;
        }
      }
      if (guardColor !== null && guardReachable > 0) {
        bestColor = guardColor;
        bestCap = guardReachable;
      }
    }

    if (bestColor === null) break;

    remainingByColor[bestColor] -= bestCap;
    queue.push({
      id: nextId++,
      colorId: bestColor,
      maxCapacity: bestCap,
      currentCount: 0,
      state: 'queued',
      slotIndex: null,
      railCol: 0,
      direction: 1,
      recoil: 0,
      flashMs: 0,
      completeProgress: 0,
    });

    const actual = applySweepLimited(simGrid, bestColor, bestCap);
    if (actual < bestCap) {
      simParked.push({ color: bestColor, remaining: bestCap - actual });
    }
    drainParked();
  }

  return { queue, totalsByColor };
}
