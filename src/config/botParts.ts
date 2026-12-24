export type BotPartType =
  | 'frame'
  | 'wheel'
  | 'tank_tread'
  | 'engine'
  | 'saw'
  | 'drill'
  | 'chainsaw'
  | 'gas'
  | 'bomb';

export const BOT_PART_ORDER: BotPartType[] = [
  'frame',
  'wheel',
  'tank_tread',
  'engine',
  'saw',
  'drill',
  'chainsaw',
  'gas',
  'bomb',
];

export const PART_LIMITS: Record<BotPartType, number> = {
  frame: 8,
  wheel: 4,
  tank_tread: 2,
  engine: 3,
  saw: 2,
  drill: 2,
  chainsaw: 2,
  gas: 1,
  bomb: 1,
};

export interface PartTierSpec {
  tier: number; // 1..5
  name: string;
  reqLevel: number;
  cost: number;
  hp: number;
  damage: number; // saw DPS, gas tick, or bomb blast; 0 for structural
  power: number; // thrust or wheel grip
  color: string;
  accent: string;
}

export interface PartDefinition {
  type: BotPartType;
  label: string;
  icon: string;
  description: string;
  tiers: PartTierSpec[];
}

export const PART_CATALOG: Record<BotPartType, PartDefinition> = {
  frame: {
    type: 'frame',
    label: 'Frame',
    icon: '🪵',
    description: 'Structural beams holding your bot together.',
    tiers: [
      { tier: 1, name: 'Plastic Bar', reqLevel: 1, cost: 0, hp: 35, damage: 0, power: 1, color: '#38bdf8', accent: '#0284c7' },
      { tier: 2, name: 'Wood Stick', reqLevel: 1, cost: 60, hp: 55, damage: 0, power: 1, color: '#b67c43', accent: '#6b4226' },
      { tier: 3, name: 'Stone Slab', reqLevel: 2, cost: 120, hp: 85, damage: 0, power: 1, color: '#94a3b8', accent: '#475569' },
      { tier: 4, name: 'Iron Girder', reqLevel: 3, cost: 210, hp: 125, damage: 0, power: 1, color: '#64748b', accent: '#1e293b' },
      { tier: 5, name: 'Titanium Alloy', reqLevel: 5, cost: 340, hp: 175, damage: 0, power: 1, color: '#e2e8f0', accent: '#3b82f6' },
    ],
  },
  wheel: {
    type: 'wheel',
    label: 'Wheels',
    icon: '⚙️',
    description: 'Drives your bot across hills and craters.',
    tiers: [
      { tier: 1, name: 'Rubber Wheel', reqLevel: 1, cost: 0, hp: 40, damage: 0, power: 1.0, color: '#334155', accent: '#94a3b8' },
      { tier: 2, name: 'Off-Road Tire', reqLevel: 1, cost: 70, hp: 60, damage: 0, power: 1.25, color: '#1e293b', accent: '#f59e0b' },
      { tier: 3, name: 'Spiked Wheel', reqLevel: 2, cost: 140, hp: 85, damage: 4, power: 1.45, color: '#3f3f46', accent: '#e2e8f0' },
      { tier: 4, name: 'Chained Zombie', reqLevel: 4, cost: 240, hp: 120, damage: 8, power: 1.65, color: '#27272a', accent: '#dc2626' },
      { tier: 5, name: 'Cyberpunk Neon', reqLevel: 6, cost: 380, hp: 165, damage: 12, power: 2.0, color: '#0f172a', accent: '#06b6d4' },
    ],
  },
  tank_tread: {
    type: 'tank_tread',
    label: 'Tank Treads',
    icon: '⛓️',
    description: 'Armored chain tracks with heavy grip & climbing power.',
    tiers: [
      { tier: 1, name: 'Scrap Tracks', reqLevel: 1, cost: 90, hp: 70, damage: 0, power: 1.15, color: '#334155', accent: '#94a3b8' },
      { tier: 2, name: 'Steel Treads', reqLevel: 2, cost: 160, hp: 100, damage: 3, power: 1.4, color: '#475569', accent: '#e2e8f0' },
      { tier: 3, name: 'Spiked Chains', reqLevel: 3, cost: 250, hp: 135, damage: 6, power: 1.65, color: '#27272a', accent: '#f59e0b' },
      { tier: 4, name: 'Armored Crawler', reqLevel: 5, cost: 370, hp: 180, damage: 10, power: 1.95, color: '#1e293b', accent: '#dc2626' },
      { tier: 5, name: 'Cyber Tank Treads', reqLevel: 7, cost: 520, hp: 240, damage: 15, power: 2.3, color: '#0f172a', accent: '#06b6d4' },
    ],
  },
  engine: {
    type: 'engine',
    label: 'Engine',
    icon: '🚀',
    description: 'Boosts speed and ramming force.',
    tiers: [
      { tier: 1, name: 'Scrap Booster', reqLevel: 1, cost: 80, hp: 35, damage: 0, power: 1.0, color: '#64748b', accent: '#f97316' },
      { tier: 2, name: 'Twin Jet', reqLevel: 2, cost: 140, hp: 50, damage: 0, power: 1.35, color: '#475569', accent: '#fb923c' },
      { tier: 3, name: 'Nitro Core', reqLevel: 3, cost: 220, hp: 70, damage: 0, power: 1.7, color: '#1d4ed8', accent: '#fde047' },
      { tier: 4, name: 'Plasma Drive', reqLevel: 4, cost: 320, hp: 95, damage: 0, power: 2.1, color: '#7e22ce', accent: '#38bdf8' },
      { tier: 5, name: 'Quantum Thruster', reqLevel: 6, cost: 460, hp: 130, damage: 0, power: 2.6, color: '#0f172a', accent: '#22d3ee' },
    ],
  },
  saw: {
    type: 'saw',
    label: 'Star Saw',
    icon: '✴️',
    description: 'Spinning star-blade that slices bots & enemies.',
    tiers: [
      { tier: 1, name: 'Tin Saw', reqLevel: 1, cost: 110, hp: 40, damage: 10, power: 1, color: '#94a3b8', accent: '#cbd5e1' },
      { tier: 2, name: 'Steel Star', reqLevel: 2, cost: 180, hp: 55, damage: 15, power: 1, color: '#cbd5e1', accent: '#f8fafc' },
      { tier: 3, name: 'Buzz Shredder', reqLevel: 3, cost: 270, hp: 75, damage: 21, power: 1, color: '#f59e0b', accent: '#fef08a' },
      { tier: 4, name: 'Sawtooth Grinder', reqLevel: 5, cost: 390, hp: 100, damage: 28, power: 1, color: '#dc2626', accent: '#fca5a5' },
      { tier: 5, name: 'Laser Star-Blade', reqLevel: 7, cost: 540, hp: 130, damage: 38, power: 1, color: '#06b6d4', accent: '#a5f3fc' },
    ],
  },
  drill: {
    type: 'drill',
    label: 'Drill',
    icon: '🔩',
    description: 'Rotating auger that pierces enemies & carves terrain.',
    tiers: [
      { tier: 1, name: 'Hand Auger', reqLevel: 1, cost: 120, hp: 45, damage: 11, power: 1, color: '#64748b', accent: '#cbd5e1' },
      { tier: 2, name: 'Steel Drill', reqLevel: 2, cost: 195, hp: 65, damage: 16, power: 1, color: '#475569', accent: '#f8fafc' },
      { tier: 3, name: 'Mining Bore', reqLevel: 4, cost: 290, hp: 90, damage: 22, power: 1, color: '#d97706', accent: '#fde047' },
      { tier: 4, name: 'Diamond Drill', reqLevel: 6, cost: 420, hp: 120, damage: 30, power: 1, color: '#38bdf8', accent: '#e0f2fe' },
      { tier: 5, name: 'Plasma Auger', reqLevel: 8, cost: 580, hp: 155, damage: 40, power: 1, color: '#a855f7', accent: '#f0abfc' },
    ],
  },
  chainsaw: {
    type: 'chainsaw',
    label: 'Chainsaw',
    icon: '🪚',
    description: 'High-speed toothed bar that shreds armor & limbs.',
    tiers: [
      { tier: 1, name: 'Rusty Saw', reqLevel: 2, cost: 150, hp: 40, damage: 13, power: 1, color: '#78350f', accent: '#d6d3d1' },
      { tier: 2, name: 'Logger Chain', reqLevel: 3, cost: 230, hp: 58, damage: 19, power: 1, color: '#dc2626', accent: '#f8fafc' },
      { tier: 3, name: 'Ripper Blade', reqLevel: 4, cost: 330, hp: 80, damage: 26, power: 1, color: '#ea580c', accent: '#fef08a' },
      { tier: 4, name: 'Doom Chainsaw', reqLevel: 6, cost: 460, hp: 110, damage: 35, power: 1, color: '#991b1b', accent: '#fca5a5' },
      { tier: 5, name: 'Plasma Chainsaw', reqLevel: 8, cost: 620, hp: 145, damage: 46, power: 1, color: '#06b6d4', accent: '#67e8f9' },
    ],
  },
  gas: {
    type: 'gas',
    label: 'Toxic Gas',
    icon: '☠️',
    description: 'Releases suffocating gas cloud near enemies.',
    tiers: [
      { tier: 1, name: 'Smoke Vial', reqLevel: 2, cost: 180, hp: 35, damage: 8, power: 1, color: '#65a30d', accent: '#bef264' },
      { tier: 2, name: 'Acid Mist', reqLevel: 3, cost: 260, hp: 50, damage: 12, power: 1, color: '#4d7c0f', accent: '#a3e635' },
      { tier: 3, name: 'Bio-Toxin', reqLevel: 4, cost: 360, hp: 65, damage: 16, power: 1, color: '#16a34a', accent: '#86efac' },
      { tier: 4, name: 'Venom Cloud', reqLevel: 6, cost: 480, hp: 85, damage: 22, power: 1, color: '#7e22ce', accent: '#4ade80' },
      { tier: 5, name: 'Plague Core', reqLevel: 8, cost: 650, hp: 110, damage: 30, power: 1, color: '#059669', accent: '#fde047' },
    ],
  },
  bomb: {
    type: 'bomb',
    label: 'Bomb Core',
    icon: '💣',
    description: 'Arms a ticking fuse near enemies for a huge blast.',
    tiers: [
      { tier: 1, name: 'Firecracker', reqLevel: 3, cost: 260, hp: 30, damage: 26, power: 1, color: '#ef4444', accent: '#fde047' },
      { tier: 2, name: 'Dynamite', reqLevel: 4, cost: 360, hp: 40, damage: 35, power: 1, color: '#dc2626', accent: '#fb923c' },
      { tier: 3, name: 'C4 Pack', reqLevel: 5, cost: 480, hp: 55, damage: 46, power: 1, color: '#b91c1c', accent: '#fef08a' },
      { tier: 4, name: 'Mega Charge', reqLevel: 7, cost: 640, hp: 70, damage: 58, power: 1, color: '#991b1b', accent: '#38bdf8' },
      { tier: 5, name: 'Nuke Core', reqLevel: 9, cost: 850, hp: 90, damage: 75, power: 1, color: '#facc15', accent: '#ef4444' },
    ],
  },
};

export interface BlueprintPart {
  type: BotPartType;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angleDeg?: number;
}

export interface BotBlueprint {
  id: string;
  name: string;
  parts: BlueprintPart[];
}

export const STARTER_BLUEPRINTS: BotBlueprint[] = [
  { id: 'bot_1', name: 'Bot 1', parts: [] },
  { id: 'bot_2', name: 'Bot 2', parts: [] },
  { id: 'bot_3', name: 'Bot 3', parts: [] },
];

export const AI_BOT_BLUEPRINTS: BotBlueprint[] = [
  {
    id: 'ai_scout',
    name: 'Iron Hound',
    parts: [
      { type: 'frame', x: -52, y: 0, x2: 52, y2: 0 },
      { type: 'frame', x: -36, y: 0, x2: 36, y2: -30 },
      { type: 'wheel', x: -38, y: 14 },
      { type: 'wheel', x: 38, y: 14 },
      { type: 'saw', x: 56, y: -4 },
    ],
  },
  {
    id: 'ai_gas',
    name: 'Smog Crawler',
    parts: [
      { type: 'frame', x: -56, y: 0, x2: 56, y2: 0 },
      { type: 'frame', x: -40, y: -28, x2: 40, y2: -28 },
      { type: 'frame', x: -40, y: 0, x2: -40, y2: -28 },
      { type: 'frame', x: 40, y: 0, x2: 40, y2: -28 },
      { type: 'wheel', x: -42, y: 14 },
      { type: 'wheel', x: 42, y: 14 },
      { type: 'engine', x: -50, y: -14, angleDeg: 0 },
      { type: 'gas', x: 10, y: -32 },
    ],
  },
  {
    id: 'ai_bomber',
    name: 'Doom Buggy',
    parts: [
      { type: 'frame', x: -54, y: 0, x2: 54, y2: 0 },
      { type: 'frame', x: -42, y: 0, x2: 0, y2: -36 },
      { type: 'frame', x: 0, y: -36, x2: 52, y2: 0 },
      { type: 'wheel', x: -42, y: 14 },
      { type: 'wheel', x: 42, y: 14 },
      { type: 'engine', x: -46, y: -12, angleDeg: 0 },
      { type: 'saw', x: 58, y: -2 },
      { type: 'bomb', x: 0, y: -18 },
    ],
  },
];

export interface BotStats {
  hp: number;
  damage: number;
  speed: number;
  partCount: number;
}

export function getPartTierSpec(type: BotPartType, tierLevel: number): PartTierSpec {
  const def = PART_CATALOG[type];
  const idx = Math.max(0, Math.min(def.tiers.length - 1, tierLevel - 1));
  return def.tiers[idx];
}

export function calculateBotStats(
  blueprint: BotBlueprint,
  upgrades: Record<BotPartType, number>
): BotStats {
  if (blueprint.parts.length === 0) {
    return { hp: 0, damage: 0, speed: 0, partCount: 0 };
  }
  let hp = 0;
  let damage = 0;
  let speed = 0;
  let wheelCount = 0;

  for (const p of blueprint.parts) {
    const tier = Math.max(1, upgrades[p.type] || 1);
    const spec = getPartTierSpec(p.type, tier);
    hp += spec.hp;
    damage += spec.damage;
    if (p.type === 'wheel' || p.type === 'tank_tread') {
      wheelCount += 1;
      speed += spec.power * (p.type === 'tank_tread' ? 28 : 22);
    } else if (p.type === 'engine') {
      speed += spec.power * 34;
    }
  }

  // Wheels are needed to move effectively; base chassis HP minimum 60
  if (wheelCount === 0) speed = Math.round(speed * 0.25);
  return {
    hp: Math.max(60, Math.round(hp)),
    damage: Math.round(damage),
    speed: Math.round(speed),
    partCount: blueprint.parts.length,
  };
}
