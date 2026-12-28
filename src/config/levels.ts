import type { LevelConfig, MagnetData } from '../game/types';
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

function parseArt(rowsTopToBottom: string[]): Array<Array<BeadColor | null>> {
  const height = rowsTopToBottom.length;
  const width = rowsTopToBottom[0].length;
  const grid: Array<Array<BeadColor | null>> = Array.from({ length: width }, () =>
    Array<BeadColor | null>(height).fill(null)
  );

  for (let topR = 0; topR < height; topR++) {
    const row = height - 1 - topR; // row = 0 is bottom
    const line = rowsTopToBottom[topR];
    for (let col = 0; col < width; col++) {
      grid[col][row] = CHAR_MAP[line[col]] ?? null;
    }
  }
  return grid;
}

// Level 1: 14x14 Heart Figure (4 colors, 3 slots)
const LEVEL_1_ART = [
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

// Level 2: 16x16 Rocket Figure (5 colors, 3 slots)
const LEVEL_2_ART = [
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

// Level 3: 18x18 Butterfly Figure (6 colors, 3 slots)
const LEVEL_3_ART = [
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

// Level 4: 32x32 Christmas Tree Figure (8 colors, 4 slots)
const LEVEL_4_ART = [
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

export const LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Heart',
    cols: 14,
    rows: 14,
    slotCount: 3,
    grid: parseArt(LEVEL_1_ART),
  },
  {
    id: 2,
    name: 'Rocket',
    cols: 16,
    rows: 16,
    slotCount: 3,
    grid: parseArt(LEVEL_2_ART),
  },
  {
    id: 3,
    name: 'Butterfly',
    cols: 18,
    rows: 18,
    slotCount: 3,
    grid: parseArt(LEVEL_3_ART),
  },
  {
    id: 4,
    name: 'Christmas Tree',
    cols: 32,
    rows: 32,
    slotCount: 4,
    grid: parseArt(LEVEL_4_ART),
  },
];

/**
 * Generates 1 magnet per active color (no capacity limit) ordered by bottom-up
 * simulation so the level is solvable with `level.slotCount` Active Slots.
 */
export function generateExactMagnetQueue(level: LevelConfig): {
  queue: MagnetData[];
  totalsByColor: Record<BeadColor, number>;
} {
  const totalsByColor = createColorRecord(0);

  for (let c = 0; c < level.cols; c++) {
    for (let r = 0; r < level.rows; r++) {
      const color = level.grid[c][r];
      if (color) totalsByColor[color] += 1;
    }
  }

  const remainingColors = COLOR_ORDER.filter((c) => totalsByColor[c] > 0);
  const simGrid: Array<Array<BeadColor | null>> = level.grid.map((col) => [...col]);
  const simParked: BeadColor[] = [];

  const getSimLowestRow = (g: Array<Array<BeadColor | null>>, col: number): number => {
    for (let r = 0; r < level.rows; r++) {
      if (g[col][r] !== null) return r;
    }
    return -1;
  };

  const countRemainingInGrid = (g: Array<Array<BeadColor | null>>, color: BeadColor): number => {
    let count = 0;
    for (let c = 0; c < level.cols; c++) {
      for (let r = 0; r < level.rows; r++) {
        if (g[c][r] === color) count += 1;
      }
    }
    return count;
  };

  const applySweepUnlimited = (
    g: Array<Array<BeadColor | null>>,
    color: BeadColor
  ): number => {
    let pulled = 0;
    while (true) {
      let pulledThisPass = 0;
      for (let c = 0; c < level.cols; c++) {
        const r = getSimLowestRow(g, c);
        if (r !== -1 && g[c][r] === color) {
          g[c][r] = null;
          pulled += 1;
          pulledThisPass += 1;
        }
      }
      if (pulledThisPass === 0) break;
    }
    return pulled;
  };

  const drainParked = (): void => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = simParked.length - 1; i >= 0; i--) {
        const pc = simParked[i];
        const pulled = applySweepUnlimited(simGrid, pc);
        if (pulled > 0) changed = true;
        if (countRemainingInGrid(simGrid, pc) === 0) {
          simParked.splice(i, 1);
          changed = true;
        }
      }
    }
  };

  const queue: MagnetData[] = [];
  let nextId = 1;

  while (remainingColors.length > 0) {
    let bestIdx = 0;
    let bestScore = -1;

    for (let i = 0; i < remainingColors.length; i++) {
      const color = remainingColors[i];
      const clone = simGrid.map((col) => [...col]);
      const pulled = applySweepUnlimited(clone, color);
      const clearsAll = countRemainingInGrid(clone, color) === 0;
      const score = (clearsAll ? 10000 : 0) + pulled;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const [bestColor] = remainingColors.splice(bestIdx, 1);
    queue.push({
      id: nextId++,
      colorId: bestColor,
      state: 'queued',
      slotIndex: null,
      railCol: 0,
      direction: 1,
      recoil: 0,
      flashMs: 0,
      completeProgress: 0,
    });

    applySweepUnlimited(simGrid, bestColor);
    if (countRemainingInGrid(simGrid, bestColor) > 0) {
      simParked.push(bestColor);
    }
    drainParked();
  }

  return { queue, totalsByColor };
}
