import type { BlockType } from '../game/types';

export interface BlockConfig {
  id: BlockType;
  name: string;
  width: number;
  height: number;
  hp: number;
  cost: number;
  color: string;
  borderColor: string;
  density: number;
}

export const BLOCKS: Record<BlockType, BlockConfig> = {
  wood: {
    id: 'wood',
    name: 'Wood',
    width: 60,
    height: 45,
    hp: 45,
    cost: 10,
    color: '#b67c43',
    borderColor: '#7a4f26',
    density: 0.0022,
  },
  sandbag: {
    id: 'sandbag',
    name: 'Sandbag',
    width: 55,
    height: 35,
    hp: 70,
    cost: 15,
    color: '#a99870',
    borderColor: '#6f6246',
    density: 0.004,
  },
  stone: {
    id: 'stone',
    name: 'Stone',
    width: 60,
    height: 55,
    hp: 120,
    cost: 25,
    color: '#7d858c',
    borderColor: '#4c5258',
    density: 0.006,
  },
};

export const BLOCK_ORDER: BlockType[] = ['wood', 'sandbag', 'stone'];
