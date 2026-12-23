import { AI_ZONE } from '../config/constants';
import { WEAPONS } from '../config/weapons';
import type { Arena } from './Arena';
import type { RagdollFighter } from './RagdollFighter';
import type { WeaponId } from './types';

export interface AIDecision {
  type: 'ATTACK' | 'REINFORCE';
  moveTargetX: number | null;
  weaponId?: WeaponId;
  angle?: number;
  power?: number;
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
    turnNumber: number
  ): AIDecision {
    // 65% chance to reposition within AI_ZONE before acting
    let moveTargetX: number | null = null;
    if (Math.random() < 0.65) {
      const offset = (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 130);
      moveTargetX = Math.max(AI_ZONE.minX + 60, Math.min(AI_ZONE.maxX - 60, ai.x + offset));
    }

    // Occasional cover reinforcement if fort is damaged
    const aiBlocks = arena.blocks.filter((b) => b.side === 'ai');
    if (aiBlocks.length < 4 && Math.random() < 0.22) {
      const reinforceX = Math.max(AI_ZONE.minX + 40, ai.x - 95);
      const reinforceY = arena.getTerrainHeight(reinforceX) - 28;
      const fighterBodies = [...ai.parts, ...player.parts];
      if (arena.canPlaceBlock('ai', reinforceX, reinforceY, 'stone', fighterBodies)) {
        arena.placeBlock('ai', reinforceX, reinforceY, 'stone');
        return { type: 'REINFORCE', moveTargetX };
      }
    }

    // Attack calculation (using projected position if AI moves)
    const shootFromX = moveTargetX ?? ai.x;
    const shootFromY = arena.getTerrainHeight(shootFromX) - 72;
    const shot = this.computeShot(shootFromX, shootFromY, player, turnNumber);

    return {
      type: 'ATTACK',
      moveTargetX,
      ...shot,
    };
  }

  public computeShot(
    fromX: number,
    fromY: number,
    player: RagdollFighter,
    turnNumber: number
  ): { weaponId: WeaponId; angle: number; power: number } {
    const dist = Math.abs(fromX - player.x);
    let weaponId: WeaponId = 'arbalet';
    const roll = Math.random();
    if (this.ammo.f1 > 0 && roll < 0.25) {
      weaponId = 'f1';
    } else if (this.ammo.c4 > 0 && roll < 0.4 && dist < 1300) {
      weaponId = 'c4';
    } else if (this.ammo.shotgun > 0 && dist < 750 && roll < 0.65) {
      weaponId = 'shotgun';
    } else if (roll < 0.72) {
      weaponId = 'gun';
    }

    const cfg = WEAPONS[weaponId];
    const originX = fromX - 24;
    const originY = fromY - 10;
    const dx = player.x - originX;
    const dy = player.y - originY;

    const power = Math.min(0.98, Math.max(0.55, 0.72 + Math.abs(dx) / 3600));
    const speed = cfg.speed * power;
    const gravity = 0.278 * cfg.gravityScale;

    const estFrames = Math.abs(dx) / Math.max(6, speed * 0.82);
    const arcLift = 0.5 * gravity * estFrames * estFrames;
    const aimTargetY = dy - arcLift;

    const baseAngle = Math.atan2(aimTargetY, dx);
    const maxSpread = Math.max(0.035, 0.14 - turnNumber * 0.008);
    const angle = baseAngle + (Math.random() - 0.5) * maxSpread;

    return { weaponId, angle, power };
  }
}
