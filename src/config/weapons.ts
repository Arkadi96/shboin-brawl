import type { WeaponId } from '../game/types';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  shortName: string;
  speed: number;
  gravityScale: number;
  baseDamage: number;
  headshotBonus: number;
  ammo: number; // Infinity for unlimited
  pellets: number;
  spreadRad: number;
  knockback: number;
  radius: number;
  color: string;
  // Explosive / thrown / incendiary properties
  isExplosive: boolean;
  isIncendiary?: boolean;
  isSticky: boolean;
  restitution: number;
  fuseMs: number;
  blastRadius: number;
  blockDamage: number;
  fogRevealRadius: number;
}

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  arbalet: {
    id: 'arbalet',
    name: 'Arbalet',
    shortName: 'Arbalet',
    speed: 22,
    gravityScale: 0.65,
    baseDamage: 24,
    headshotBonus: 1.8,
    ammo: Infinity,
    pellets: 1,
    spreadRad: 0,
    knockback: 0.04,
    radius: 5,
    color: '#e2b76b',
    isExplosive: false,
    isSticky: false,
    restitution: 0.1,
    fuseMs: 0,
    blastRadius: 0,
    blockDamage: 18,
    fogRevealRadius: 85,
  },
  gun: {
    id: 'gun',
    name: 'Pistol',
    shortName: 'Gun',
    speed: 32,
    gravityScale: 0.15,
    baseDamage: 18,
    headshotBonus: 1.5,
    ammo: Infinity,
    pellets: 1,
    spreadRad: 0,
    knockback: 0.03,
    radius: 4,
    color: '#ffd166',
    isExplosive: false,
    isSticky: false,
    restitution: 0.1,
    fuseMs: 0,
    blastRadius: 0,
    blockDamage: 14,
    fogRevealRadius: 75,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    shortName: 'Shotgun',
    speed: 25,
    gravityScale: 0.25,
    baseDamage: 9,
    headshotBonus: 1.35,
    ammo: 4,
    pellets: 5,
    spreadRad: 0.2,
    knockback: 0.065,
    radius: 3.5,
    color: '#ff9f1c',
    isExplosive: false,
    isSticky: false,
    restitution: 0.1,
    fuseMs: 0,
    blastRadius: 0,
    blockDamage: 11,
    fogRevealRadius: 70,
  },
  f1: {
    id: 'f1',
    name: 'F1 Grenade',
    shortName: 'F1',
    speed: 19,
    gravityScale: 0.85,
    baseDamage: 38,
    headshotBonus: 1.0,
    ammo: 3,
    pellets: 1,
    spreadRad: 0,
    knockback: 0.14,
    radius: 8,
    color: '#5a8f49',
    isExplosive: true,
    isSticky: false,
    restitution: 0.55,
    fuseMs: 2200,
    blastRadius: 135,
    blockDamage: 65,
    fogRevealRadius: 185,
  },
  c4: {
    id: 'c4',
    name: 'C4 Charge',
    shortName: 'C4',
    speed: 16,
    gravityScale: 0.9,
    baseDamage: 48,
    headshotBonus: 1.0,
    ammo: 2,
    pellets: 1,
    spreadRad: 0,
    knockback: 0.18,
    radius: 9,
    color: '#e63946',
    isExplosive: true,
    isSticky: true,
    restitution: 0.05,
    fuseMs: 1500,
    blastRadius: 165,
    blockDamage: 110,
    fogRevealRadius: 220,
  },
  molotov: {
    id: 'molotov',
    name: 'Molotov',
    shortName: 'Molotov',
    speed: 18,
    gravityScale: 0.85,
    baseDamage: 18,
    headshotBonus: 1.0,
    ammo: 3,
    pellets: 1,
    spreadRad: 0,
    knockback: 0.05,
    radius: 7,
    color: '#f97316',
    isExplosive: false,
    isIncendiary: true,
    isSticky: false,
    restitution: 0.05,
    fuseMs: 0,
    blastRadius: 115,
    blockDamage: 24,
    fogRevealRadius: 165,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['arbalet', 'gun', 'shotgun', 'f1', 'c4', 'molotov'];
