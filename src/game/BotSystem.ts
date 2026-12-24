import Matter from 'matter-js';
import {
  calculateBotStats,
  getPartTierSpec,
  type BotBlueprint,
  type BotPartType,
} from '../config/botParts';
import type { Arena } from './Arena';
import type { Camera } from './Camera';
import type { RagdollFighter } from './RagdollFighter';
import type { FloatingText, Particle, Side } from './types';

export interface BotBodyMeta {
  side: Side;
  botId: number;
}

export interface GasCloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  owner: Side;
  lifeMs: number;
  maxLifeMs: number;
  tickMs: number;
}

interface FramePiece {
  body: Matter.Body;
  length: number;
  tier: number;
}

interface AttachedPiece {
  body: Matter.Body;
  tier: number;
  angleOffset: number;
}

export interface BattleBot {
  id: number;
  side: Side;
  name: string;
  hp: number;
  maxHp: number;
  isAlive: boolean;
  frames: FramePiece[];
  wheels: AttachedPiece[];
  engines: AttachedPiece[];
  saws: AttachedPiece[];
  gasParts: AttachedPiece[];
  bombs: AttachedPiece[];
  allBodies: Matter.Body[];
  constraints: Matter.Constraint[];
  bombArmed: boolean;
  bombTimerMs: number;
  gasCooldownMs: number;
  sawTickMs: number;
  ramTickMs: number;
  exhaustTimerMs: number;
}

export interface BotSystemCallbacks {
  onSpawnParticles: (particles: Particle[]) => void;
  onSpawnFloatingText: (text: FloatingText) => void;
  onDamageDealt: (attacker: Side, amount: number) => void;
}

export class BotSystem {
  private readonly world: Matter.World;
  private readonly camera: Camera;
  private readonly callbacks: BotSystemCallbacks;

  public bots: BattleBot[] = [];
  public gasClouds: GasCloud[] = [];
  private nextBotId = 1;

  constructor(world: Matter.World, camera: Camera, callbacks: BotSystemCallbacks) {
    this.world = world;
    this.camera = camera;
    this.callbacks = callbacks;
  }

  public clear(): void {
    for (const bot of this.bots) {
      for (const c of bot.constraints) Matter.World.remove(this.world, c);
      for (const b of bot.allBodies) Matter.World.remove(this.world, b);
    }
    this.bots = [];
    this.gasClouds = [];
  }

  public getBot(side: Side): BattleBot | undefined {
    return this.bots.find((b) => b.side === side && b.isAlive);
  }

  public getBotById(id: number): BattleBot | undefined {
    return this.bots.find((b) => b.id === id);
  }

  public getBotCenter(bot: BattleBot): { x: number; y: number } {
    if (bot.frames.length > 0) {
      return { x: bot.frames[0].body.position.x, y: bot.frames[0].body.position.y };
    }
    if (bot.allBodies.length > 0) {
      return { x: bot.allBodies[0].position.x, y: bot.allBodies[0].position.y };
    }
    return { x: 0, y: 0 };
  }

  public spawnBot(
    side: Side,
    blueprint: BotBlueprint,
    upgrades: Record<BotPartType, number>,
    spawnX: number,
    terrainY: number
  ): BattleBot | null {
    if (blueprint.parts.length === 0) {
      return null;
    }
    const botId = this.nextBotId++;
    const group = side === 'player' ? -3 : -4;
    const mirror = side === 'ai' ? -1 : 1;
    const baseY = terrainY - 46;
    const stats = calculateBotStats(blueprint, upgrades);

    const bot: BattleBot = {
      id: botId,
      side,
      name: blueprint.name,
      hp: stats.hp,
      maxHp: stats.hp,
      isAlive: true,
      frames: [],
      wheels: [],
      engines: [],
      saws: [],
      gasParts: [],
      bombs: [],
      allBodies: [],
      constraints: [],
      bombArmed: false,
      bombTimerMs: 2500,
      gasCooldownMs: 0,
      sawTickMs: 0,
      ramTickMs: 0,
      exhaustTimerMs: 0,
    };

    const meta: BotBodyMeta = { side, botId };

    // 1. Spawn Frame beams first
    for (const p of blueprint.parts) {
      if (p.type !== 'frame') continue;
      const tier = Math.max(1, upgrades.frame || 1);
      const x1 = spawnX + p.x * mirror;
      const y1 = baseY + p.y;
      const x2 = spawnX + (p.x2 ?? p.x + 80) * mirror;
      const y2 = baseY + (p.y2 ?? p.y);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(30, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const cx = (x1 + x2) * 0.5;
      const cy = (y1 + y2) * 0.5;

      const body = Matter.Bodies.rectangle(cx, cy, len, 11, {
        angle,
        density: 0.0024,
        friction: 0.9,
        frictionAir: 0.025,
        restitution: 0.05,
        collisionFilter: { group },
        plugin: { bot: meta },
        label: 'bot_part',
      });
      bot.frames.push({ body, length: len, tier });
      bot.allBodies.push(body);
    }

    // Fallback chassis if user saved a blueprint with 0 frames
    if (bot.frames.length === 0) {
      const body = Matter.Bodies.rectangle(spawnX, baseY, 90, 12, {
        density: 0.0024,
        friction: 0.9,
        collisionFilter: { group },
        plugin: { bot: meta },
        label: 'bot_part',
      });
      bot.frames.push({ body, length: 90, tier: 1 });
      bot.allBodies.push(body);
    }

    // Connect all frames rigidly to the primary chassis (and adjacent frames)
    const rootFrame = bot.frames[0].body;
    for (let i = 1; i < bot.frames.length; i++) {
      const fBody = bot.frames[i].body;
      const dx = fBody.position.x - rootFrame.position.x;
      const dy = fBody.position.y - rootFrame.position.y;
      const c1 = Matter.Constraint.create({
        bodyA: rootFrame,
        pointA: { x: dx - 8, y: dy },
        bodyB: fBody,
        pointB: { x: -8, y: 0 },
        length: 0,
        stiffness: 0.96,
        damping: 0.45,
      });
      const c2 = Matter.Constraint.create({
        bodyA: rootFrame,
        pointA: { x: dx + 8, y: dy },
        bodyB: fBody,
        pointB: { x: 8, y: 0 },
        length: 0,
        stiffness: 0.96,
        damping: 0.45,
      });
      bot.constraints.push(c1, c2);
    }

    const attachToNearestFrame = (body: Matter.Body, rigid: boolean): void => {
      let host = rootFrame;
      let bestD = Infinity;
      for (const f of bot.frames) {
        const d = Math.hypot(f.body.position.x - body.position.x, f.body.position.y - body.position.y);
        if (d < bestD) {
          bestD = d;
          host = f.body;
        }
      }
      const dx = body.position.x - host.position.x;
      const dy = body.position.y - host.position.y;

      if (!rigid) {
        bot.constraints.push(
          Matter.Constraint.create({
            bodyA: host,
            pointA: { x: dx, y: dy },
            bodyB: body,
            pointB: { x: 0, y: 0 },
            length: 0,
            stiffness: 0.85,
            damping: 0.45,
          })
        );
      } else {
        bot.constraints.push(
          Matter.Constraint.create({
            bodyA: host,
            pointA: { x: dx - 6, y: dy },
            bodyB: body,
            pointB: { x: -6, y: 0 },
            length: 0,
            stiffness: 0.95,
            damping: 0.4,
          }),
          Matter.Constraint.create({
            bodyA: host,
            pointA: { x: dx + 6, y: dy },
            bodyB: body,
            pointB: { x: 6, y: 0 },
            length: 0,
            stiffness: 0.95,
            damping: 0.4,
          })
        );
      }
    };

    // 2. Spawn Wheels, Engines, Saws, Gas, Bombs
    for (const p of blueprint.parts) {
      if (p.type === 'frame') continue;
      const tier = Math.max(1, upgrades[p.type] || 1);
      const wx = spawnX + p.x * mirror;
      const wy = baseY + p.y;

      if (p.type === 'wheel') {
        const body = Matter.Bodies.circle(wx, wy, 16, {
          density: 0.003,
          friction: 1.0,
          frictionStatic: 2.0,
          frictionAir: 0.03,
          restitution: 0.05,
          collisionFilter: { group },
          plugin: { bot: meta },
          label: 'bot_part',
        });
        bot.wheels.push({ body, tier, angleOffset: 0 });
        bot.allBodies.push(body);
        attachToNearestFrame(body, false);
      } else if (p.type === 'engine') {
        const rad = ((p.angleDeg ?? 0) * Math.PI) / 180;
        const body = Matter.Bodies.rectangle(wx, wy, 24, 14, {
          angle: side === 'ai' ? Math.PI - rad : rad,
          density: 0.002,
          collisionFilter: { group },
          plugin: { bot: meta },
          label: 'bot_part',
        });
        bot.engines.push({ body, tier, angleOffset: rad });
        bot.allBodies.push(body);
        attachToNearestFrame(body, true);
      } else if (p.type === 'saw') {
        const body = Matter.Bodies.circle(wx, wy, 17, {
          density: 0.0025,
          friction: 0.5,
          collisionFilter: { group },
          plugin: { bot: meta },
          label: 'bot_part',
        });
        bot.saws.push({ body, tier, angleOffset: 0 });
        bot.allBodies.push(body);
        attachToNearestFrame(body, false);
      } else if (p.type === 'gas') {
        const body = Matter.Bodies.rectangle(wx, wy, 18, 22, {
          density: 0.002,
          collisionFilter: { group },
          plugin: { bot: meta },
          label: 'bot_part',
        });
        bot.gasParts.push({ body, tier, angleOffset: 0 });
        bot.allBodies.push(body);
        attachToNearestFrame(body, true);
      } else if (p.type === 'bomb') {
        const body = Matter.Bodies.circle(wx, wy, 14, {
          density: 0.0025,
          collisionFilter: { group },
          plugin: { bot: meta },
          label: 'bot_part',
        });
        bot.bombs.push({ body, tier, angleOffset: 0 });
        bot.allBodies.push(body);
        attachToNearestFrame(body, true);
      }
    }

    Matter.World.add(this.world, [...bot.allBodies, ...bot.constraints]);
    this.bots.push(bot);
    return bot;
  }

  public damageBot(bot: BattleBot, dmg: number, impactPos?: { x: number; y: number }): void {
    if (!bot.isAlive) return;
    const rounded = Math.max(1, Math.round(dmg));
    bot.hp = Math.max(0, bot.hp - rounded);

    const c = impactPos ?? this.getBotCenter(bot);
    this.callbacks.onSpawnFloatingText({
      x: c.x,
      y: c.y - 26,
      vy: -0.9,
      text: `-${rounded}`,
      color: '#cbd5e1',
      lifeMs: 700,
      maxLifeMs: 700,
      scale: 0.9,
    });

    if (bot.hp <= 0) {
      this.destroyBot(bot);
    }
  }

  private destroyBot(bot: BattleBot): void {
    if (!bot.isAlive) return;
    bot.isAlive = false;
    const c = this.getBotCenter(bot);

    for (const con of bot.constraints) {
      Matter.World.remove(this.world, con);
    }
    bot.constraints = [];

    for (const b of bot.allBodies) {
      Matter.World.remove(this.world, b);
    }
    bot.allBodies = [];

    const debris: Particle[] = [];
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 5;
      debris.push({
        x: c.x + (Math.random() - 0.5) * 30,
        y: c.y + (Math.random() - 0.5) * 20,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 2,
        radius: 3 + Math.random() * 4,
        color: i % 2 === 0 ? '#94a3b8' : '#f97316',
        alpha: 1,
        lifeMs: 500 + Math.random() * 300,
        maxLifeMs: 800,
        gravity: 0.16,
      });
    }
    this.callbacks.onSpawnParticles(debris);
  }

  public update(
    dtMs: number,
    fighters: Record<Side, RagdollFighter>,
    arena: Arena
  ): void {
    for (const bot of this.bots) {
      if (!bot.isAlive) continue;

      const enemySide: Side = bot.side === 'player' ? 'ai' : 'player';
      const enemyBot = this.getBot(enemySide);
      const enemyFighter = fighters[enemySide];

      // Priority target: 1) Enemy Bot, 2) Enemy Fighter
      const targetPos = enemyBot
        ? this.getBotCenter(enemyBot)
        : { x: enemyFighter.x, y: enemyFighter.y };

      const botCenter = this.getBotCenter(bot);
      const dx = targetPos.x - botCenter.x;
      const dist = Math.hypot(dx, targetPos.y - botCenter.y);
      const dir = dx >= 0 ? 1 : -1;

      // Gentle upright stabilization on root frame so bots don't flip on hills
      const root = bot.frames[0]?.body;
      if (root) {
        Matter.Body.setAngularVelocity(
          root,
          root.angularVelocity * 0.72 - root.angle * 0.16
        );
      }

      // 1. Wheels ONLY rotate and drive when an Engine is attached!
      const hasEngines = bot.engines.length > 0;
      if (!hasEngines) {
        for (const w of bot.wheels) {
          Matter.Body.setAngularVelocity(w.body, 0);
          Matter.Body.setVelocity(w.body, {
            x: w.body.velocity.x * 0.7,
            y: w.body.velocity.y,
          });
        }
      } else if (Math.abs(dx) > 26) {
        for (const w of bot.wheels) {
          const spec = getPartTierSpec('wheel', w.tier);
          Matter.Body.setAngularVelocity(w.body, dir * 0.22 * spec.power);
          if (Math.abs(w.body.velocity.x) < 3.6 * spec.power) {
            Matter.Body.applyForce(w.body, w.body.position, {
              x: dir * 0.0022 * spec.power,
              y: 0,
            });
          }
        }

        bot.exhaustTimerMs += dtMs;
        const emitExhaust = bot.exhaustTimerMs >= 70;
        if (emitExhaust) bot.exhaustTimerMs = 0;

        for (const e of bot.engines) {
          const spec = getPartTierSpec('engine', e.tier);
          Matter.Body.applyForce(e.body, e.body.position, {
            x: dir * 0.0045 * spec.power,
            y: -0.0005,
          });
          if (emitExhaust) {
            this.callbacks.onSpawnParticles([
              {
                x: e.body.position.x - dir * 14,
                y: e.body.position.y,
                vx: -dir * (2.5 + Math.random() * 2),
                vy: (Math.random() - 0.5) * 0.8,
                radius: 3 + Math.random() * 2.5,
                color: spec.accent,
                alpha: 0.9,
                lifeMs: 200,
                maxLifeMs: 200,
                gravity: -0.02,
              },
            ]);
          }
        }
      }

      // 2. Spinning Star Sawblades
      bot.sawTickMs = Math.max(0, bot.sawTickMs - dtMs);
      for (const s of bot.saws) {
        Matter.Body.setAngularVelocity(s.body, dir * 0.42);
        if (bot.sawTickMs <= 0) {
          const spec = getPartTierSpec('saw', s.tier);
          if (enemyBot && Math.hypot(s.body.position.x - targetPos.x, s.body.position.y - targetPos.y) < 55) {
            this.damageBot(enemyBot, spec.damage, s.body.position);
            this.callbacks.onDamageDealt(bot.side, spec.damage);
            bot.sawTickMs = 360;
          } else if (
            enemyFighter.isAlive &&
            Math.hypot(s.body.position.x - enemyFighter.x, s.body.position.y - enemyFighter.y) < 46
          ) {
            const dealt = enemyFighter.applyHit('torso', spec.damage, { x: dir * 4.5, y: -2 });
            this.callbacks.onDamageDealt(bot.side, dealt);
            this.callbacks.onSpawnFloatingText({
              x: enemyFighter.x,
              y: enemyFighter.y - 36,
              vy: -1.0,
              text: `SAW -${dealt}`,
              color: '#f87171',
              lifeMs: 800,
              maxLifeMs: 800,
              scale: 1.05,
            });
            if (Math.random() < 0.35) {
              const intact = enemyFighter.getIntactLimbs();
              if (intact.length > 0) {
                enemyFighter.severPart(intact[Math.floor(Math.random() * intact.length)], {
                  x: dir * 5,
                  y: -4,
                });
              }
            }
            bot.sawTickMs = 420;
          }
        }
      }

      // 3. Ramming damage
      bot.ramTickMs = Math.max(0, bot.ramTickMs - dtMs);
      if (bot.ramTickMs <= 0 && root && Math.abs(root.velocity.x) > 2.6 && dist < 54) {
        const ramDmg = Math.round(Math.abs(root.velocity.x) * 2.5);
        if (enemyBot) {
          this.damageBot(enemyBot, ramDmg);
          this.callbacks.onDamageDealt(bot.side, ramDmg);
        } else if (enemyFighter.isAlive) {
          const dealt = enemyFighter.applyHit('torso', ramDmg, { x: dir * 5, y: -2.5 });
          this.callbacks.onDamageDealt(bot.side, dealt);
        }
        bot.ramTickMs = 700;
      }

      // 4. Toxic Gas Canister
      bot.gasCooldownMs = Math.max(0, bot.gasCooldownMs - dtMs);
      if (bot.gasParts.length > 0 && dist < 155 && bot.gasCooldownMs <= 0) {
        const gPart = bot.gasParts[0];
        const spec = getPartTierSpec('gas', gPart.tier);
        for (let i = -1; i <= 1; i++) {
          this.gasClouds.push({
            x: gPart.body.position.x + dir * 24 + i * 22,
            y: gPart.body.position.y - 12,
            vx: dir * 0.02 + (Math.random() - 0.5) * 0.02,
            vy: -0.008,
            radius: 36,
            damage: spec.damage,
            owner: bot.side,
            lifeMs: 4200,
            maxLifeMs: 4200,
            tickMs: 300,
          });
        }
        bot.gasCooldownMs = 4500;
      }

      // 5. Ticking Bomb Core
      if (bot.bombs.length > 0) {
        if (!bot.bombArmed && (dist < 115 || bot.hp < bot.maxHp * 0.28)) {
          bot.bombArmed = true;
          bot.bombTimerMs = 2500;
          this.callbacks.onSpawnFloatingText({
            x: botCenter.x,
            y: botCenter.y - 40,
            vy: -0.8,
            text: 'BOMB ARMED!',
            color: '#ef4444',
            lifeMs: 900,
            maxLifeMs: 900,
            scale: 1.1,
          });
        }

        if (bot.bombArmed) {
          bot.bombTimerMs -= dtMs;
          if (bot.bombTimerMs <= 0) {
            this.detonateBotBomb(bot, fighters, arena);
          }
        }
      }
    }

    // Update lingering Toxic Gas clouds
    for (let i = this.gasClouds.length - 1; i >= 0; i--) {
      const g = this.gasClouds[i];
      g.lifeMs -= dtMs;
      g.tickMs += dtMs;
      g.x += g.vx * dtMs;
      g.y += g.vy * dtMs;
      if (g.lifeMs <= 0) {
        this.gasClouds.splice(i, 1);
        continue;
      }

      if (g.tickMs >= 650) {
        g.tickMs = 0;
        const enemySide: Side = g.owner === 'player' ? 'ai' : 'player';
        const ef = fighters[enemySide];
        if (ef.isAlive && Math.hypot(ef.x - g.x, ef.y - g.y) <= g.radius + 20) {
          const dealt = ef.applyHit('torso', g.damage, { x: 0, y: -0.4 });
          this.callbacks.onDamageDealt(g.owner, dealt);
          this.callbacks.onSpawnFloatingText({
            x: ef.x,
            y: ef.y - 38,
            vy: -0.9,
            text: `GAS -${dealt}`,
            color: '#4ade80',
            lifeMs: 750,
            maxLifeMs: 750,
            scale: 0.95,
          });
        }
        const eb = this.getBot(enemySide);
        if (eb) {
          const ec = this.getBotCenter(eb);
          if (Math.hypot(ec.x - g.x, ec.y - g.y) <= g.radius + 28) {
            this.damageBot(eb, Math.round(g.damage * 0.6), ec);
          }
        }
      }
    }
  }

  private detonateBotBomb(
    bot: BattleBot,
    fighters: Record<Side, RagdollFighter>,
    arena: Arena
  ): void {
    const c = this.getBotCenter(bot);
    const tier = bot.bombs[0]?.tier ?? 1;
    const spec = getPartTierSpec('bomb', tier);
    const radius = 155;

    this.camera.triggerShake(12, 320);
    arena.deformTerrain(c.x, c.y, 'c4', 0, 1);

    const burst: Particle[] = [];
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7;
      burst.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 2,
        radius: 5 + Math.random() * 7,
        color: i % 2 === 0 ? '#fde047' : '#ef4444',
        alpha: 1,
        lifeMs: 450 + Math.random() * 300,
        maxLifeMs: 750,
        gravity: 0.08,
      });
    }
    this.callbacks.onSpawnParticles(burst);

    for (const side of ['player', 'ai'] as const) {
      const f = fighters[side];
      const d = Math.hypot(f.x - c.x, f.y - c.y);
      if (d <= radius) {
        const falloff = Math.max(0.3, 1 - d / radius);
        const dealt = f.applyHit('torso', spec.damage * falloff, { x: 0, y: 0 });
        f.applyExplosionImpulse(c.x, c.y, radius, 13);
        if (side !== bot.side) {
          this.callbacks.onDamageDealt(bot.side, dealt);
        }
        this.callbacks.onSpawnFloatingText({
          x: f.x,
          y: f.y - 45,
          vy: -1.2,
          text: `BOOM -${dealt}`,
          color: '#fb923c',
          lifeMs: 1100,
          maxLifeMs: 1100,
          scale: 1.25,
        });
      }
    }

    const enemyBot = this.getBot(bot.side === 'player' ? 'ai' : 'player');
    if (enemyBot) {
      const ec = this.getBotCenter(enemyBot);
      const d = Math.hypot(ec.x - c.x, ec.y - c.y);
      if (d <= radius) {
        this.damageBot(enemyBot, spec.damage * (1 - d / radius), ec);
      }
    }

    this.destroyBot(bot);
  }

  public render(ctx: CanvasRenderingContext2D): void {
    // Gas clouds
    for (const g of this.gasClouds) {
      const alpha = Math.min(0.65, (g.lifeMs / g.maxLifeMs) * 0.75);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const bot of this.bots) {
      if (!bot.isAlive) continue;

      // Frames
      for (const f of bot.frames) {
        const spec = getPartTierSpec('frame', f.tier);
        ctx.save();
        ctx.translate(f.body.position.x, f.body.position.y);
        ctx.rotate(f.body.angle);
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-f.length / 2, -5.5, f.length, 11, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Wheels (with Tier 1..5 styling)
      for (const w of bot.wheels) {
        const spec = getPartTierSpec('wheel', w.tier);
        ctx.save();
        ctx.translate(w.body.position.x, w.body.position.y);
        ctx.rotate(w.body.angle);

        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = w.tier >= 4 ? 3 : 2;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Spikes for Tier 3+
        if (w.tier >= 3) {
          ctx.fillStyle = spec.accent;
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * 16, Math.sin(a) * 16, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Spokes
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 1.8;
        for (let s = 0; s < 3; s++) {
          const a = (s * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(-Math.cos(a) * 12, -Math.sin(a) * 12);
          ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Engines
      for (const e of bot.engines) {
        const spec = getPartTierSpec('engine', e.tier);
        ctx.save();
        ctx.translate(e.body.position.x, e.body.position.y);
        ctx.rotate(e.body.angle);
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-12, -7, 24, 14, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = spec.accent;
        ctx.fillRect(-15, -4, 4, 8);
        ctx.restore();
      }

      // Star Sawblades
      for (const s of bot.saws) {
        const spec = getPartTierSpec('saw', s.tier);
        ctx.save();
        ctx.translate(s.body.position.x, s.body.position.y);
        ctx.rotate(s.body.angle);
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const spikes = 8;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? 18 : 9;
          const a = (i * Math.PI) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Gas Canisters
      for (const g of bot.gasParts) {
        const spec = getPartTierSpec('gas', g.tier);
        ctx.save();
        ctx.translate(g.body.position.x, g.body.position.y);
        ctx.rotate(g.body.angle);
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-9, -11, 18, 22, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Bomb Cores
      for (const b of bot.bombs) {
        const spec = getPartTierSpec('bomb', b.tier);
        ctx.save();
        ctx.translate(b.body.position.x, b.body.position.y);
        ctx.rotate(b.body.angle);
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (bot.bombArmed && Math.floor(bot.bombTimerMs / 160) % 2 === 0) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(0, 0, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Bot floating HP bar & bomb countdown
      const c = this.getBotCenter(bot);
      const hpRatio = Math.max(0, bot.hp / bot.maxHp);
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(c.x - 26, c.y - 54, 52, 6);
      ctx.fillStyle = bot.side === 'player' ? '#60a5fa' : '#f87171';
      ctx.fillRect(c.x - 25, c.y - 53, 50 * hpRatio, 4);
      if (bot.bombArmed) {
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ef4444';
        ctx.fillText(`${Math.ceil(bot.bombTimerMs / 1000)}`, c.x, c.y - 60);
      }
      ctx.restore();
    }
  }
}
