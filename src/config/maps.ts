import { AI_ZONE, GROUND_Y, PLAYER_ZONE, WORLD_WIDTH } from './constants';

export interface MapLakeSpec {
  minX: number;
  maxX: number;
  surfaceY: number;
}

export interface MapDefinition {
  id: string;
  name: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  celestial: 'sun' | 'sunset' | 'moon';
  remoteColor: string;
  midColor: string;
  closeColor: string;
  terrainTopColor: string;
  terrainBottomColor: string;
  grassColor: string;
  waterFill: string;
  waterSurface: string;
  birdColor: string;
  treeStyle: 'mixed' | 'palm' | 'pine';
  initialLakes: MapLakeSpec[];
  sampleHeight: (x: number) => number;
}

function clampSpawnHeight(x: number, rawY: number, targetY: number): number {
  const dp = Math.abs(x - PLAYER_ZONE.spawnX);
  if (dp < 150) {
    const b = 1 - dp / 150;
    rawY = rawY * (1 - b * 0.82) + targetY * (b * 0.82);
  }
  const da = Math.abs(x - AI_ZONE.spawnX);
  if (da < 150) {
    const b = 1 - da / 150;
    rawY = rawY * (1 - b * 0.82) + targetY * (b * 0.82);
  }
  return Math.max(575, Math.min(880, rawY));
}

export const MAPS: MapDefinition[] = [
  {
    id: 'green_valley',
    name: 'Emerald Valley',
    skyTop: '#0c2d48',
    skyMid: '#1e5f74',
    skyBottom: '#74b49b',
    celestial: 'sun',
    remoteColor: '#1e3a5f',
    midColor: '#1d4d4f',
    closeColor: '#1f3b2c',
    terrainTopColor: '#365836',
    terrainBottomColor: '#1a271c',
    grassColor: '#639a48',
    waterFill: 'rgba(14, 165, 233, 0.56)',
    waterSurface: 'rgba(186, 230, 253, 0.8)',
    birdColor: '#f1f5f9',
    treeStyle: 'mixed',
    initialLakes: [{ minX: 1050, maxX: 1350, surfaceY: 735 }],
    sampleHeight: (x: number) => {
      let y = GROUND_Y - 62 + Math.sin(x * 0.0032) * 34 + Math.cos(x * 0.0075) * 16;
      const d = Math.abs(x - 1200);
      if (d < 150) y += Math.cos((d / 150) * (Math.PI / 2)) * 150;
      return clampSpawnHeight(x, y, 695);
    },
  },
  {
    id: 'sunset_canyon',
    name: 'Crimson Canyon',
    skyTop: '#2b1055',
    skyMid: '#b83b5e',
    skyBottom: '#f08a5d',
    celestial: 'sunset',
    remoteColor: '#4c1d4b',
    midColor: '#6a2c3e',
    closeColor: '#431f24',
    terrainTopColor: '#8d493a',
    terrainBottomColor: '#3c1e19',
    grassColor: '#c87d4b',
    waterFill: 'rgba(20, 184, 166, 0.54)',
    waterSurface: 'rgba(153, 246, 228, 0.78)',
    birdColor: '#27141c',
    treeStyle: 'palm',
    initialLakes: [{ minX: 840, maxX: 1060, surfaceY: 742 }],
    sampleHeight: (x: number) => {
      // Terraced canyon mesas + oasis basin
      let y =
        GROUND_Y -
        75 +
        Math.sin(x * 0.0025 + 1.1) * 42 +
        Math.sin(x * 0.009) * 14;
      // Central rocky ridge
      const dr = Math.abs(x - 1440);
      if (dr < 170) y -= Math.cos((dr / 170) * (Math.PI / 2)) * 68;
      // Canyon oasis lake
      const dl = Math.abs(x - 950);
      if (dl < 110) y += Math.cos((dl / 110) * (Math.PI / 2)) * 142;
      return clampSpawnHeight(x, y, 688);
    },
  },
  {
    id: 'midnight_ruins',
    name: 'Frostbite Ruins',
    skyTop: '#060b19',
    skyMid: '#111d3a',
    skyBottom: '#23395d',
    celestial: 'moon',
    remoteColor: '#162447',
    midColor: '#1b2d4f',
    closeColor: '#111e33',
    terrainTopColor: '#475569',
    terrainBottomColor: '#1e293b',
    grassColor: '#94a3b8',
    waterFill: 'rgba(56, 189, 248, 0.52)',
    waterSurface: 'rgba(224, 242, 254, 0.8)',
    birdColor: '#cbd5e1',
    treeStyle: 'pine',
    initialLakes: [
      { minX: 670, maxX: 860, surfaceY: 738 },
      { minX: 1520, maxX: 1710, surfaceY: 738 },
    ],
    sampleHeight: (x: number) => {
      let y = GROUND_Y - 68 + Math.cos(x * 0.0038) * 38 + Math.sin(x * 0.011) * 15;
      const d1 = Math.abs(x - 765);
      if (d1 < 95) y += Math.cos((d1 / 95) * (Math.PI / 2)) * 138;
      const d2 = Math.abs(x - 1615);
      if (d2 < 95) y += Math.cos((d2 / 95) * (Math.PI / 2)) * 138;
      return clampSpawnHeight(x, y, 690);
    },
  },
];

export function renderParallaxBackground(
  ctx: CanvasRenderingContext2D,
  map: MapDefinition,
  cameraX: number,
  viewWidth: number,
  viewHeight: number
): void {
  // 1. Sky gradient (base backdrop)
  const sky = ctx.createLinearGradient(0, 0, 0, viewHeight);
  sky.addColorStop(0, map.skyTop);
  sky.addColorStop(0.58, map.skyMid);
  sky.addColorStop(1, map.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  // Celestial body (remote parallax 0.06)
  ctx.save();
  const celX = viewWidth * 0.78 - (cameraX - WORLD_WIDTH / 2) * 0.06;
  const celY = viewHeight * 0.2;
  if (map.celestial === 'moon') {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.shadowColor = '#93c5fd';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(celX, celY, 28, 0, Math.PI * 2);
    ctx.fill();
  } else if (map.celestial === 'sunset') {
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.arc(celX, celY + 35, 36, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 26;
    ctx.beginPath();
    ctx.arc(celX, celY, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Layer 1 (Remote): Distant peaks/mesas (parallax 0.12)
  drawParallaxRidge(ctx, viewWidth, viewHeight, cameraX * 0.12, map.remoteColor, 0.62, 72, 0.0045, 0);

  // Layer 2 (Middle): Mid-distance hills/ridges (parallax 0.35)
  drawParallaxRidge(ctx, viewWidth, viewHeight, cameraX * 0.35, map.midColor, 0.72, 52, 0.007, 1.7);

  // Layer 3 (Close): Near-ground silhouettes (parallax 0.65)
  drawParallaxRidge(ctx, viewWidth, viewHeight, cameraX * 0.65, map.closeColor, 0.82, 34, 0.011, 3.1);
}

function drawParallaxRidge(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  scrollX: number,
  color: string,
  baseFracY: number,
  amp: number,
  freq: number,
  phase: number
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, viewHeight);
  const step = 28;
  for (let sx = 0; sx <= viewWidth + step; sx += step) {
    const wx = sx + scrollX;
    const h =
      viewHeight * baseFracY -
      Math.abs(Math.sin(wx * freq + phase)) * amp -
      Math.cos(wx * freq * 1.9 + phase) * (amp * 0.35);
    ctx.lineTo(sx, h);
  }
  ctx.lineTo(viewWidth, viewHeight);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
