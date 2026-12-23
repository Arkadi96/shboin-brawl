import { AI_ZONE } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import type { Arena } from './Arena';
import type { RagdollFighter } from './RagdollFighter';
import type { WeaponId } from './types';

export interface AIDecision {
  type: 'ATTACK' | 'REINFORCE';
  moveTargetX: number | null;
  weaponId?: WeaponId;
}

export class AIController {
  private ammo: Record<WeaponId, number> = {
    arbalet: Infinity,
    gun: Infinity,
    shotgun: WEAPONS.shotgun.ammo,
    f1: WEAPONS.f1.ammo,
    c4: WEAPONS.c4.ammo,
  };

  public reset(): void {
    this.ammo = {
      arbalet: Infinity,
      gun: Infinity,
      shotgun: WEAPONS.shotgun.ammo,
      f1: WEAPONS.f1.ammo,
      c4: WEAPONS.c4.ammo,
    };
  }

  public consumeAmmo(weaponId: WeaponId): void {
    if (Number.isFinite(this.ammo[weaponId])) {
      this.ammo[weaponId] = Math.max(0, this.ammo[weaponId] - 1);
    }
  }

  public planTurn(
    ai: RagdollFighter,
    player: RagdollFighter,
    arena: Arena,
    _turnNumber: number
  ): AIDecision {
    let moveTargetX: number | null = null;
    if (Math.random() < 0.7) {
      const offset = (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 140);
      moveTargetX = Math.max(AI_ZONE.minX + 60, Math.min(AI_ZONE.maxX - 60, ai.x + offset));
    }

    const aiBlocks = arena.blocks.filter((b) => b.side === 'ai');
    if (aiBlocks.length < 4 && Math.random() < 0.2) {
      const reinforceX = Math.max(AI_ZONE.minX + 40, ai.x - 95);
      const reinforceY = arena.getTerrainHeight(reinforceX) - 28;
      const fighterBodies = [...ai.parts, ...player.parts];
      if (arena.canPlaceBlock('ai', reinforceX, reinforceY, 'stone', fighterBodies)) {
        arena.placeBlock('ai', reinforceX, reinforceY, 'stone');
        return { type: 'REINFORCE', moveTargetX };
      }
    }

    const dist = Math.abs((moveTargetX ?? ai.x) - player.x);
    let weaponId: WeaponId = 'arbalet';
    const roll = Math.random();
    if (this.ammo.f1 > 0 && roll < 0.25) {
      weaponId = 'f1';
    } else if (this.ammo.c4 > 0 && roll < 0.4 && dist < 1300) {
      weaponId = 'c4';
    } else if (this.ammo.shotgun > 0 && dist < 750 && roll < 0.65) {
      weaponId = 'shotgun';
    } else if (roll < 0.74) {
      weaponId = 'gun';
    }

    return {
      type: 'ATTACK',
      moveTargetX,
      weaponId,
    };
  }

  public computeShot(
    fromX: number,
    fromY: number,
    player: RagdollFighter,
    arena: Arena,
    turnNumber: number,
    preferredWeapon: WeaponId = 'arbalet'
  ): { weaponId: WeaponId; angle: number; power: number } {
    let weaponId = preferredWeapon;
    let best = this.solveBallistics(fromX, fromY, player, arena, weaponId);

    // If a flat gun shot is blocked by terrain hills, switch to an arcing weapon
    if (best.blocked && weaponId === 'gun') {
      weaponId = this.ammo.f1 > 0 && Math.random() < 0.4 ? 'f1' : 'arbalet';
      best = this.solveBallistics(fromX, fromY, player, arena, weaponId);
    }

    const maxSpread = Math.max(0.022, 0.065 - turnNumber * 0.004);
    const angle = best.angle + (Math.random() - 0.5) * maxSpread;

    return { weaponId, angle, power: best.power };
  }

  private solveBallistics(
    fromX: number,
    fromY: number,
    player: RagdollFighter,
    arena: Arena,
    weaponId: WeaponId
  ): { angle: number; power: number; blocked: boolean } {
    const cfg = WEAPONS[weaponId];
    const originX = fromX - 24;
    const originY = fromY - 10;
    const airDrag = cfg.id === 'gun' ? 0.998 : 0.995;
    const gravity = 0.2778 * cfg.gravityScale;

    let bestAngle = Math.PI + 0.25;
    let bestPower = 0.85;
    let bestDist = Infinity;
    let bestBlocked = true;

    const powers = cfg.id === 'gun' ? [0.95, 0.82] : [0.96, 0.84, 0.7];
    // Sweep angles pointing left (from PI - 0.1 to PI + 1.15)
    for (const power of powers) {
      const speed = cfg.speed * power;
      for (let elev = 0.02; elev <= 1.15; elev += 0.05) {
        const angle = Math.PI + elev;
        let vx = Math.cos(angle) * speed;
        let vy = Math.sin(angle) * speed;
        let px = originX;
        let py = originY;
        let minTargetDist = Infinity;
        let hitTerrain = false;

        for (let step = 0; step < 155; step++) {
          vy += gravity;
          vx *= airDrag;
          vy *= airDrag;
          px += vx;
          py += vy;

          const d = Math.hypot(px - player.x, py - player.y);
          if (d < minTargetDist) minTargetDist = d;

          if (d < 26) {
            hitTerrain = false;
            break;
          }

          if (step > 4 && py >= arena.getTerrainHeight(px) - 4) {
            hitTerrain = true;
            break;
          }
          if (px < 0 || py > 920) break;
        }

        const score = minTargetDist + (hitTerrain && minTargetDist > 45 ? 180 : 0);
        if (score < bestDist) {
          bestDist = score;
          bestAngle = angle;
          bestPower = power;
          bestBlocked = hitTerrain && minTargetDist > 55;
        }
      }
    }

    return { angle: bestAngle, power: bestPower, blocked: bestBlocked };
  }
}
