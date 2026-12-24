import Matter from 'matter-js';
import {
  MAX_FLIGHT_DURATION_MS,
  PROJECTILE_FOG_REVEAL_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants';
import { WEAPONS, type WeaponConfig } from '../config/weapons';
import type { Arena, CoverBlock } from './Arena';
import type { BotBodyMeta, BotSystem } from './BotSystem';
import type { Camera } from './Camera';
import type { FogOfWar } from './FogOfWar';
import type { RagdollFighter } from './RagdollFighter';
import type { FighterMeta, FloatingText, Particle, Side, WeaponId } from './types';

export interface ActiveProjectile {
  id: number;
  body: Matter.Body;
  config: WeaponConfig;
  owner: Side;
  elapsedMs: number;
  stuck: boolean;
  inWater: boolean;
  fuseRemainingMs: number;
  trail: Array<{ x: number; y: number }>;
  removed: boolean;
}

export interface FirePatch {
  x: number;
  y: number;
  lifeMs: number;
  maxLifeMs: number;
  tickMs: number;
  owner: Side;
}

export interface WeaponSystemCallbacks {
  onSpawnParticles: (particles: Particle[]) => void;
  onSpawnFloatingText: (text: FloatingText) => void;
  onDamageDealt: (attacker: Side, amount: number) => void;
}

export class WeaponSystem {
  private readonly engine: Matter.Engine;
  private readonly arena: Arena;
  private readonly fog: FogOfWar;
  private readonly camera: Camera;
  private readonly fighters: Record<Side, RagdollFighter>;
  private readonly callbacks: WeaponSystemCallbacks;
  private botSystem?: BotSystem;

  public projectiles: ActiveProjectile[] = [];
  public firePatches: FirePatch[] = [];
  private nextProjId = 1;

  constructor(
    engine: Matter.Engine,
    arena: Arena,
    fog: FogOfWar,
    camera: Camera,
    fighters: Record<Side, RagdollFighter>,
    callbacks: WeaponSystemCallbacks
  ) {
    this.engine = engine;
    this.arena = arena;
    this.fog = fog;
    this.camera = camera;
    this.fighters = fighters;
    this.callbacks = callbacks;

    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      this.handleCollisions(event.pairs);
    });
  }

  public setBotSystem(botSystem: BotSystem): void {
    this.botSystem = botSystem;
  }

  public get hasActiveProjectiles(): boolean {
    return this.projectiles.length > 0;
  }

  public getLeadProjectilePosition(): { x: number; y: number } | null {
    if (this.projectiles.length === 0) return null;
    const p = this.projectiles[0];
    return { x: p.body.position.x, y: p.body.position.y };
  }

  public fire(
    owner: Side,
    weaponId: WeaponId,
    origin: { x: number; y: number },
    angle: number,
    power: number
  ): void {
    const cfg = WEAPONS[weaponId];
    const clampedPower = Math.max(0.25, Math.min(1, power));
    const speed = cfg.speed * clampedPower;

    for (let i = 0; i < cfg.pellets; i++) {
      const spreadOffset =
        cfg.pellets > 1
          ? (i / (cfg.pellets - 1) - 0.5) * cfg.spreadRad + (Math.random() - 0.5) * 0.04
          : 0;
      const shotAngle = angle + spreadOffset;

      const body = Matter.Bodies.circle(origin.x, origin.y, cfg.radius, {
        density: 0.004,
        friction: 0.4,
        frictionAir: cfg.id === 'gun' ? 0.002 : 0.005,
        restitution: cfg.restitution,
        collisionFilter: {
          group: owner === 'player' ? -1 : -2,
        },
        label: 'projectile',
      });

      const proj: ActiveProjectile = {
        id: this.nextProjId++,
        body,
        config: cfg,
        owner,
        elapsedMs: 0,
        stuck: false,
        inWater: false,
        fuseRemainingMs: cfg.fuseMs,
        trail: [],
        removed: false,
      };

      body.plugin = { projectile: proj };
      Matter.Body.setVelocity(body, {
        x: Math.cos(shotAngle) * speed,
        y: Math.sin(shotAngle) * speed,
      });

      this.projectiles.push(proj);
      Matter.World.add(this.engine.world, body);
    }
  }

  public applyProjectileGravity(): void {
    const gy = this.engine.gravity.y * this.engine.gravity.scale;
    for (const p of this.projectiles) {
      if (p.removed || p.stuck) continue;
      const deltaG = p.config.gravityScale - 1;
      if (deltaG !== 0) {
        Matter.Body.applyForce(p.body, p.body.position, {
          x: 0,
          y: p.body.mass * gy * deltaG,
        });
      }
    }
  }

  public update(dtMs: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.removed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      p.elapsedMs += dtMs;

      if (!p.stuck) {
        p.trail.push({ x: p.body.position.x, y: p.body.position.y });
        if (p.trail.length > 14) {
          p.trail.shift();
        }
      }

      const pos = p.body.position;
      this.fog.revealCircle(pos.x, pos.y, PROJECTILE_FOG_REVEAL_RADIUS);

      // Water splash & drag (only inside local fluid water)
      const water = this.arena.getWaterAt(pos.x);
      if (!p.inWater && water && this.arena.isInWater(pos.x, pos.y)) {
        p.inWater = true;
        this.spawnWaterSplash(pos.x, water.surfaceY);
        Matter.Body.setVelocity(p.body, {
          x: p.body.velocity.x * 0.6,
          y: p.body.velocity.y * 0.55,
        });
      }

      if (p.config.isExplosive) {
        if (!p.config.isSticky || p.stuck) {
          p.fuseRemainingMs -= dtMs;
          if (p.fuseRemainingMs <= 0) {
            this.explode(p);
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      }

      if (
        pos.x < -200 ||
        pos.x > WORLD_WIDTH + 200 ||
        pos.y > WORLD_HEIGHT + 200 ||
        p.elapsedMs >= MAX_FLIGHT_DURATION_MS
      ) {
        if (p.config.isExplosive) {
          this.explode(p);
        } else {
          this.removeProjectileBody(p);
        }
        this.projectiles.splice(i, 1);
      }
    }

    // Update lingering Molotov fire patches
    for (let i = this.firePatches.length - 1; i >= 0; i--) {
      const f = this.firePatches[i];
      f.lifeMs -= dtMs;
      f.tickMs += dtMs;

      if (f.lifeMs <= 0 || this.arena.isInWater(f.x, f.y - 4)) {
        if (this.arena.isInWater(f.x, f.y - 4)) {
          this.spawnImpactSparks(f.x, f.y - 6, '#e2e8f0', 4);
        }
        this.firePatches.splice(i, 1);
        continue;
      }

      // Emit flickering flame particles
      if (Math.random() < 0.45) {
        this.callbacks.onSpawnParticles([
          {
            x: f.x + (Math.random() - 0.5) * 20,
            y: f.y - 4,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -1.4 - Math.random() * 1.8,
            radius: 3.5 + Math.random() * 4,
            color: Math.random() < 0.45 ? '#fde047' : Math.random() < 0.7 ? '#f97316' : '#ef4444',
            alpha: 0.9,
            lifeMs: 260,
            maxLifeMs: 260,
            gravity: -0.04,
          },
        ]);
      }

      // Periodic burn damage to fighters & wooden sticks
      if (f.tickMs >= 500) {
        f.tickMs = 0;
        for (const side of ['player', 'ai'] as const) {
          const fighter = this.fighters[side];
          if (!fighter.isAlive) continue;
          if (Math.hypot(fighter.x - f.x, fighter.y - f.y) < 42) {
            const dealt = fighter.applyHit('torso', 4, { x: 0, y: -0.5 });
            if (side !== f.owner) {
              this.callbacks.onDamageDealt(f.owner, dealt);
            }
            this.callbacks.onSpawnFloatingText({
              x: fighter.x,
              y: fighter.y - 38,
              vy: -0.9,
              text: `BURN -${dealt}`,
              color: '#fb923c',
              lifeMs: 700,
              maxLifeMs: 700,
              scale: 0.95,
            });
          }
        }

        const blockSnap = [...this.arena.blocks];
        for (const b of blockSnap) {
          if (Math.hypot(b.body.position.x - f.x, b.body.position.y - f.y) < 48) {
            this.arena.damageBlock(b, 8);
          }
        }
      }
    }
  }

  private handleCollisions(pairs: Matter.Pair[]): void {
    for (const pair of pairs) {
      const projA = pair.bodyA.plugin?.projectile as ActiveProjectile | undefined;
      const projB = pair.bodyB.plugin?.projectile as ActiveProjectile | undefined;

      if (projA && !projA.removed) {
        this.onProjectileHit(projA, pair.bodyB);
      } else if (projB && !projB.removed) {
        this.onProjectileHit(projB, pair.bodyA);
      }
    }
  }

  private onProjectileHit(proj: ActiveProjectile, other: Matter.Body): void {
    if (other.plugin?.projectile) return;

    const fighterMeta = other.plugin?.fighter as FighterMeta | undefined;
    if (fighterMeta && fighterMeta.side === proj.owner) {
      return;
    }
    const botMeta = other.plugin?.bot as BotBodyMeta | undefined;
    if (botMeta && botMeta.side === proj.owner) {
      return;
    }

    if (proj.config.isSticky) {
      if (!proj.stuck) {
        proj.stuck = true;
        Matter.Body.setVelocity(proj.body, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(proj.body, 0);
        Matter.Body.setStatic(proj.body, true);
      }
      return;
    }

    if (proj.config.isExplosive) {
      return;
    }

    if (proj.config.isIncendiary) {
      this.shatterMolotov(proj);
      return;
    }

    const pos = proj.body.position;
    const vel = proj.body.velocity;
    const len = Math.hypot(vel.x, vel.y) || 1;
    const dirX = vel.x / len;
    const dirY = vel.y / len;

    this.fog.revealCircle(pos.x, pos.y, proj.config.fogRevealRadius);

    if (fighterMeta) {
      const victim = this.fighters[fighterMeta.side];
      const kickSpeed = proj.config.id === 'shotgun' ? 9.5 : proj.config.id === 'arbalet' ? 7.5 : 6.2;
      const impactVel = {
        x: dirX * kickSpeed,
        y: dirY * kickSpeed * 0.6 - 1.2,
      };
      const base =
        fighterMeta.part === 'head'
          ? proj.config.baseDamage * (proj.config.headshotBonus / 1.75)
          : proj.config.baseDamage;

      const dealt = victim.applyHit(fighterMeta.part, base, impactVel, other);
      this.callbacks.onDamageDealt(proj.owner, dealt);

      // Severing on limb hits, shotgun blasts, or fatal headshots
      const struckLimb = victim.getLimbByBody(other);
      if (struckLimb === 'head' && !victim.isAlive) {
        if (victim.severPart('head', impactVel)) {
          this.spawnImpactSparks(pos.x, pos.y, '#dc2626', 14);
          this.callbacks.onSpawnFloatingText({
            x: pos.x,
            y: pos.y - 36,
            vy: -1.1,
            text: 'FATALITY!',
            color: '#ef4444',
            lifeMs: 1200,
            maxLifeMs: 1200,
            scale: 1.35,
          });
        }
      } else if (
        struckLimb &&
        struckLimb !== 'head' &&
        (dealt >= 6 || proj.config.id === 'shotgun')
      ) {
        if (victim.severPart(struckLimb, impactVel)) {
          this.spawnImpactSparks(pos.x, pos.y, '#dc2626', 10);
          this.callbacks.onSpawnFloatingText({
            x: pos.x,
            y: pos.y - 30,
            vy: -1.0,
            text: 'LIMB CUT!',
            color: '#f87171',
            lifeMs: 950,
            maxLifeMs: 950,
            scale: 1.1,
          });
        }
      } else if (proj.config.id === 'shotgun' && Math.random() < 0.45) {
        const intact = victim.getIntactLimbs();
        if (intact.length > 0) {
          const pick = intact[Math.floor(Math.random() * intact.length)];
          if (victim.severPart(pick, impactVel)) {
            this.spawnImpactSparks(pos.x, pos.y, '#dc2626', 10);
            this.callbacks.onSpawnFloatingText({
              x: pos.x,
              y: pos.y - 30,
              vy: -1.0,
              text: 'LIMB CUT!',
              color: '#f87171',
              lifeMs: 950,
              maxLifeMs: 950,
              scale: 1.1,
            });
          }
        }
      }

      this.callbacks.onSpawnFloatingText({
        x: pos.x,
        y: pos.y - 18,
        vy: -1.1,
        text: fighterMeta.part === 'head' ? `HEADSHOT -${dealt}` : `-${dealt}`,
        color: fighterMeta.part === 'head' ? '#fbbf24' : '#f87171',
        lifeMs: 950,
        maxLifeMs: 950,
        scale: fighterMeta.part === 'head' ? 1.25 : 1,
      });

      this.spawnImpactSparks(pos.x, pos.y, '#ef4444', 8);
    } else if (botMeta && this.botSystem) {
      const targetBot = this.botSystem.getBotById(botMeta.botId);
      if (targetBot && targetBot.isAlive) {
        this.botSystem.damageBot(targetBot, proj.config.baseDamage, pos);
        this.callbacks.onDamageDealt(proj.owner, proj.config.baseDamage);
      }
      this.spawnImpactSparks(pos.x, pos.y, '#cbd5e1', 6);
    } else if (other.plugin?.block) {
      const block = other.plugin.block as CoverBlock;
      this.arena.damageBlock(block, proj.config.blockDamage);
      this.spawnImpactSparks(pos.x, pos.y, proj.config.color, 5);
    } else if (other.label === 'ground') {
      // Bullets & bolts cut a narrow line/trench in the ground
      this.arena.deformTerrain(pos.x, pos.y, 'line', dirX, dirY);
      this.arena.damageTreesInRadius(pos.x, pos.y, 28, proj.config.blockDamage);
      this.spawnImpactSparks(pos.x, pos.y, '#94a3b8', 5);
    } else {
      this.spawnImpactSparks(pos.x, pos.y, '#94a3b8', 5);
    }

    this.removeProjectileBody(proj);
  }

  private shatterMolotov(proj: ActiveProjectile): void {
    const pos = proj.body.position;
    const radius = proj.config.blastRadius;
    this.fog.revealCircle(pos.x, pos.y, proj.config.fogRevealRadius);
    this.camera.triggerShake(5, 180);

    // Initial glass shatter & splash damage
    this.spawnImpactSparks(pos.x, pos.y, '#fb923c', 16);
    for (const side of ['player', 'ai'] as const) {
      const fighter = this.fighters[side];
      const dist = Math.hypot(fighter.x - pos.x, fighter.y - pos.y);
      if (dist <= radius * 0.75) {
        const falloff = Math.max(0.35, 1 - dist / radius);
        const dealt = fighter.applyHit('torso', proj.config.baseDamage * falloff, {
          x: Math.sign(fighter.x - pos.x) * 3,
          y: -1.5,
        });
        if (side !== proj.owner) {
          this.callbacks.onDamageDealt(proj.owner, dealt);
        }
        this.callbacks.onSpawnFloatingText({
          x: fighter.x,
          y: fighter.y - 40,
          vy: -1.1,
          text: `FIRE -${dealt}`,
          color: '#fb923c',
          lifeMs: 950,
          maxLifeMs: 950,
          scale: 1.1,
        });
      }
    }

    // Spawn 5 lingering fire patches across impact zone (unless in water)
    if (this.arena.isInWater(pos.x, pos.y)) {
      this.spawnImpactSparks(pos.x, pos.y - 8, '#e2e8f0', 14);
    } else {
      for (let i = -2; i <= 2; i++) {
        const fx = Math.max(40, Math.min(WORLD_WIDTH - 40, pos.x + i * 24));
        const fy = this.arena.getTerrainHeight(fx);
        if (!this.arena.isInWater(fx, fy - 4)) {
          this.firePatches.push({
            x: fx,
            y: fy,
            lifeMs: 6500,
            maxLifeMs: 6500,
            tickMs: 200,
            owner: proj.owner,
          });
        }
      }
    }

    this.removeProjectileBody(proj);
  }

  private explode(proj: ActiveProjectile): void {
    const pos = proj.body.position;
    const radius = proj.config.blastRadius;

    this.fog.revealCircle(pos.x, pos.y, proj.config.fogRevealRadius);
    this.camera.triggerShake(proj.config.id === 'c4' ? 11 : 8, 280);

    // Deform terrain (Worms-style crater or deep C4 funnel) & damage trees
    this.arena.deformTerrain(pos.x, pos.y, proj.config.id === 'c4' ? 'c4' : 'crater', 0, 1);
    this.arena.damageTreesInRadius(pos.x, pos.y, radius, proj.config.blockDamage);

    const burst: Particle[] = [];
    for (let i = 0; i < 24; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 6.5;
      burst.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 1.5,
        radius: 4 + Math.random() * 7,
        color: i % 3 === 0 ? '#fde047' : i % 3 === 1 ? '#fb923c' : '#ef4444',
        alpha: 1,
        lifeMs: 400 + Math.random() * 350,
        maxLifeMs: 750,
        gravity: 0.08,
      });
    }
    this.callbacks.onSpawnParticles(burst);

    for (const side of ['player', 'ai'] as const) {
      const fighter = this.fighters[side];
      const dist = Math.hypot(fighter.x - pos.x, fighter.y - pos.y);
      if (dist <= radius) {
        const falloff = Math.max(0.25, 1 - dist / radius);
        const dealt = fighter.applyHit('torso', proj.config.baseDamage * falloff, { x: 0, y: 0 });
        fighter.applyExplosionImpulse(pos.x, pos.y, radius, proj.config.id === 'c4' ? 14 : 10);

        // Close blast severs a random intact limb (and head on fatal explosion)
        if (dist < radius * 0.85) {
          const intact = fighter.getIntactLimbs();
          if (intact.length > 0) {
            const pick = intact[Math.floor(Math.random() * intact.length)];
            if (
              fighter.severPart(pick, {
                x: Math.sign(fighter.x - pos.x) * 7,
                y: -6,
              })
            ) {
              this.spawnImpactSparks(fighter.x, fighter.y, '#dc2626', 12);
              this.callbacks.onSpawnFloatingText({
                x: fighter.x,
                y: fighter.y - 56,
                vy: -1.0,
                text: 'LIMB CUT!',
                color: '#f87171',
                lifeMs: 950,
                maxLifeMs: 950,
                scale: 1.1,
              });
            }
          }
        }
        if (!fighter.isAlive) {
          if (
            fighter.severPart('head', {
              x: Math.sign(fighter.x - pos.x) * 7,
              y: -7,
            })
          ) {
            this.spawnImpactSparks(fighter.x, fighter.y - 24, '#dc2626', 14);
            this.callbacks.onSpawnFloatingText({
              x: fighter.x,
              y: fighter.y - 72,
              vy: -1.1,
              text: 'FATALITY!',
              color: '#ef4444',
              lifeMs: 1200,
              maxLifeMs: 1200,
              scale: 1.35,
            });
          }
        }

        if (side !== proj.owner) {
          this.callbacks.onDamageDealt(proj.owner, dealt);
        } else {
          this.callbacks.onDamageDealt(proj.owner === 'player' ? 'ai' : 'player', dealt);
        }
        this.callbacks.onSpawnFloatingText({
          x: fighter.x,
          y: fighter.y - 42,
          vy: -1.2,
          text: `BOOM -${dealt}`,
          color: '#fb923c',
          lifeMs: 1100,
          maxLifeMs: 1100,
          scale: 1.2,
        });
      }
    }

    const snapshot = [...this.arena.blocks];
    for (const block of snapshot) {
      const dist = Math.hypot(block.body.position.x - pos.x, block.body.position.y - pos.y);
      if (dist <= radius) {
        const falloff = Math.max(0.3, 1 - dist / radius);
        this.arena.damageBlock(block, proj.config.blockDamage * falloff);
      }
    }

    if (this.botSystem) {
      for (const bot of this.botSystem.bots) {
        if (!bot.isAlive) continue;
        const c = this.botSystem.getBotCenter(bot);
        const dist = Math.hypot(c.x - pos.x, c.y - pos.y);
        if (dist <= radius) {
          const falloff = Math.max(0.3, 1 - dist / radius);
          const dmg = Math.round(proj.config.baseDamage * falloff);
          this.botSystem.damageBot(bot, dmg, c);
          if (bot.side !== proj.owner) {
            this.callbacks.onDamageDealt(proj.owner, dmg);
          }
        }
      }
    }

    this.removeProjectileBody(proj);
  }

  public spawnWaterSplash(x: number, y: number): void {
    const droplets: Particle[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = -Math.PI * (0.2 + Math.random() * 0.6);
      const spd = 2 + Math.random() * 4.5;
      droplets.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 2,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 2 + Math.random() * 2.5,
        color: '#bae6fd',
        alpha: 1,
        lifeMs: 380 + Math.random() * 220,
        maxLifeMs: 600,
        gravity: 0.2,
      });
    }
    this.callbacks.onSpawnParticles(droplets);
  }

  private spawnImpactSparks(x: number, y: number, color: string, count: number): void {
    const sparks: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 3.5;
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 1,
        radius: 2 + Math.random() * 2.5,
        color,
        alpha: 1,
        lifeMs: 250 + Math.random() * 180,
        maxLifeMs: 430,
        gravity: 0.14,
      });
    }
    this.callbacks.onSpawnParticles(sparks);
  }

  private removeProjectileBody(proj: ActiveProjectile): void {
    if (proj.removed) return;
    proj.removed = true;
    Matter.World.remove(this.engine.world, proj.body);
  }

  public clearAll(): void {
    for (const p of this.projectiles) {
      if (!p.removed) {
        p.removed = true;
        Matter.World.remove(this.engine.world, p.body);
      }
    }
    this.projectiles = [];
    this.firePatches = [];
  }

  public render(ctx: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      if (p.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = p.config.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        p.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.body.position.x, p.body.position.y);
      ctx.rotate(p.body.angle);
      ctx.fillStyle = p.config.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;

      if (p.config.id === 'arbalet') {
        const velAngle = Math.atan2(p.body.velocity.y, p.body.velocity.x);
        ctx.rotate(velAngle - p.body.angle);
        ctx.fillRect(-10, -2, 20, 4);
      } else if (p.config.id === 'c4') {
        ctx.fillRect(-8, -6, 16, 12);
        const blink = Math.floor(p.elapsedMs / 150) % 2 === 0;
        ctx.fillStyle = blink ? '#fde047' : '#991b1b';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.config.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
