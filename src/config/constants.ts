export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 900;
export const GROUND_Y = 780;

export const PLAYER_ZONE = {
  minX: 140,
  maxX: 860,
  spawnX: 460,
} as const;

export const AI_ZONE = {
  minX: 1540,
  maxX: 2260,
  spawnX: 1940,
} as const;

export const PREP_DURATION_SEC = 45;
export const PREP_BUDGET = 150;
export const REINFORCE_BUDGET_BONUS = 25;

export const MAX_TURNS = 12; // 6 turns per side
export const FIGHTER_MAX_HP = 100;
export const MOVE_STAMINA = 260;

export const BODY_PART_MULTIPLIERS = {
  head: 1.75,
  torso: 1.0,
  limb: 0.7,
} as const;

export const FOG_START_X = 1150;
export const FOG_CELL_SIZE = 40;
export const PROJECTILE_FOG_REVEAL_RADIUS = 65;
export const MAX_FLIGHT_DURATION_MS = 6500;
