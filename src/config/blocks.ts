import type { BlockType } from '../game/types';

export interface StickConfig {
  id: BlockType;
  name: string;
  minLength: number;
  maxLength: number;
  defaultLength: number;
  thickness: number;
  hp: number;
  cost: number;
  color: string;
  borderColor: string;
  density: number;
}

export const BLOCKS: Record<BlockType, StickConfig> = {
  wood: {
    id: 'wood',
    name: 'Wood Stick',
    minLength: 48,
    maxLength: 130,
    defaultLength: 105,
    thickness: 12,
    hp: 55,
    cost: 0,
    color: '#b67c43',
    borderColor: '#6b4226',
    density: 0.0025,
  },
};

export const BLOCK_ORDER: BlockType[] = ['wood'];
