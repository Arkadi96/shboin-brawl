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

// Level 1: 14x14 Strawberry (3 colors: R, Y, G | 2 slots)
const STRAWBERRY_ART = [
  '..............',
  '......GG......',
  '....GGGGGG....',
  '...GGGGGGGG...',
  '..RRRGGGGRRR..',
  '.RRRRRRRRRRRR.',
  '.RRYRRRRRRYRR.',
  '.RRRRRYRRRRRR.',
  '..RRRRRRRRRR..',
  '..RRYRRRRYRR..',
  '...RRRRRRRR...',
  '....RRRYRR....',
  '.....RRRR.....',
  '..............',
];

// Level 2: 14x14 Heart (4 colors: R, K, Y, P | 3 slots)
const HEART_ART = [
  '..............',
  '..RRR....RRR..',
  '.RKKRR..RRRRR.',
  '.RKKKRRRRRRRR.',
  '.RKKRRRRRRRPR.',
  '.RRRRRYYRRRPR.',
  '..RRRYYYYRRP..',
  '..RRRRYYRRPP..',
  '...RRRRRRPP...',
  '....RRRRPP....',
  '.....RRPP.....',
  '......PP......',
  '..............',
  '..............',
];

// Level 3: 16x16 Sunflower (4 colors: G, Y, O, P | 2 slots)
const SUNFLOWER_ART = [
  '................',
  '.....YY..YY.....',
  '...YYYYYYYYYY...',
  '..YYYOOOOOOYYY..',
  '.YYYOOOPPPPOOYY.',
  '.YYOOPPPPPPOOYY.',
  '.YYOOPPPPPPOOYY.',
  '..YYOOOPPPPOYY..',
  '..YYYOOOOOOYYY..',
  '...YYYYYYYYYY...',
  '.....YYGGYY.....',
  '.......GG..GG...',
  '...GG..GG.GGG...',
  '...GGG.GGGG.....',
  '.....GGGG.......',
  '.......GG.......',
];

// Level 4: 16x16 Tropical Fish (4 colors: O, Y, B, T | 2 slots)
const FISH_ART = [
  '................',
  '.......YY.......',
  '......YYYY......',
  '....OOOOOOOO....',
  '..BOOOOOYOOOOO..',
  '.BBOOOOYTOOOOB..',
  '.BBBOOOYYOOOBBT.',
  '.BBBBOOOYOOOBBT.',
  '.BBBOOOYYOOOBB..',
  '.BBOOOOOYOOOOB..',
  '..BOOOOOYOOOO...',
  '....OOOOOOOO....',
  '......YYYY......',
  '.......YY.......',
  '...........T....',
  '................',
];

// Level 5: 18x18 Rocket (5 colors: Y, O, R, B, T | 3 slots)
const ROCKET_ART = [
  '..................',
  '........RR........',
  '.......RRRR.......',
  '......RRRRRR......',
  '......BBBBBB......',
  '......BBTTBB......',
  '.....BBTTTTBB.....',
  '.....BBTTTTBB.....',
  '.....BBBBBBBB.....',
  '....RBBBBBBBBR....',
  '...RRBBBBBBBBRR...',
  '..RRRBBBBBBBBRRR..',
  '..RR..OOOOOO..RR..',
  '......OOOOOO......',
  '.......YYYY.......',
  '......YYYYYY......',
  '.......OYYO.......',
  '........OO........',
];

// Level 6: 18x18 Mushroom House (5 colors: G, O, Y, T, R | 3 slots)
const MUSHROOM_HOUSE_ART = [
  '..................',
  '.....RRRRRRRR.....',
  '...RRRRYYRRRRRR...',
  '..RRRRYYYYRRRRRR..',
  '.RRRRRRRRRRRRRYRR.',
  '.RRRYYRRRRRRRYYYR.',
  '.RRRRRRRRRRRRRRRR.',
  '..RRRRRRRRRRRRRR..',
  '....OOOOOOOOOO....',
  '....OOOTTTTOOO....',
  '....OOOTTTTOOO....',
  '....OOOOOOOOOO....',
  '....OOOYYYYOOO....',
  '....OOOYYYYOOO....',
  '...GGGGYYYYGGGG...',
  '..GGGGGGGGGGGGGG..',
  '..................',
  '..................',
];

// Level 7: 20x20 Butterfly (5 colors: P, B, O, Y, K | 3 slots)
const BUTTERFLY_ART = [
  '....................',
  '......P......P......',
  '.......P....P.......',
  '..BBBB..PPPP..BBBB..',
  '.BBOOOB..PP..BOOOBB.',
  '.BOYYOOB.PP.BOOYOOB.',
  '.BOYKYOOBPPBOOKYOOB.',
  '.BOYYYOOBPPBOOYYYOB.',
  '..BOOOOB.PP.BOOOOB..',
  '...BBBB.PPPP.BBBB...',
  '..BBBBBB.PP.BBBBBB..',
  '..BKKOOB.PP.BOOKKB..',
  '..BKKOOB.PP.BOOKKB..',
  '...BOOB..PP..BOOB...',
  '....BB...PP...BB....',
  '.........PP.........',
  '.........PP.........',
  '....................',
  '....................',
  '....................',
];

// Level 8: 20x20 Sailboat (6 colors: B, T, O, Y, K, R | 3 slots)
const SAILBOAT_ART = [
  '....................',
  '.........RRRR.......',
  '.........RRRRR......',
  '.........YY.........',
  '........YYYY........',
  '.......YYYYKK.......',
  '......YYYYKKKK......',
  '.....YYYYKKKKKK.....',
  '....YYYYKKKKKKKK....',
  '...YYYYKKKKKKKKKK...',
  '.........OO.........',
  '..OOOOOOOOOOOOOOOO..',
  '...OOOOOOOOOOOOOO...',
  '....OOOOOOOOOOOO....',
  '.TTTTTTTTTTTTTTTTTT.',
  '.BBTTBBBBTTBBBBTTBB.',
  '.BBBBTTBBBBTTBBBBBB.',
  '....................',
  '....................',
  '....................',
];

// Level 9: 22x22 Holiday Bell (6 colors: Y, O, R, G, K, T | 3 slots)
const HOLIDAY_BELL_ART = [
  '......................',
  '.........OOOO.........',
  '........OO..OO........',
  '......RRRR..RRRR......',
  '....RRRRRRKKRRRRRR....',
  '.....GGGGGRRGGGGG.....',
  '......GGGRRRRGGG......',
  '.......YYYYYYYY.......',
  '......YYYYYYYYYY......',
  '.....YYYYYYYYYYYY.....',
  '.....YYTYYYYYYTYY.....',
  '....YYYYYYYYYYYYYY....',
  '....YYKYYYYYYYYKYY....',
  '...YYYYYYYYYYYYYYYY...',
  '...YYYYYYTYYTYYYYYY...',
  '..YYYYYYYYYYYYYYYYYY..',
  '..OOOOOOOOOOOOOOOOOO..',
  '.OOOOOOOOOOOOOOOOOOOO.',
  '.........OOOO.........',
  '.........YYYY.........',
  '..........YY..........',
  '......................',
];

// Level 10: 28x28 Christmas Tree (7 colors: mainly G pine, O trunk, Y star, R/B/K/P ornaments | 4 slots)
const CHRISTMAS_TREE_ART = [
  '............................',
  '.............YY.............',
  '............YYYY............',
  '...........YYYYYY...........',
  '............YYYY............',
  '............GGGG............',
  '...........GGGGGG...........',
  '..........GGGKKGGG..........',
  '.........GGGGGGGGGG.........',
  '........GGGRGGGGGGGG........',
  '.......GGGGGGGGGBGGGG.......',
  '..........GGGGGGGG..........',
  '.........GGYGGGGPGG.........',
  '........GGGGGGGGGGGG........',
  '.......GGBGGGGGGGGKGG.......',
  '......GGGGGRGGGGGGGGGG......',
  '.....GGGGGGGGGGGGGGGGGG.....',
  '........GGGGGGGGGGGG........',
  '.......GGPGGGGGGGGYGG.......',
  '......GGGGGGGGBGGGGGGG......',
  '.....GGKGGGGGGGGGGGRGGG.....',
  '....GGGGGGGGGGGGGGGGGGGG....',
  '...GGGGGYGGGGGGGGGGPGGGGG...',
  '..GGGGGGGGGRGGGGKGGGGGGGGG..',
  '..GGGGGGGGGGGGGGGGGGGGGGGG..',
  '...........OOOOOO...........',
  '...........OOOOOO...........',
  '...........OOOOOO...........',
];

interface LevelBlueprint {
  name: string;
  cols: number;
  rows: number;
  slotCount: number;
  garageCols: number;
  art: string[];
}

const BLUEPRINTS: LevelBlueprint[] = [
  { name: 'Strawberry', cols: 14, rows: 14, slotCount: 1, garageCols: 2, art: STRAWBERRY_ART },
  { name: 'Heart', cols: 14, rows: 14, slotCount: 2, garageCols: 2, art: HEART_ART },
  { name: 'Sunflower', cols: 16, rows: 16, slotCount: 1, garageCols: 3, art: SUNFLOWER_ART },
  { name: 'Tropical Fish', cols: 16, rows: 16, slotCount: 1, garageCols: 3, art: FISH_ART },
  { name: 'Rocket', cols: 18, rows: 18, slotCount: 2, garageCols: 3, art: ROCKET_ART },
  { name: 'Mushroom House', cols: 18, rows: 18, slotCount: 2, garageCols: 4, art: MUSHROOM_HOUSE_ART },
  { name: 'Butterfly', cols: 20, rows: 20, slotCount: 2, garageCols: 4, art: BUTTERFLY_ART },
  { name: 'Sailboat', cols: 20, rows: 20, slotCount: 2, garageCols: 4, art: SAILBOAT_ART },
  { name: 'Holiday Bell', cols: 22, rows: 22, slotCount: 2, garageCols: 5, art: HOLIDAY_BELL_ART },
  { name: 'Christmas Tree', cols: 28, rows: 28, slotCount: 3, garageCols: 5, art: CHRISTMAS_TREE_ART },
];

export const LEVELS: LevelConfig[] = BLUEPRINTS.map((bp, idx) => {
  const id = idx + 1;
  const grid = parseArt(bp.art);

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
    10,
    Math.min(28, Math.round(totalBeads / (Math.max(1, seenColors.size) * 2.1)))
  );

  return {
    id,
    name: bp.name,
    cols: bp.cols,
    rows: bp.rows,
    splitSize,
    slotCount: bp.slotCount,
    garageCols: bp.garageCols,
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
          g[c][r] = null;
          pulled += 1;
          passProgress += 1;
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
