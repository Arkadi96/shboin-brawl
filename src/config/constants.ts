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

export const PREP_DURATION_SEC = 60;
export const PREP_BUDGET = 150;
export const TURN_BUDGET_BONUS = 25;

export const MAX_PREP_STICKS = 10;
export const MAX_PREP_WHEELS = 4;
export const MAX_PREP_ENGINES = 3;

export const DEFAULT_TURN_DURATION_SEC = 20;
export const FIGHTER_MAX_HP = 100;

export const TURN_INTRO_DELAY_MS = 950;
export const POST_ACTION_DELAY_MS = 1400;
export const KO_DELAY_MS = 2200;

export const STARTING_COINS = 250;
export const WIN_REWARD_COINS = 100;
export const LOSS_PENALTY_COINS = 40;

export const BODY_PART_MULTIPLIERS = {
  head: 1.75,
  torso: 1.0,
  limb: 0.7,
} as const;

export const FOG_START_X = 1150;
export const FOG_CELL_SIZE = 40;
export const PROJECTILE_FOG_REVEAL_RADIUS = 65;
export const MAX_FLIGHT_DURATION_MS = 6500;
