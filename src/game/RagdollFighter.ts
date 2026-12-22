import Matter from 'matter-js';
import { BODY_PART_MULTIPLIERS, FIGHTER_MAX_HP, GROUND_Y } from '../config/constants';
import type { BodyPart, FighterMeta, Side, WeaponId } from './types';

export class RagdollFighter {
  public readonly side: Side;
  public hp: number = FIGHTER_MAX_HP;
  public readonly maxHp: number = FIGHTER_MAX_HP;
  public damageDealt = 0;

  public readonly head: Matter.Body;
  public readonly torso: Matter.Body;
  public readonly leftArm: Matter.Body;
  public readonly rightArm: Matter.Body;
  public readonly leftLeg: Matter.Body;
  public readonly rightLeg: Matter.Body;
  public readonly parts: Matter.Body[];
  public readonly constraints: Matter.Constraint[];
  public readonly composite: Matter.Composite;

  public aimAngle: number;
  public hitFlashMs = 0;
  private walkCycle = 0;
  private lastJumpTime = 0;

  constructor(side: Side, spawnX: number) {
    this.side = side;
    this.aimAngle = side === 'player' ? -0.25 : Math.PI + 0.25;

    const group = side === 'player' ? -1 : -2;
    const baseY = GROUND_Y - 72;

    const partOpts = (part: BodyPart, density: number, friction = 0.6): Matter.IBodyDefinition => ({
      collisionFilter: { group },
      density,
      friction,
      frictionAir: 0.03,
      restitution: 0.15,
      plugin: {
        fighter: { side, part } satisfies FighterMeta,
      },
    });

    this.head = Matter.Bodies.circle(spawnX, baseY - 34, 13, partOpts('head', 0.002));
    this.torso = Matter.Bodies.rectangle(spawnX, baseY, 20, 38, partOpts('torso', 0.004));
    this.leftArm = Matter.Bodies.rectangle(spawnX - 13, baseY - 2, 8, 28, partOpts('limb', 0.0015));
    this.rightArm = Matter.Bodies.rectangle(spawnX + 13, baseY - 2, 8, 28, partOpts('limb', 0.0015));
    this.leftLeg = Matter.Bodies.rectangle(spawnX - 6, baseY + 34, 9, 32, partOpts('limb', 0.0025, 0.9));
    this.rightLeg = Matter.Bodies.rectangle(spawnX + 6, baseY + 34, 9, 32, partOpts('limb', 0.0025, 0.9));

    this.parts = [
      this.head,
      this.torso,
      this.leftArm,
      this.rightArm,
      this.leftLeg,
      this.rightLeg,
    ];

    const joint = (
      bodyA: Matter.Body,
      pointA: Matter.Vector,
      bodyB: Matter.Body,
      pointB: Matter.Vector,
      stiffness = 0.75
    ): Matter.Constraint =>
      Matter.Constraint.create({
        bodyA,
        pointA,
        bodyB,
        pointB,
        length: 0,
        stiffness,
        damping: 0.25,
      });

    this.constraints = [
      joint(this.torso, { x: 0, y: -20 }, this.head, { x: 0, y: 12 }, 0.85),
      joint(this.torso, { x: -10, y: -14 }, this.leftArm, { x: 0, y: -12 }, 0.65),
      joint(this.torso, { x: 10, y: -14 }, this.rightArm, { x: 0, y: -12 }, 0.65),
      joint(this.torso, { x: -6, y: 18 }, this.leftLeg, { x: 0, y: -14 }, 0.8),
      joint(this.torso, { x: 6, y: 18 }, this.rightLeg, { x: 0, y: -14 }, 0.8),
    ];

    this.composite = Matter.Composite.create({
      bodies: this.parts,
      constraints: this.constraints,
    });
  }

  public get isAlive(): boolean {
    return this.hp > 0;
  }

  public get x(): number {
    return this.torso.position.x;
  }

  public get y(): number {
    return this.torso.position.y;
  }

  public getWeaponOrigin(): { x: number; y: number } {
    const dirX = Math.cos(this.aimAngle);
    const dirY = Math.sin(this.aimAngle);
    return {
      x: this.torso.position.x + dirX * 26,
      y: this.torso.position.y - 10 + dirY * 26,
    };
  }

  public setAimAngle(angle: number): void {
    this.aimAngle = angle;
  }

  public move(dir: -1 | 1): void {
    if (!this.isAlive) return;
    this.walkCycle += 0.35;
    Matter.Body.setVelocity(this.torso, {
      x: dir * 3.1,
      y: this.torso.velocity.y,
    });
    // Slight leg swing for lively walking feel
    const swing = Math.sin(this.walkCycle) * 0.0025;
    Matter.Body.applyForce(this.leftLeg, this.leftLeg.position, { x: dir * 0.001 + swing, y: 0 });
    Matter.Body.applyForce(this.rightLeg, this.rightLeg.position, { x: dir * 0.001 - swing, y: 0 });
  }

  public jump(): boolean {
    if (!this.isAlive) return false;
    const now = performance.now();
    if (now - this.lastJumpTime < 650) return false;
    // Allow jump if close to ground or resting on a block (low vertical speed)
    if (Math.abs(this.torso.velocity.y) > 2.2) return false;

    this.lastJumpTime = now;
    Matter.Body.setVelocity(this.torso, {
      x: this.torso.velocity.x,
      y: -8.5,
    });
    return true;
  }

  public applyHit(part: BodyPart, baseDamage: number, impulse: Matter.Vector): number {
    const mult = BODY_PART_MULTIPLIERS[part];
    const finalDamage = Math.max(1, Math.round(baseDamage * mult));
    this.hp = Math.max(0, this.hp - finalDamage);
    this.hitFlashMs = 180;

    const targetBody = part === 'head' ? this.head : this.torso;
    Matter.Body.applyForce(targetBody, targetBody.position, impulse);

    return finalDamage;
  }

  public update(dtMs: number): void {
    if (this.hitFlashMs > 0) {
      this.hitFlashMs = Math.max(0, this.hitFlashMs - dtMs);
    }

    if (!this.isAlive) {
      // Ragdoll collapses naturally when defeated
      return;
    }

    // Upright self-balancing controller
    const torsoAngle = this.torso.angle;
    Matter.Body.setAngularVelocity(
      this.torso,
      this.torso.angularVelocity * 0.72 - torsoAngle * 0.18
    );

    const headAngle = this.head.angle;
    Matter.Body.setAngularVelocity(
      this.head,
      this.head.angularVelocity * 0.7 - headAngle * 0.15
    );

    // Keep legs roughly upright beneath torso
    Matter.Body.setAngularVelocity(
      this.leftLeg,
      this.leftLeg.angularVelocity * 0.8 - this.leftLeg.angle * 0.08
    );
    Matter.Body.setAngularVelocity(
      this.rightLeg,
      this.rightLeg.angularVelocity * 0.8 - this.rightLeg.angle * 0.08
    );

    // Subtle upward posture support if legs are compressed
    const legAvgY = (this.leftLeg.position.y + this.rightLeg.position.y) * 0.5;
    const desiredTorsoY = legAvgY - 34;
    if (this.torso.position.y > desiredTorsoY + 3 && Math.abs(this.torso.velocity.y) < 3) {
      Matter.Body.applyForce(this.torso, this.torso.position, { x: 0, y: -0.0045 });
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    isAiming: boolean,
    selectedWeapon: WeaponId
  ): void {
    const isPlayer = this.side === 'player';
    const primary = this.hitFlashMs > 0 ? '#ffffff' : isPlayer ? '#3b82f6' : '#ef4444';
    const secondary = this.hitFlashMs > 0 ? '#ffe4e6' : isPlayer ? '#1d4ed8' : '#b91c1c';
    const skin = this.hitFlashMs > 0 ? '#ffffff' : '#f1c27d';
    const limbColor = this.hitFlashMs > 0 ? '#ffffff' : '#334155';

    const drawRectPart = (body: Matter.Body, w: number, h: number, color: string, radius = 4) => {
      ctx.save();
      ctx.translate(body.position.x, body.position.y);
      ctx.rotate(body.angle);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, radius);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    // Back limbs
    drawRectPart(this.leftLeg, 9, 32, limbColor, 4);
    drawRectPart(this.leftArm, 8, 28, secondary, 4);

    // Torso
    drawRectPart(this.torso, 20, 38, primary, 5);

    // Front leg
    drawRectPart(this.rightLeg, 9, 32, limbColor, 4);

    // Head
    ctx.save();
    ctx.translate(this.head.position.x, this.head.position.y);
    ctx.rotate(this.head.angle);
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Headband
    ctx.fillStyle = primary;
    ctx.fillRect(-12, -8, 24, 5);

    // Eye
    const eyeDir = isPlayer ? 1 : -1;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    if (this.isAlive) {
      ctx.arc(eyeDir * 5, -1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // X eye when knocked out
      ctx.lineWidth = 2;
      ctx.moveTo(eyeDir * 3, -3);
      ctx.lineTo(eyeDir * 7, 1);
      ctx.moveTo(eyeDir * 7, -3);
      ctx.lineTo(eyeDir * 3, 1);
      ctx.stroke();
    }
    ctx.restore();

    // Front arm + weapon silhouette when alive
    if (this.isAlive && isAiming) {
      ctx.save();
      ctx.translate(this.torso.position.x, this.torso.position.y - 10);
      ctx.rotate(this.aimAngle);
      // Aiming arm
      ctx.fillStyle = primary;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(0, -4, 24, 8, 4);
      ctx.fill();
      ctx.stroke();

      // Simple weapon silhouette
      ctx.fillStyle = selectedWeapon === 'c4' ? '#e63946' : selectedWeapon === 'f1' ? '#5a8f49' : '#cbd5e1';
      if (selectedWeapon === 'arbalet') {
        ctx.fillRect(18, -2, 16, 4);
        ctx.strokeStyle = '#e2b76b';
        ctx.beginPath();
        ctx.arc(28, 0, 9, -1.1, 1.1);
        ctx.stroke();
      } else if (selectedWeapon === 'gun' || selectedWeapon === 'shotgun') {
        const len = selectedWeapon === 'shotgun' ? 22 : 14;
        ctx.fillRect(18, -3, len, 5);
      } else {
        ctx.beginPath();
        ctx.arc(25, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      drawRectPart(this.rightArm, 8, 28, primary, 4);
    }
  }
}
