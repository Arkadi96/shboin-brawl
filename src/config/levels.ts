import type { MagnetData } from '../game/types';
import type { LevelConfig } from '../game/types';
import { COLOR_ORDER, type BeadColor } from './palette';

const CHAR_MAP: Record<string, BeadColor | null> = {
  '.': null,
  R: 'red',
  B: 'blue',
  Y: 'yellow',
  T: 'teal',
  P: 'purple',
  G: 'green',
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

// Level 1: 12x12 Pixel Heart (Red, Yellow, Teal)
const LEVEL_1_ART = [
  'TTTTTTTTTTTT',
  'TTTRRTTTTRRT',
  'TTRRRRTRRRRT',
  'TRRRRRRRRRRT',
  'TRRYRRRRRYRT',
  'TRRRRRRRRRRT',
  'TTRRRRRRRRRT',
  'TTTRRRRRRRTT',
  'TTTTRRRRRTTT',
  'TTTTTRRRTTTT',
  'TTTTTTRTTTTT',
  'YYYYYYYYYYYY',
];

// Level 2: 14x14 Sunny Smiley (Yellow, Blue, Red)
const LEVEL_2_ART = [
  'BBBBBBBBBBBBBB',
  'BBBYYYYYYYYBBB',
  'BBYYYYYYYYYYBB',
  'BYYYYYYYYYYYYB',
  'BYYBYYYYYYBYYB',
  'BYYBYYYYYYBYYB',
  'BYYYYYYYYYYYYB',
  'BYYYYYYYYYYYYB',
  'BYYRYYYYYYRYYB',
  'BYYYRYYYYRYYYB',
  'BYYYYRRRRYYYYB',
  'BBYYYYYYYYYYBB',
  'BBBYYYYYYYYBBB',
  'RRRRRRRRRRRRRR',
];

// Level 3: 16x16 Prism Star (Red, Blue, Yellow, Teal)
const LEVEL_3_ART = [
  'BBBBBBBYYBBBBBBB',
  'BBBBBBYYYYBBBBBB',
  'BBBBBYYYYYYBBBBB',
  'RRRRRYYYYYYRRRRR',
  'TRRRRYYYYYYRRRRT',
  'TTRRRYYYYYYRRRTT',
  'TTTRRYYYYYYRRTTT',
  'TTTTRYYYYYYRTTTT',
  'TTTTYYYYYYYYTTTT',
  'TTTYYYYYYYYYYTTT',
  'TTYYYYBBBBYYYYTT',
  'TYYYYBBBBBBYYYYT',
  'YYYYBBBBBBBBYYYY',
  'TTTBBBBBBBBBBTTT',
  'TTBBBBBBBBBBBBTT',
  'RRRRRRRRRRRRRRRR',
];

// Level 4: 32x32 Castle Sunset (6 colors, high density)
const LEVEL_4_ART = [
  'PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP',
  'PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP',
  'PPPPPYYYYPPPPPPPPPPPPPPPPPPPPPPP',
  'PPPPYYYYYYPPPPPPPPPPPPPPPPPPPPPP',
  'PPPPYYYYYYPPPPPPPPPTTTTTPPPPPPPP',
  'PPPPPYYYYPPPPTTTTTTTPPPPPPPTTTTT',
  'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'TTTTTRRTTTTTTTTTTTTTTTTTTRRTTTTT',
  'TTTTRRRRTTTTTTTTTTTTTTTTRRRRTTTT',
  'TTTRRRRRRTTTTTTTTTTTTTTRRRRRRTTT',
  'TTBBBBBBBBTTTTTTTTTTTTBBBBBBBBTT',
  'TTBBYBBYBBTTBBTBBTBBTTBBYBBYBBTT',
  'TTBBBBBBBBBBBBBBBBBBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBBRRRRBBBBBBBBBBBBTT',
  'TTBBYBBYBBBBBBRRRRBBBBBBYBBYBBTT',
  'TTBBBBBBBBBBBBRRRRBBBBBBBBBBBBTT',
  'TTBBBBBBBBBBRRRRRRRRBBBBBBBBBBTT',
  'TTBBBBBBBBBBBBBBBBBBBBBBBBBBBBTT',
  'TTBBYBBYBBBBBBYYYYBBBBBBYBBYBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'TTBBBBBBBBBBBYYYYYYBBBBBBBBBBBTT',
  'GGGGGGGGGGGGGYYYYYYGGGGGGGGGGGGG',
  'GGGGGGGGGGGGYYYYYYYYGGGGGGGGGGGG',
  'GGRRGGGGGGGGYYYYYYYYGGGGGGGGRRGG',
  'GGRRRGGGGGGGYYYYYYYYGGGGGGGRRRGG',
  'GGGGGGGGGGGGYYYYYYYYGGGGGGGGGGGG',
  'GGGGGRRGGGGGYYYYYYYYGGGGGRRGGGGG',
  'GGGGGGGGGGGGYYYYYYYYGGGGGGGGGGGG',
];

export const LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Pixel Heart',
    cols: 12,
    rows: 12,
    splitSize: 24,
    slotCount: 4,
    grid: parseArt(LEVEL_1_ART),
  },
  {
    id: 2,
    name: 'Sunny Smiley',
    cols: 14,
    rows: 14,
    splitSize: 28,
    slotCount: 4,
    grid: parseArt(LEVEL_2_ART),
  },
  {
    id: 3,
    name: 'Prism Star',
    cols: 16,
    rows: 16,
    splitSize: 32,
    slotCount: 3,
    grid: parseArt(LEVEL_3_ART),
  },
  {
    id: 4,
    name: 'Castle Sunset',
    cols: 32,
    rows: 32,
    splitSize: 40,
    slotCount: 4,
    grid: parseArt(LEVEL_4_ART),
  },
];

/**
 * Splits each color's exact bead total into manageable magnets so the sum
 * of magnet capacities per color equals the exact bead count on the grid.
 */
export function generateExactMagnetQueue(level: LevelConfig): {
  queue: MagnetData[];
  totalsByColor: Record<BeadColor, number>;
} {
  const totalsByColor: Record<BeadColor, number> = {
    red: 0,
    blue: 0,
    yellow: 0,
    teal: 0,
    purple: 0,
    green: 0,
  };

  for (let c = 0; c < level.cols; c++) {
    for (let r = 0; r < level.rows; r++) {
      const color = level.grid[c][r];
      if (color) totalsByColor[color] += 1;
    }
  }

  // Track which colors appear in the lowest rows so front of queue is always playable
  const bottomColors = new Set<BeadColor>();
  for (let c = 0; c < level.cols; c++) {
    const b = level.grid[c][0];
    if (b) bottomColors.add(b);
  }

  const buckets: Record<BeadColor, number[]> = {
    red: [],
    blue: [],
    yellow: [],
    teal: [],
    purple: [],
    green: [],
  };

  for (const color of COLOR_ORDER) {
    let rem = totalsByColor[color];
    while (rem > 0) {
      let cap = Math.min(rem, level.splitSize);
      // Avoid tiny 1..3 remainder magnets by balancing the last two chunks
      if (rem > level.splitSize && rem - level.splitSize < 8) {
        cap = Math.ceil(rem / 2);
      }
      buckets[color].push(cap);
      rem -= cap;
    }
  }

  // Simulate bottom-up sweeping so the generated queue is always solvable
  const simGrid: Array<Array<BeadColor | null>> = level.grid.map((col) => [...col]);
  const simParked: Array<{ color: BeadColor; remaining: number }> = [];

  const getSimLowestRow = (g: Array<Array<BeadColor | null>>, col: number): number => {
    for (let r = 0; r < level.rows; r++) {
      if (g[col][r] !== null) return r;
    }
    return -1;
  };

  const applySweep = (
    g: Array<Array<BeadColor | null>>,
    color: BeadColor,
    cap: number
  ): number => {
    let pulled = 0;
    while (pulled < cap) {
      let pulledThisPass = 0;
      for (let c = 0; c < level.cols && pulled < cap; c++) {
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

  const dryRunPull = (color: BeadColor, cap: number): number => {
    const clone = simGrid.map((col) => [...col]);
    return applySweep(clone, color, cap);
  };

  const drainParked = (): void => {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = simParked.length - 1; i >= 0; i--) {
        const pm = simParked[i];
        const pulled = applySweep(simGrid, pm.color, pm.remaining);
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

  while (COLOR_ORDER.some((c) => buckets[c].length > 0)) {
    let bestColor: BeadColor | null = null;
    let bestCompletes = false;
    let bestPulled = -1;

    for (const color of COLOR_ORDER) {
      if (buckets[color].length === 0) continue;
      const cap = buckets[color][0];
      const pulled = dryRunPull(color, cap);
      const completes = pulled >= cap;

      if (
        bestColor === null ||
        (completes && !bestCompletes) ||
        (completes === bestCompletes && pulled > bestPulled)
      ) {
        bestColor = color;
        bestCompletes = completes;
        bestPulled = pulled;
      }
    }

    if (bestColor === null) break;

    const cap = buckets[bestColor].shift()!;
    queue.push({
      id: nextId++,
      colorId: bestColor,
      maxCapacity: cap,
      currentCount: 0,
      state: 'queued',
      slotIndex: null,
      railCol: 0,
      direction: 1,
      recoil: 0,
      flashMs: 0,
      completeProgress: 0,
    });

    const actual = applySweep(simGrid, bestColor, cap);
    if (actual < cap) {
      simParked.push({ color: bestColor, remaining: cap - actual });
    }
    drainParked();
  }

  return { queue, totalsByColor };
}
