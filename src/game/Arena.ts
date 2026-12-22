import Matter from 'matter-js';
import { BLOCKS } from '../config/blocks';
import { AI_ZONE, GROUND_Y, PLAYER_ZONE, WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants';
import type { BlockType, Particle, Side } from './types';

export interface CoverBlock {
  id: number;
  body: Matter.Body;
  type: BlockType;
  side: Side;
  hp: number;
  maxHp: number;
  width: number;
  height: number;
}

export class Arena {
  public readonly world: Matter.World;
  public readonly ground: Matter.Body;
  public readonly staticObstacles: Matter.Body[] = [];
  public blocks: CoverBlock[] = [];
  private nextBlockId = 1;
  private onSpawnParticles: (particles: Particle[]) => void;

  constructor(world: Matter.World, onSpawnParticles: (particles: Particle[]) => void) {
    this.world = world;
    this.onSpawnParticles = onSpawnParticles;

    // Ground
    this.ground = Matter.Bodies.rectangle(
      WORLD_WIDTH / 2,
      GROUND_Y + 60,
      WORLD_WIDTH + 200,
      120,
      {
        isStatic: true,
        friction: 0.9,
        restitution: 0.1,
        label: 'ground',
      }
    );

    // Side boundary walls
    const leftWall = Matter.Bodies.rectangle(-40, WORLD_HEIGHT / 2, 80, WORLD_HEIGHT * 2, {
      isStatic: true,
      label: 'wall',
    });
    const rightWall = Matter.Bodies.rectangle(
      WORLD_WIDTH + 40,
      WORLD_HEIGHT / 2,
      80,
      WORLD_HEIGHT * 2,
      {
        isStatic: true,
        label: 'wall',
      }
    );

    // Subtle no-man's-land terrain rocks in the center
    const centerRock1 = Matter.Bodies.polygon(1120, GROUND_Y - 20, 5, 34, {
      isStatic: true,
      friction: 0.8,
      label: 'terrain',
    });
    const centerRock2 = Matter.Bodies.polygon(1290, GROUND_Y - 26, 6, 42, {
      isStatic: true,
      friction: 0.8,
      label: 'terrain',
    });

    this.staticObstacles.push(centerRock1, centerRock2);

    Matter.World.add(this.world, [
      this.ground,
      leftWall,
      rightWall,
      ...this.staticObstacles,
    ]);
  }

  public canPlaceBlock(
    side: Side,
    x: number,
    y: number,
    blockType: BlockType,
    fighterBodies: Matter.Body[]
  ): boolean {
    const cfg = BLOCKS[blockType];
    const zone = side === 'player' ? PLAYER_ZONE : AI_ZONE;

    if (x - cfg.width / 2 < zone.minX || x + cfg.width / 2 > zone.maxX) {
      return false;
    }
    if (y + cfg.height / 2 > GROUND_Y + 2 || y - cfg.height / 2 < 120) {
      return false;
    }

    const testBounds: Matter.Bounds = {
      min: { x: x - cfg.width / 2 + 2, y: y - cfg.height / 2 + 2 },
      max: { x: x + cfg.width / 2 - 2, y: y + cfg.height / 2 - 2 },
    };

    for (const fb of fighterBodies) {
      if (Matter.Bounds.overlaps(testBounds, fb.bounds)) {
        return false;
      }
    }

    for (const b of this.blocks) {
      if (Matter.Bounds.overlaps(testBounds, b.body.bounds)) {
        return false;
      }
    }

    return true;
  }

  public placeBlock(side: Side, x: number, y: number, blockType: BlockType): CoverBlock {
    const cfg = BLOCKS[blockType];
    const body = Matter.Bodies.rectangle(x, y, cfg.width, cfg.height, {
      density: cfg.density,
      friction: 0.85,
      frictionStatic: 1.0,
      restitution: 0.05,
      label: 'block',
    });

    const block: CoverBlock = {
      id: this.nextBlockId++,
      body,
      type: blockType,
      side,
      hp: cfg.hp,
      maxHp: cfg.hp,
      width: cfg.width,
      height: cfg.height,
    };

    body.plugin = { block };
    this.blocks.push(block);
    Matter.World.add(this.world, body);
    return block;
  }

  public removeBlock(block: CoverBlock): void {
    const idx = this.blocks.indexOf(block);
    if (idx !== -1) {
      this.blocks.splice(idx, 1);
    }
    Matter.World.remove(this.world, block.body);
  }

  public damageBlock(block: CoverBlock, dmg: number): void {
    block.hp -= dmg;
    if (block.hp <= 0) {
      const cfg = BLOCKS[block.type];
      const debris: Particle[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.5 + Math.random() * 4.5;
        debris.push({
          x: block.body.position.x + (Math.random() - 0.5) * block.width * 0.5,
          y: block.body.position.y + (Math.random() - 0.5) * block.height * 0.5,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 2,
          radius: 3 + Math.random() * 4,
          color: cfg.color,
          alpha: 1,
          lifeMs: 450 + Math.random() * 250,
          maxLifeMs: 700,
          gravity: 0.18,
        });
      }
      this.onSpawnParticles(debris);
      this.removeBlock(block);
    }
  }

  public generateAIFort(aiX: number): void {
    // Front stone shield wall
    const frontX = aiX - 95;
    this.placeBlock('ai', frontX, GROUND_Y - 28, 'stone');
    this.placeBlock('ai', frontX, GROUND_Y - 84, 'stone');

    // Sandbag bunker base
    this.placeBlock('ai', frontX - 62, GROUND_Y - 18, 'sandbag');
    this.placeBlock('ai', frontX - 62, GROUND_Y - 54, 'sandbag');

    // Wood back/overhead cover
    this.placeBlock('ai', aiX + 75, GROUND_Y - 23, 'wood');
    this.placeBlock('ai', aiX + 75, GROUND_Y - 69, 'wood');
    this.placeBlock('ai', aiX - 35, GROUND_Y - 135, 'wood');
  }

  public render(ctx: CanvasRenderingContext2D, isVisible: (x: number, y: number) => boolean): void {
    // Ground
    ctx.fillStyle = '#2d3a2d';
    ctx.fillRect(-100, GROUND_Y, WORLD_WIDTH + 200, WORLD_HEIGHT - GROUND_Y + 120);
    ctx.fillStyle = '#476240';
    ctx.fillRect(-100, GROUND_Y, WORLD_WIDTH + 200, 14);

    // Center rocks
    for (const obs of this.staticObstacles) {
      ctx.save();
      ctx.fillStyle = '#535b63';
      ctx.strokeStyle = '#2f353b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      obs.vertices.forEach((v, i) => {
        if (i === 0) ctx.moveTo(v.x, v.y);
        else ctx.lineTo(v.x, v.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Destructible blocks
    for (const b of this.blocks) {
      if (b.side === 'ai' && !isVisible(b.body.position.x, b.body.position.y)) {
        continue;
      }

      const cfg = BLOCKS[b.type];
      const hpRatio = Math.max(0, b.hp / b.maxHp);

      ctx.save();
      ctx.translate(b.body.position.x, b.body.position.y);
      ctx.rotate(b.body.angle);

      ctx.fillStyle = cfg.color;
      ctx.strokeStyle = cfg.borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-b.width / 2, -b.height / 2, b.width, b.height, 4);
      ctx.fill();
      ctx.stroke();

      // Subtle damage cracks
      if (hpRatio < 0.7) {
        ctx.strokeStyle = 'rgba(20, 20, 20, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-b.width * 0.25, -b.height * 0.3);
        ctx.lineTo(0, 0);
        ctx.lineTo(b.width * 0.2, b.height * 0.25);
        if (hpRatio < 0.35) {
          ctx.moveTo(b.width * 0.2, -b.height * 0.25);
          ctx.lineTo(-b.width * 0.1, b.height * 0.3);
        }
        ctx.stroke();
      }

      ctx.restore();
    }
  }
}
