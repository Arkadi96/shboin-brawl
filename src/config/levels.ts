import type { CellSpec, LevelConfig, LevelDifficulty, MagnetData } from '../game/types';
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
      const ch = line[col];
      if (ch === 'X') {
        grid[col][row] = { kind: 'crate' };
        continue;
      }
      const color = CHAR_MAP[ch] ?? null;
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

// Level 10: 28x28 Christmas Tree (7 colors, clean Chapter 1 Boss | 3 slots)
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

// Level 11: 16x16 Anchor (Easy Wooden Crate Intro: 4 colors + 4 Crates | 2 slots)
const ANCHOR_ART = [
  '................',
  '......YYYY......',
  '.....YY..YY.....',
  '......YYYY......',
  '.......BB.......',
  '...BBBBBBBBBB...',
  '...BBTTTTTTBB...',
  '.......BB.......',
  '..OO...BB...OO..',
  '..OOB..BB..BOO..',
  '...OBBBBBBBBO...',
  '....XBBBBBBX....',
  '.....BBBBBB.....',
  '.....XBBBBX.....',
  '.......BB.......',
  '................',
];

// Level 12: 22x22 Owl (5 colors + Wooden Crates | 2 slots)
const OWL_ART = [
  '......................',
  '....OO..........OO....',
  '....OOO..OOOO..OOO....',
  '.....OOOOOOOOOOOO.....',
  '....OOOYYOOOOYYOOO....',
  '....OOYKKYOOYKKYOO....',
  '....OOOYYOOOOYYOOO....',
  '.....OOOOOYYOOOOO.....',
  '.....OOOOOYYOOOOO.....',
  '....OOOOPPPPPPOOOO....',
  '....OOOPPPPPPPPOOO....',
  '....OOOPPYPPYPPPOO....',
  '....OOOPPPPPPPPOOO....',
  '.....OOOPPPPPPOOO.....',
  '.....XOOOOPPPPOOX.....',
  '......OOOOOOOOOO......',
  '.......YY....YY.......',
  '..GGGGGGGGGGGGGGGGGG..',
  '...GGXGGGGGGGGGGXGG...',
  '......................',
  '......................',
  '......................',
];

// Level 13: 22x22 Lighthouse (5 colors + Wooden Crates | 2 slots)
const LIGHTHOUSE_ART = [
  '......................',
  '..........RR..........',
  '.........RRRR.........',
  '........RRRRRR........',
  '........YYYYYY........',
  '.......YYTTTTYY.......',
  '........YYYYYY........',
  '........OOOOOO........',
  '........RRRRRR........',
  '........OOOOOO........',
  '.......RRRRRRRR.......',
  '.......OOOOOOOO.......',
  '.......RRRTTTRR.......',
  '......OOOOOOXOOO......',
  '......RRRRRRRRRR......',
  '.....XOOOOOOOOOOX.....',
  '.....RRRRRRRRRRRR.....',
  '..BBBBBBBBBBBBBBBBBB..',
  '.BBTTBBBBTTBBBBTTBBBB.',
  '..BBBBBBBBBBBBBBBBBB..',
  '......................',
  '......................',
];

// Level 14: 22x22 Cupcake (5 colors, no crates | 2 slots)
const CUPCAKE_ART = [
  '......................',
  '..........RR..........',
  '.........RRRR.........',
  '..........RR..........',
  '.......KKKKKKKK.......',
  '.....KKKKYKKKKKKK.....',
  '....KKKKKKPPPPKKKK....',
  '...KKYKKPPPPPPPPKKK...',
  '...KKKKPPPPYYPPPPKK...',
  '....KKPPPPPPPPPPKK....',
  '....KKKKKKKKKKKKKK....',
  '.....OOOOOOOOOOOO.....',
  '.....OOYOOOOOOYOO.....',
  '.....OOOOOOOOOOOO.....',
  '......OOYOOOOYOO......',
  '......OOOOOOOOOO......',
  '......OOYOOOOYOO......',
  '.......OOOOOOOO.......',
  '.......OOOOOOOO.......',
  '......................',
  '......................',
  '......................',
];

// Level 15: 24x24 Knight Shield (5 colors + Wooden Crates | 2 slots)
const SHIELD_ART = [
  '........................',
  '......YYYYYYYYYYYY......',
  '....YYYYBBBBBBBBYYYY....',
  '...YYYBBBBBBBBBBBBYYY...',
  '...YYBBBBBYYYYBBBBBBY...',
  '...YYBBBBYYYYYYBBBBBY...',
  '...YYBBBBBBBBBBBBBBBY...',
  '...YYRRRRRYYYYBBBBBBY...',
  '...YYRRRRRRRRRBBBBBBY...',
  '...YYRRRRRRRRRBBBBBBY...',
  '....YRRRRRPPPPRRRRRY....',
  '....YRRRRPPPPPPPPPYY....',
  '.....YRRRPPPPPPPRRY.....',
  '.....XYTTTTTTTTTTYX.....',
  '......YTTTTTTTTTTY......',
  '......XYBBBBBBBBYX......',
  '.......YYBBBBBBYY.......',
  '........YYBBBBYY........',
  '.........YYBBYY.........',
  '..........YYYY..........',
  '...........YY...........',
  '........................',
  '........................',
  '........................',
];

// Level 16: 24x24 Desert Cactus (5 colors, no crates | 2 slots)
const CACTUS_ART = [
  '........................',
  '..........KKKK..........',
  '.........KKYYKK.........',
  '..........GGGG..........',
  '.........GGGGGG.........',
  '...KK....GGTTGG....KK...',
  '..GGGG...GGGGGG...GGGG..',
  '..GGGG...GGTTGG...GGGG..',
  '..GGTG...GGGGGG...GTGG..',
  '..GGGGGGGGGGGGGGGGGGGG..',
  '...GGGGGGGGTTGGGGGGGG...',
  '....GGGGGGGGGGGGGGGG....',
  '.........GGGGGG.........',
  '.........GGTTGG.........',
  '.........GGGGGG.........',
  '......OOOOOOOOOOOO......',
  '.....OOOOOOOOOOOOOO.....',
  '.....OOYYYYYYYYYYOO.....',
  '......OOOOOOOOOOOO......',
  '......OOOOOOOOOOOO......',
  '.......OOOOOOOOOO.......',
  '.......OOOOOOOOOO.......',
  '........................',
  '........................',
];

// Level 17: 26x26 Royal Crown (6 colors + Wooden Crates | 3 slots)
const CROWN_ART = [
  '..........................',
  '............YY............',
  '.....YY....YYYY....YY.....',
  '....YYYY...YOOY...YYYY....',
  '.....YY....YYYY....YY.....',
  '....PPPP....YY....PPPP....',
  '...PPPPPP..PPPP..PPPPPP...',
  '...PPYYPP.PPPPPP.PPYYPP...',
  '..YYYYYYYYYYYYYYYYYYYYYY..',
  '..YYOOYYRRYYBBYYGGYYOOYY..',
  '..YYYYYYRRYYBBYYGGYYYYYY..',
  '..YYOOOOYYYYYYYYYYYYOOYY..',
  '...YYYYYYYYYYYYYYYYYYYY...',
  '...YYXYYYYRRYYGGYYYYXYY...',
  '...YYYYYYYYYYYYYYYYYYYY...',
  '....YYOOOOYYYYYYOOOOYY....',
  '....YYYYYYYYYYYYYYYYYY....',
  '....XYYYYYYYYYYYYYYYYX....',
  '.....OOOOOOOOOOOOOOOO.....',
  '.....OOYYOOYYOOYYOOYY.....',
  '......OOOOOOOOOOOOOO......',
  '..........................',
  '..........................',
  '..........................',
  '..........................',
  '..........................',
];

// Level 18: 26x26 Hot Air Balloon (6 colors, no crates | 3 slots)
const BALLOON_ART = [
  '..........................',
  '.........RRRRRRRR.........',
  '.......RRRRYYYYRRRR.......',
  '.....RRRYYYYYYYYYYRRR.....',
  '....RRRYYTTTTTTTTYYRRR....',
  '...RRRYYTTPPPPPPTTYYRRR...',
  '...RRYYTTPPPPPPPPTTYYRR...',
  '...RRYYTTPPYYYYPPTTYYRR...',
  '...RRYYTTPPPPPPPPTTYYRR...',
  '...RRRYYTTPPPPPPTTYYRRR...',
  '....RRRYYTTTTTTTTYYRRR....',
  '.....RRRYYYYYYYYYYRRR.....',
  '......RRRRRYYYYRRRRR......',
  '.......BBBBBBBBBBBB.......',
  '........BBBBBBBBBB........',
  '.........BB....BB.........',
  '.........OO....OO.........',
  '........OOOOOOOOOO........',
  '........OOYYYYYYOO........',
  '........OOOOOOOOOO........',
  '.........OOOOOOOO.........',
  '..........................',
  '..........................',
  '..........................',
  '..........................',
  '..........................',
];

// Level 19: 28x28 Octopus (6 colors + Wooden Crates | 3 slots)
const OCTOPUS_ART = [
  '............................',
  '.........PPPPPPPPPP.........',
  '.......PPPPPPPPPPPPPP.......',
  '......PPPPKKPPPPKKPPPP......',
  '.....PPPPPPPPPPPPPPPPPP.....',
  '.....PPPPYYPPPPPPYYPPPP.....',
  '....PPPPYBBYPPPPYBBYPPPP....',
  '....PPPPPPPPPPPPPPPPPPPP....',
  '.....PPPPPPKKKKKKPPPPPP.....',
  '......PPPPPPPPPPPPPPPP......',
  '.....PPPPPPPPPPPPPPPPPP.....',
  '....PPPKKPPPPPPPPPPKKPPP....',
  '...PPPKKPP..PPPP..PPKKPPP...',
  '..PPPPPP....PPPP....PPPPPP..',
  '..PPP..PP..PPPPPP..PP..PPP..',
  '..PP...PP..PP..PP..PP...PP..',
  '..PPX..PP..PP..PP..PP..XPP..',
  '...PP..PP..PP..PP..PP..PP...',
  '...TT..TT..PP..PP..TT..TT...',
  '..TTTT....XPP..PPX....TTTT..',
  '...TT......OO..OO......TT...',
  '..........OOOOOOOO..........',
  '............................',
  '............................',
  '............................',
  '............................',
  '............................',
  '............................',
];

// Level 20: 30x30 Grand Castle (7 colors + Wooden Crates | 3 slots - Chapter 2 Boss)
const CASTLE_ART = [
  '..............................',
  '....RR..................RR....',
  '....RRR......RR........RRR....',
  '....BB.......RRR.......BB.....',
  '...BBBB......BB.......BBBB....',
  '..BBBBBB....BBBB.....BBBBBB...',
  '..TTTTTT...BBBBBB....TTTTTT...',
  '..TTTTTT...TTTTTT....TTTTTT...',
  '..TTYYTT...TTYYTT....TTYYTT...',
  '..TTTTTT...TTTTTT....TTTTTT...',
  '..TTTTTTPPPTTTTTTPPPPTTTTTT...',
  '..TTTTTTTTTTTTTTTTTTTTTTTTT...',
  '..TTBTTTTTTYYTTYYTTTTTTBTTT...',
  '..TTTTTTTTTTTTTTTTTTTTTTTTT...',
  '..TTTTTPPPTTTTTTTTTPPPTTTTT...',
  '..TTTTTTTTTTOOOOTTTTTTTTTTT...',
  '..TTXTTTTTTOOOOOOTTTTTTXTTT...',
  '..TTTTTTTTTOOOOOOTTTTTTTTTT...',
  '..TTTTTTTTTOOYOOOTTTTTTTTTT...',
  '..TTXTTTTTTOOOOOOTTTTTTXTTT...',
  '..TTTTTTTTTOOOOOOTTTTTTTTTT...',
  '.GGGGGGGGGGXOOOOXGGGGGGGGGGG..',
  '.GGGGGGGGGGGGGGGGGGGGGGGGGGG..',
  '..GGGGGGGGGGGGGGGGGGGGGGGGG...',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '..............................',
];

interface LevelBlueprint {
  name: string;
  cols: number;
  rows: number;
  slotCount: number;
  garageCols: number;
  difficulty: LevelDifficulty;
  featureTag?: string;
  tutorialId?: string;
  tutorialTitle?: string;
  tutorialHint?: string;
  art: string[];
}

const BLUEPRINTS: LevelBlueprint[] = [
  { name: 'Strawberry', cols: 14, rows: 14, slotCount: 1, garageCols: 2, difficulty: 'easy', art: STRAWBERRY_ART },
  { name: 'Heart', cols: 14, rows: 14, slotCount: 2, garageCols: 2, difficulty: 'easy', art: HEART_ART },
  { name: 'Sunflower', cols: 16, rows: 16, slotCount: 1, garageCols: 3, difficulty: 'hard', art: SUNFLOWER_ART },
  { name: 'Tropical Fish', cols: 16, rows: 16, slotCount: 1, garageCols: 3, difficulty: 'hard', art: FISH_ART },
  { name: 'Rocket', cols: 18, rows: 18, slotCount: 2, garageCols: 3, difficulty: 'medium', art: ROCKET_ART },
  { name: 'Mushroom House', cols: 18, rows: 18, slotCount: 2, garageCols: 4, difficulty: 'easy', art: MUSHROOM_HOUSE_ART },
  { name: 'Butterfly', cols: 20, rows: 20, slotCount: 2, garageCols: 4, difficulty: 'hard', art: BUTTERFLY_ART },
  { name: 'Sailboat', cols: 20, rows: 20, slotCount: 2, garageCols: 4, difficulty: 'medium', art: SAILBOAT_ART },
  { name: 'Holiday Bell', cols: 22, rows: 22, slotCount: 2, garageCols: 5, difficulty: 'hard', art: HOLIDAY_BELL_ART },
  { name: 'Christmas Tree', cols: 28, rows: 28, slotCount: 3, garageCols: 5, difficulty: 'expert', art: CHRISTMAS_TREE_ART },
  {
    name: 'Anchor',
    cols: 16,
    rows: 16,
    slotCount: 2,
    garageCols: 3,
    difficulty: 'easy',
    featureTag: '📦 Wood Crates',
    tutorialId: 'crate',
    tutorialTitle: 'WOODEN CRATES',
    tutorialHint: 'Wooden Crates block their column! Pull an adjacent bead to shatter them. Tap the highlighted magnet first!',
    art: ANCHOR_ART,
  },
  { name: 'Owl', cols: 22, rows: 22, slotCount: 2, garageCols: 4, difficulty: 'medium', featureTag: '📦 Wood Crates', art: OWL_ART },
  { name: 'Lighthouse', cols: 22, rows: 22, slotCount: 2, garageCols: 4, difficulty: 'hard', featureTag: '📦 Wood Crates', art: LIGHTHOUSE_ART },
  { name: 'Cupcake', cols: 22, rows: 22, slotCount: 2, garageCols: 4, difficulty: 'easy', art: CUPCAKE_ART },
  { name: 'Knight Shield', cols: 24, rows: 24, slotCount: 2, garageCols: 5, difficulty: 'hard', featureTag: '📦 Wood Crates', art: SHIELD_ART },
  { name: 'Desert Cactus', cols: 24, rows: 24, slotCount: 2, garageCols: 4, difficulty: 'medium', art: CACTUS_ART },
  { name: 'Royal Crown', cols: 26, rows: 26, slotCount: 3, garageCols: 5, difficulty: 'hard', featureTag: '📦 Wood Crates', art: CROWN_ART },
  { name: 'Hot Air Balloon', cols: 26, rows: 26, slotCount: 3, garageCols: 5, difficulty: 'medium', art: BALLOON_ART },
  { name: 'Octopus', cols: 28, rows: 28, slotCount: 3, garageCols: 5, difficulty: 'hard', featureTag: '📦 Wood Crates', art: OCTOPUS_ART },
  { name: 'Grand Castle', cols: 30, rows: 30, slotCount: 3, garageCols: 5, difficulty: 'expert', featureTag: '📦 Wood Crates', art: CASTLE_ART },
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

  const hasCrateFallback = bp.featureTag === '📦 Wood Crates' && !bp.tutorialId;
  return {
    id,
    name: bp.name,
    cols: bp.cols,
    rows: bp.rows,
    splitSize,
    slotCount: bp.slotCount,
    garageCols: bp.garageCols,
    colorCount: seenColors.size,
    difficulty: bp.difficulty,
    featureTag: bp.featureTag,
    tutorialId: bp.tutorialId ?? (hasCrateFallback ? 'crate' : undefined),
    tutorialTitle: bp.tutorialTitle ?? (hasCrateFallback ? 'WOODEN CRATES' : undefined),
    tutorialHint:
      bp.tutorialHint ??
      (hasCrateFallback
        ? 'Wooden Crates block their column! Pull an adjacent bead to shatter them. Tap the highlighted magnet first!'
        : undefined),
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
  const chunkIndexByColor: Record<BeadColor, number> = createColorRecord(0);
  const lastCapByColor: Record<BeadColor, number> = createColorRecord(0);
  const simGrid: Array<Array<CellSpec | null>> = level.grid.map((col) =>
    col.map((cell) => (cell ? { ...cell } : null))
  );

  const MULTIPLIERS = [1.28, 0.82, 1.12, 0.74, 1.18, 0.88];

  const variedCap = (color: BeadColor, rem: number): number => {
    const mult = MULTIPLIERS[chunkIndexByColor[color] % MULTIPLIERS.length];
    const target = Math.max(6, Math.round(level.splitSize * mult));
    let cap = Math.min(rem, target);
    if (cap === lastCapByColor[color] && rem > cap + 2) {
      cap = Math.min(rem, cap + 3);
    }
    if (rem > cap && rem - cap < 6) {
      cap = rem <= Math.round(level.splitSize * 1.45) ? rem : Math.ceil(rem * 0.58);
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
        const nb = g[nc][nr];
        if (nb && nb.kind === 'crate') {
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
          g[c][r] = null;
          shatterAdjacentCrates(g, c, r);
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

  const queue: MagnetData[] = [];
  let nextId = 1;

  while (true) {
    const unallocatedColors = COLOR_ORDER.filter((c) => remainingByColor[c] > 0);
    if (unallocatedColors.length === 0) break;

    const isEndGame = unallocatedColors.length <= 2;
    let bestColor: BeadColor = unallocatedColors[0];
    let bestClearsAll = false;
    let bestReachable = -1;

    for (const color of unallocatedColors) {
      const fullReachable = dryRunPull(color, remainingByColor[color]);
      const clearsAll = fullReachable > 0 && fullReachable === remainingByColor[color];
      if (
        (clearsAll && !bestClearsAll) ||
        (clearsAll === bestClearsAll && fullReachable > bestReachable)
      ) {
        bestColor = color;
        bestClearsAll = clearsAll;
        bestReachable = fullReachable;
      }
    }

    const targetLayer = bestReachable > 0 ? bestReachable : remainingByColor[bestColor];

    if (isEndGame || targetLayer <= Math.round(level.splitSize * 1.45)) {
      remainingByColor[bestColor] -= targetLayer;
      chunkIndexByColor[bestColor] += 1;
      lastCapByColor[bestColor] = targetLayer;
      queue.push({
        id: nextId++,
        colorId: bestColor,
        maxCapacity: targetLayer,
        currentCount: 0,
        state: 'queued',
        slotIndex: null,
        railCol: 0,
        direction: 1,
        recoil: 0,
        flashMs: 0,
        completeProgress: 0,
      });
    } else {
      let remLayer = targetLayer;
      while (remLayer > 0) {
        const cap = variedCap(bestColor, remLayer);
        remLayer -= cap;
        remainingByColor[bestColor] -= cap;
        chunkIndexByColor[bestColor] += 1;
        lastCapByColor[bestColor] = cap;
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
      }
    }

    applySweepLimited(simGrid, bestColor, targetLayer);
  }

  return { queue, totalsByColor };
}
