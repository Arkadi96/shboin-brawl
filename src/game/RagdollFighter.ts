import Matter from 'matter-js';
import { BODY_PART_MULTIPLIERS, FIGHTER_MAX_HP } from '../config/constants';
import type { EquippedSkins } from './ProfileStore';
import type { BodyPart, FighterMeta, Particle, Side, WeaponId } from './types';

export type SeverablePart = 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

const STUMP_OFFSETS: Record<SeverablePart, { x: number; y: number }> = {
  head: { x: 0, y: -19 },
  leftArm: { x: -10, y: -12 },
  rightArm: { x: 10, y: -12 },
  leftLeg: { x: -6, y: 18 },
  rightLeg: { x: 6, y: 18 },
};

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
  public readonly composite: Matter.Composite;

  public readonly jointMap: Record<SeverablePart, Matter.Constraint | null>;
  public readonly severedParts = new Set<SeverablePart>();
  private bleedingStumps: SeverablePart[] = [];
  private bleedTimerMs = 0;

  public equippedSkins: EquippedSkins = {
    hat: null,
    accessory: null,
    outfit: null,
  };

  public aimAngle: number;
  public hitFlashMs = 0;
  public stunMs = 0;
  public inWater = false;
  public isFloatingInWater = false;

  private walkPhase = 0;
  private swimPhase = 0;
  private isMovingNow = false;
  private lastMoveDir: -1 | 1 = 1;
  private lastJumpTime = 0;
  private recoilMs = 0;
  private muzzleFlashMs = 0;

  constructor(side: Side, spawnX: number, spawnGroundY: number) {
    this.side = side;
    this.aimAngle = side === 'player' ? -0.25 : Math.PI + 0.25;

    const group = side === 'player' ? -1 : -2;
    const baseY = spawnGroundY - 72;

    const partOpts = (part: BodyPart, density: number, friction = 0.6): Matter.IBodyDefinition => ({
      collisionFilter: { group },
      density,
      friction,
      frictionAir: 0.03,
      restitution: 0.12,
      plugin: {
        fighter: { side, part } satisfies FighterMeta,
      },
    });

    this.head = Matter.Bodies.circle(spawnX, baseY - 34, 13, partOpts('head', 0.002));
    this.torso = Matter.Bodies.rectangle(spawnX, baseY, 20, 38, partOpts('torso', 0.004));
    this.leftArm = Matter.Bodies.rectangle(spawnX - 13, baseY - 2, 8, 28, partOpts('limb', 0.0015));
    this.rightArm = Matter.Bodies.rectangle(spawnX + 13, baseY - 2, 8, 28, partOpts('limb', 0.0015));
    this.leftLeg = Matter.Bodies.rectangle(spawnX - 6, baseY + 34, 9, 32, partOpts('limb', 0.0025, 1.0));
    this.rightLeg = Matter.Bodies.rectangle(spawnX + 6, baseY + 34, 9, 32, partOpts('limb', 0.0025, 1.0));
    this.leftLeg.frictionStatic = 2.5;
    this.rightLeg.frictionStatic = 2.5;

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

    this.jointMap = {
      head: joint(this.torso, { x: 0, y: -20 }, this.head, { x: 0, y: 12 }, 0.85),
      leftArm: joint(this.torso, { x: -10, y: -14 }, this.leftArm, { x: 0, y: -12 }, 0.65),
      rightArm: joint(this.torso, { x: 10, y: -14 }, this.rightArm, { x: 0, y: -12 }, 0.65),
      leftLeg: joint(this.torso, { x: -6, y: 18 }, this.leftLeg, { x: 0, y: -14 }, 0.8),
      rightLeg: joint(this.torso, { x: 6, y: 18 }, this.rightLeg, { x: 0, y: -14 }, 0.8),
    };

    const constraints = Object.values(this.jointMap).filter(
      (c): c is Matter.Constraint => c !== null
    );

    this.composite = Matter.Composite.create({
      bodies: this.parts,
      constraints,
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

  public getLimbByBody(body: Matter.Body): SeverablePart | null {
    if (body === this.head) return 'head';
    if (body === this.leftArm) return 'leftArm';
    if (body === this.rightArm) return 'rightArm';
    if (body === this.leftLeg) return 'leftLeg';
    if (body === this.rightLeg) return 'rightLeg';
    return null;
  }

  public getIntactLimbs(): SeverablePart[] {
    const limbs: SeverablePart[] = ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
    return limbs.filter((l) => !this.severedParts.has(l));
  }

  public severPart(part: SeverablePart, impulseVel: Matter.Vector): boolean {
    if (this.severedParts.has(part)) return false;
    // Head can ONLY be severed on the final killing shot (fatality)
    if (part === 'head' && this.isAlive) return false;

    const constraint = this.jointMap[part];
    if (constraint) {
      Matter.Composite.remove(this.composite, constraint, true);
      this.jointMap[part] = null;
    }

    this.severedParts.add(part);
    this.bleedingStumps.push(part);

    const body = this[part];
    const sepDir = part.startsWith('left') ? -1 : 1;
    Matter.Body.translate(body, { x: sepDir * 6, y: -5 });
    Matter.Body.setVelocity(body, {
      x: impulseVel.x * 1.6 + sepDir * 2.5,
      y: impulseVel.y * 1.2 - 5.5,
    });
    Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.75);
    return true;
  }

  public stopBleeding(): void {
    this.bleedingStumps = [];
  }

  public emitBloodParticles(dtMs: number): Particle[] {
    if (this.bleedingStumps.length === 0) return [];
    this.bleedTimerMs += dtMs;
    if (this.bleedTimerMs < 85) return [];
    this.bleedTimerMs = 0;

    const drops: Particle[] = [];
    const cos = Math.cos(this.torso.angle);
    const sin = Math.sin(this.torso.angle);

    for (const part of this.bleedingStumps) {
      const off = STUMP_OFFSETS[part];
      const wx = this.torso.position.x + off.x * cos - off.y * sin;
      const wy = this.torso.position.y + off.x * sin + off.y * cos;
      for (let i = 0; i < 2; i++) {
        drops.push({
          x: wx + (Math.random() - 0.5) * 4,
          y: wy + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 1.6,
          vy: -0.5 + Math.random() * 1.2,
          radius: 2 + Math.random() * 1.8,
          color: i === 0 ? '#dc2626' : '#991b1b',
          alpha: 0.95,
          lifeMs: 420 + Math.random() * 220,
          maxLifeMs: 640,
          gravity: 0.16,
        });
      }
    }
    return drops;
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

  public move(dir: -1 | 1, blockedOnGround = false): void {
    if (!this.isAlive) return;
    this.isMovingNow = true;
    this.lastMoveDir = dir;
    this.walkPhase += 0.38;

    const airborne = Math.abs(this.torso.velocity.y) >= 2.2;
    if (blockedOnGround && !airborne && !this.inWater) {
      // Blocked by steep slope or cover block: player must jump to get over
      Matter.Body.setVelocity(this.torso, {
        x: 0,
        y: this.torso.velocity.y,
      });
      return;
    }

    const speed = this.inWater ? 3.8 : 5.4;
    Matter.Body.setVelocity(this.torso, {
      x: dir * speed,
      y: this.torso.velocity.y,
    });

    const stride = Math.sin(this.walkPhase) * 0.45;
    if (!this.severedParts.has('leftLeg')) {
      Matter.Body.setAngularVelocity(this.leftLeg, (stride - this.leftLeg.angle) * 0.35);
    }
    if (!this.severedParts.has('rightLeg')) {
      Matter.Body.setAngularVelocity(this.rightLeg, (-stride - this.rightLeg.angle) * 0.35);
    }
    if (!this.severedParts.has('leftArm')) {
      Matter.Body.setAngularVelocity(this.leftArm, (-stride * 0.7 - this.leftArm.angle) * 0.25);
    }
  }

  public jump(terrainY?: number): boolean {
    if (!this.isAlive) return false;
    const now = performance.now();
    if (now - this.lastJumpTime < 550) return false;

    const legBottomY = this.getLowestFootY();
    const nearTerrain = terrainY !== undefined && legBottomY >= terrainY - 12;
    const lowVertSpeed = Math.abs(this.torso.velocity.y) < 2.8;
    if (!nearTerrain && !lowVertSpeed && !this.inWater) return false;

    this.lastJumpTime = now;
    Matter.Body.setVelocity(this.torso, {
      x: this.torso.velocity.x * 1.1,
      y: this.inWater ? -10.5 : -13.5,
    });
    if (!this.severedParts.has('leftArm')) {
      Matter.Body.setAngularVelocity(this.leftArm, -0.25);
    }
    if (!this.severedParts.has('rightArm')) {
      Matter.Body.setAngularVelocity(this.rightArm, 0.25);
    }
    return true;
  }

  private getLowestFootY(): number {
    let maxY = this.torso.position.y + 20;
    if (!this.severedParts.has('leftLeg')) {
      maxY = Math.max(maxY, this.leftLeg.position.y + 16);
    }
    if (!this.severedParts.has('rightLeg')) {
      maxY = Math.max(maxY, this.rightLeg.position.y + 16);
    }
    return maxY;
  }

  public triggerShootRecoil(angle: number): void {
    this.recoilMs = 220;
    this.muzzleFlashMs = 90;
    const kickX = -Math.cos(angle) * 2.2;
    const kickY = -Math.sin(angle) * 1.2;
    Matter.Body.setVelocity(this.torso, {
      x: this.torso.velocity.x + kickX,
      y: this.torso.velocity.y + kickY,
    });
  }

  public applyHit(
    part: BodyPart,
    baseDamage: number,
    impactVel: Matter.Vector,
    hitBody?: Matter.Body
  ): number {
    const mult = BODY_PART_MULTIPLIERS[part];
    const finalDamage = Math.max(1, Math.round(baseDamage * mult));
    this.hp = Math.max(0, this.hp - finalDamage);
    this.hitFlashMs = 180;
    this.stunMs = part === 'head' ? 580 : 380;

    const target = hitBody ?? (part === 'head' ? this.head : this.torso);
    const whipMult = part === 'head' ? 1.45 : part === 'limb' ? 1.2 : 0.9;

    Matter.Body.setVelocity(target, {
      x: target.velocity.x + impactVel.x * whipMult,
      y: target.velocity.y + impactVel.y * whipMult - 1.5,
    });
    Matter.Body.setAngularVelocity(
      target,
      target.angularVelocity + (impactVel.x > 0 ? 0.35 : -0.35) * whipMult
    );

    if (target !== this.torso) {
      Matter.Body.setVelocity(this.torso, {
        x: this.torso.velocity.x + impactVel.x * 0.5,
        y: this.torso.velocity.y + impactVel.y * 0.35 - 0.8,
      });
    }

    return finalDamage;
  }

  public applyExplosionImpulse(
    originX: number,
    originY: number,
    radius: number,
    strength: number
  ): void {
    const dist = Math.hypot(this.x - originX, this.y - originY);
    if (dist > radius) return;
    const falloff = Math.max(0.25, 1 - dist / radius);
    this.stunMs = Math.max(this.stunMs, 650);

    for (const part of this.parts) {
      const dx = part.position.x - originX;
      const dy = part.position.y - originY - 14;
      const len = Math.hypot(dx, dy) || 1;
      const push = strength * falloff;
      Matter.Body.setVelocity(part, {
        x: part.velocity.x + (dx / len) * push,
        y: part.velocity.y + (dy / len) * push - 2.5 * falloff,
      });
      Matter.Body.setAngularVelocity(
        part,
        part.angularVelocity + (Math.random() - 0.5) * 0.45 * falloff
      );
    }
  }

  public applyWaterPhysics(
    water: { surfaceY: number; depth: number } | null,
    terrainY: number
  ): boolean {
    const wasInWater = this.inWater;
    const submerged = water !== null && this.torso.position.y > water.surfaceY - 8;
    this.inWater = submerged;

    const footY = this.getLowestFootY();
    const touchingFloor = terrainY - footY <= 14;
    this.isFloatingInWater = submerged && !touchingFloor;

    if (submerged && water) {
      const targetTorsoY = water.surfaceY + 4;
      const depthError = this.torso.position.y - targetTorsoY;

      for (const part of this.parts) {
        if (part.position.y > water.surfaceY - 4) {
          Matter.Body.setVelocity(part, {
            x: part.velocity.x * 0.88,
            y: part.velocity.y * 0.84 - (depthError > 0 ? 0.58 : 0.16),
          });
        }
      }
    }

    return !wasInWater && submerged;
  }

  public update(dtMs: number): void {
    if (this.hitFlashMs > 0) this.hitFlashMs = Math.max(0, this.hitFlashMs - dtMs);
    if (this.stunMs > 0) this.stunMs = Math.max(0, this.stunMs - dtMs);
    if (this.recoilMs > 0) this.recoilMs = Math.max(0, this.recoilMs - dtMs);
    if (this.muzzleFlashMs > 0) this.muzzleFlashMs = Math.max(0, this.muzzleFlashMs - dtMs);

    const movingThisTick = this.isMovingNow;
    this.isMovingNow = false;

    if (!this.isAlive) {
      return;
    }

    const stab = this.stunMs > 0 ? 0.12 : 1.0;

    // Swimming animation (active freestyle or idle treading water)
    if (this.inWater && this.stunMs <= 0) {
      this.swimPhase += dtMs * (movingThisTick ? 0.016 : 0.0075);
      const targetTorsoAngle = movingThisTick ? this.lastMoveDir * 0.48 : 0;
      Matter.Body.setAngularVelocity(
        this.torso,
        this.torso.angularVelocity * 0.7 - (this.torso.angle - targetTorsoAngle) * 0.2
      );
      if (!this.severedParts.has('head')) {
        Matter.Body.setAngularVelocity(
          this.head,
          this.head.angularVelocity * 0.7 - this.head.angle * 0.18
        );
      }

      const armAmp = movingThisTick ? 1.15 : 0.7;
      const legAmp = movingThisTick ? 0.75 : 0.45;
      const armTarget = Math.sin(this.swimPhase) * armAmp;
      const legTarget = Math.sin(this.swimPhase * 1.4) * legAmp;

      if (!this.severedParts.has('leftArm')) {
        Matter.Body.setAngularVelocity(this.leftArm, (armTarget - this.leftArm.angle) * 0.32);
      }
      if (!this.severedParts.has('rightArm')) {
        Matter.Body.setAngularVelocity(this.rightArm, (-armTarget - this.rightArm.angle) * 0.32);
      }
      if (!this.severedParts.has('leftLeg')) {
        Matter.Body.setAngularVelocity(this.leftLeg, (-legTarget - this.leftLeg.angle) * 0.28);
      }
      if (!this.severedParts.has('rightLeg')) {
        Matter.Body.setAngularVelocity(this.rightLeg, (legTarget - this.rightLeg.angle) * 0.28);
      }
      return;
    }

    Matter.Body.setAngularVelocity(
      this.torso,
      this.torso.angularVelocity * (1 - 0.28 * stab) - this.torso.angle * 0.18 * stab
    );
    if (!this.severedParts.has('head')) {
      Matter.Body.setAngularVelocity(
        this.head,
        this.head.angularVelocity * (1 - 0.3 * stab) - this.head.angle * 0.15 * stab
      );
    }

    if (!movingThisTick && this.stunMs <= 0) {
      // Crisp ground braking so fighters don't slide down slopes
      if (Math.abs(this.torso.velocity.y) < 1.8) {
        Matter.Body.setVelocity(this.torso, {
          x: this.torso.velocity.x * 0.62,
          y: this.torso.velocity.y,
        });
        if (!this.severedParts.has('leftLeg')) {
          Matter.Body.setVelocity(this.leftLeg, {
            x: this.leftLeg.velocity.x * 0.55,
            y: this.leftLeg.velocity.y,
          });
        }
        if (!this.severedParts.has('rightLeg')) {
          Matter.Body.setVelocity(this.rightLeg, {
            x: this.rightLeg.velocity.x * 0.55,
            y: this.rightLeg.velocity.y,
          });
        }
      }

      const airborne = Math.abs(this.torso.velocity.y) > 2.4;
      const targetLegAngle = airborne ? 0.25 : 0;
      if (!this.severedParts.has('leftLeg')) {
        Matter.Body.setAngularVelocity(
          this.leftLeg,
          this.leftLeg.angularVelocity * 0.8 - (this.leftLeg.angle - targetLegAngle) * 0.08
        );
      }
      if (!this.severedParts.has('rightLeg')) {
        Matter.Body.setAngularVelocity(
          this.rightLeg,
          this.rightLeg.angularVelocity * 0.8 - (this.rightLeg.angle + targetLegAngle) * 0.08
        );
      }
    }

    if (this.stunMs <= 0 && !this.severedParts.has('leftLeg') && !this.severedParts.has('rightLeg')) {
      const legAvgY = (this.leftLeg.position.y + this.rightLeg.position.y) * 0.5;
      const desiredTorsoY = legAvgY - 34;
      if (this.torso.position.y > desiredTorsoY + 3 && Math.abs(this.torso.velocity.y) < 3) {
        Matter.Body.applyForce(this.torso, this.torso.position, { x: 0, y: -0.0045 });
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    isAiming: boolean,
    selectedWeapon: WeaponId | null
  ): void {
    const isPlayer = this.side === 'player';
    const outfit = this.equippedSkins.outfit;
    let primary = this.hitFlashMs > 0 ? '#ffffff' : isPlayer ? '#3b82f6' : '#ef4444';
    let secondary = this.hitFlashMs > 0 ? '#ffe4e6' : isPlayer ? '#1d4ed8' : '#b91c1c';

    if (this.hitFlashMs <= 0 && outfit) {
      if (outfit === 'outfit_camo') {
        primary = '#4d7c0f';
        secondary = '#365314';
      } else if (outfit === 'outfit_ninja') {
        primary = '#1e293b';
        secondary = '#0f172a';
      } else if (outfit === 'outfit_gold') {
        primary = '#eab308';
        secondary = '#ca8a04';
      }
    }

    const skin = this.hitFlashMs > 0 ? '#ffffff' : '#f1c27d';
    const limbColor = this.hitFlashMs > 0 ? '#ffffff' : '#334155';
    const eyeDir = isPlayer ? 1 : -1;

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

    if (this.equippedSkins.accessory === 'acc_cape') {
      ctx.save();
      ctx.translate(this.torso.position.x, this.torso.position.y - 14);
      ctx.rotate(this.torso.angle);
      ctx.fillStyle = '#e11d48';
      ctx.strokeStyle = '#881337';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-eyeDir * 22, 26);
      ctx.lineTo(-eyeDir * 10, 34);
      ctx.lineTo(0, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawRectPart(this.leftLeg, 9, 32, limbColor, 4);
    drawRectPart(this.leftArm, 8, 28, secondary, 4);
    drawRectPart(this.torso, 20, 38, primary, 5);

    if (outfit) {
      ctx.save();
      ctx.translate(this.torso.position.x, this.torso.position.y);
      ctx.rotate(this.torso.angle);
      if (outfit === 'outfit_camo') {
        ctx.fillStyle = '#1a2e05';
        ctx.fillRect(-7, -10, 7, 7);
        ctx.fillRect(1, 2, 7, 8);
      } else if (outfit === 'outfit_ninja') {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-10, 6, 20, 4);
      } else if (outfit === 'outfit_gold') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.strokeRect(-7, -14, 14, 28);
      }
      ctx.restore();
    }

    // Dark-red stump markers on torso for severed parts
    if (this.severedParts.size > 0) {
      ctx.save();
      ctx.translate(this.torso.position.x, this.torso.position.y);
      ctx.rotate(this.torso.angle);
      ctx.fillStyle = '#991b1b';
      for (const part of this.severedParts) {
        const off = STUMP_OFFSETS[part];
        ctx.beginPath();
        ctx.arc(off.x, off.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawRectPart(this.rightLeg, 9, 32, limbColor, 4);

    // Head (drawn even if severed so fatality head tumbles!)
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

    if (!this.equippedSkins.hat) {
      ctx.fillStyle = primary;
      ctx.fillRect(-12, -8, 24, 5);
    }

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    if (this.isAlive) {
      ctx.arc(eyeDir * 5, -1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = 2;
      ctx.moveTo(eyeDir * 3, -3);
      ctx.lineTo(eyeDir * 7, 1);
      ctx.moveTo(eyeDir * 7, -3);
      ctx.lineTo(eyeDir * 3, 1);
      ctx.stroke();
    }

    const acc = this.equippedSkins.accessory;
    if (acc === 'acc_shades') {
      ctx.fillStyle = '#020617';
      ctx.fillRect(eyeDir > 0 ? -1 : -10, -4, 11, 5);
      ctx.fillRect(-12, -3, 24, 2);
    } else if (acc === 'acc_visor') {
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(eyeDir > 0 ? -2 : -11, -5, 13, 5);
      ctx.strokeStyle = '#cffafe';
      ctx.lineWidth = 1;
      ctx.strokeRect(eyeDir > 0 ? -2 : -11, -5, 13, 5);
    } else if (acc === 'acc_mustache') {
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.roundRect(eyeDir > 0 ? 0 : -10, 3, 10, 4, 2);
      ctx.fill();
    }

    const hat = this.equippedSkins.hat;
    if (hat === 'hat_cap') {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, -4, 13, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(eyeDir > 0 ? -2 : -16, -6, 18, 4);
    } else if (hat === 'hat_bandana') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-13, -9, 26, 6);
      ctx.beginPath();
      ctx.moveTo(-eyeDir * 12, -7);
      ctx.lineTo(-eyeDir * 22, -12);
      ctx.lineTo(-eyeDir * 19, -4);
      ctx.closePath();
      ctx.fill();
    } else if (hat === 'hat_ushanka') {
      ctx.fillStyle = '#92400e';
      ctx.beginPath();
      ctx.roundRect(-14, -15, 28, 12, 4);
      ctx.fill();
      ctx.fillRect(-14, -6, 5, 12);
      ctx.fillRect(9, -6, 5, 12);
    } else if (hat === 'hat_helmet') {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -3, 15, Math.PI * 0.9, Math.PI * 0.1);
      ctx.fill();
      ctx.stroke();
    } else if (hat === 'hat_crown') {
      ctx.fillStyle = '#eab308';
      ctx.strokeStyle = '#854d0e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-11, -9);
      ctx.lineTo(-11, -21);
      ctx.lineTo(-4, -15);
      ctx.lineTo(0, -23);
      ctx.lineTo(4, -15);
      ctx.lineTo(11, -21);
      ctx.lineTo(11, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Right arm / weapon
    if (
      this.isAlive &&
      !this.severedParts.has('rightArm') &&
      ((isAiming && selectedWeapon) || this.recoilMs > 0)
    ) {
      const recoilOffset = this.recoilMs > 0 ? -Math.sin((this.recoilMs / 220) * Math.PI) * 5 : 0;
      ctx.save();
      ctx.translate(this.torso.position.x, this.torso.position.y - 10);
      ctx.rotate(this.aimAngle);
      ctx.translate(recoilOffset, 0);

      ctx.fillStyle = primary;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(0, -4, 24, 8, 4);
      ctx.fill();
      ctx.stroke();

      if (selectedWeapon) {
        ctx.fillStyle =
          selectedWeapon === 'c4' ? '#e63946' : selectedWeapon === 'f1' ? '#5a8f49' : '#cbd5e1';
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
      }

      if (this.muzzleFlashMs > 0) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(36, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      drawRectPart(this.rightArm, 8, 28, primary, 4);
    }
  }
}
