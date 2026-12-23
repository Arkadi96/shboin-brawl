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

export interface TerrainPoint {
  x: number;
  y: number;
}

const TERRAIN_STEP = 40;

export class Arena {
  public readonly world: Matter.World;
  public readonly terrainPoints: TerrainPoint[] = [];
  public readonly terrainBodies: Matter.Body[] = [];
  public blocks: CoverBlock[] = [];
  private nextBlockId = 1;
  private onSpawnParticles: (particles: Particle[]) => void;

  constructor(world: Matter.World, onSpawnParticles: (particles: Particle[]) => void) {
    this.world = world;
    this.onSpawnParticles = onSpawnParticles;

    this.generateRandomTerrain();
    this.buildTerrainPhysics();
  }

  private generateRandomTerrain(): void {
    // Randomize multi-frequency sine waves for unique hilly landscapes each match
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    const p3 = Math.random() * Math.PI * 2;
    const a1 = 38 + Math.random() * 28;
    const a2 = 18 + Math.random() * 18;
    const a3 = 8 + Math.random() * 10;
    const baseHeight = GROUND_Y - 45;

    for (let x = -80; x <= WORLD_WIDTH + 80; x += TERRAIN_STEP) {
      const n1 = Math.sin(x * 0.0028 + p1) * a1;
      const n2 = Math.sin(x * 0.0068 + p2) * a2;
      const n3 = Math.cos(x * 0.014 + p3) * a3;
      // Extra central ridge boost for tactical cover in no-man's land
      const centerDist = Math.abs(x - WORLD_WIDTH / 2);
      const centerHill = Math.max(0, 1 - centerDist / 380) * -28;
      const rawY = baseHeight + n1 + n2 + n3 + centerHill;
      const y = Math.max(610, Math.min(795, rawY));
      this.terrainPoints.push({ x, y });
    }
  }

  public getTerrainHeight(x: number): number {
    if (this.terrainPoints.length === 0) return GROUND_Y;
    const first = this.terrainPoints[0];
    const last = this.terrainPoints[this.terrainPoints.length - 1];
    if (x <= first.x) return first.y;
    if (x >= last.x) return last.y;

    const idx = Math.floor((x - first.x) / TERRAIN_STEP);
    const p0 = this.terrainPoints[Math.max(0, Math.min(this.terrainPoints.length - 2, idx))];
    const p1 = this.terrainPoints[Math.max(1, Math.min(this.terrainPoints.length - 1, idx + 1))];
    const t = (x - p0.x) / Math.max(1, p1.x - p0.x);
    return p0.y + (p1.y - p0.y) * t;
  }

  private buildTerrainPhysics(): void {
    const thickness = 220;
    for (let i = 0; i < this.terrainPoints.length - 1; i++) {
      const p0 = this.terrainPoints[i];
      const p1 = this.terrainPoints[i + 1];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      // Normal pointing downward into the earth
      const nx = -dy / len;
      const ny = dx / len;
      const cx = (p0.x + p1.x) * 0.5 + nx * (thickness * 0.5);
      const cy = (p0.y + p1.y) * 0.5 + ny * (thickness * 0.5);

      const seg = Matter.Bodies.rectangle(cx, cy, len + 4, thickness, {
        isStatic: true,
        angle,
        friction: 0.9,
        frictionStatic: 1.0,
        restitution: 0.08,
        label: 'ground',
      });
      this.terrainBodies.push(seg);
    }

    // Safety bottom floor & side boundary walls
    const bottomFloor = Matter.Bodies.rectangle(
      WORLD_WIDTH / 2,
      WORLD_HEIGHT + 160,
      WORLD_WIDTH + 400,
      120,
      { isStatic: true, label: 'ground' }
    );
    const leftWall = Matter.Bodies.rectangle(-40, WORLD_HEIGHT / 2, 80, WORLD_HEIGHT * 2, {
      isStatic: true,
      label: 'wall',
    });
    const rightWall = Matter.Bodies.rectangle(
      WORLD_WIDTH + 40,
      WORLD_HEIGHT / 2,
      80,
      WORLD_HEIGHT * 2,
      { isStatic: true, label: 'wall' }
    );

    this.terrainBodies.push(bottomFloor, leftWall, rightWall);
    Matter.World.add(this.world, this.terrainBodies);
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

    const groundAtX = this.getTerrainHeight(x);
    if (y + cfg.height / 2 > groundAtX + 6 || y - cfg.height / 2 < 120) {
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
    const frontX = aiX - 95;
    const frontY = this.getTerrainHeight(frontX);
    this.placeBlock('ai', frontX, frontY - 28, 'stone');
    this.placeBlock('ai', frontX, frontY - 84, 'stone');

    const sandX = frontX - 62;
    const sandY = this.getTerrainHeight(sandX);
    this.placeBlock('ai', sandX, sandY - 18, 'sandbag');
    this.placeBlock('ai', sandX, sandY - 54, 'sandbag');

    const backX = aiX + 75;
    const backY = this.getTerrainHeight(backX);
    this.placeBlock('ai', backX, backY - 23, 'wood');
    this.placeBlock('ai', backX, backY - 69, 'wood');
  }

  public render(ctx: CanvasRenderingContext2D, isVisible: (x: number, y: number) => boolean): void {
    // Curvy landscape polygon
    if (this.terrainPoints.length > 1) {
      const grad = ctx.createLinearGradient(0, 600, 0, WORLD_HEIGHT + 120);
      grad.addColorStop(0, '#364d36');
      grad.addColorStop(0.35, '#2a382b');
      grad.addColorStop(1, '#1a231c');

      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(this.terrainPoints[0].x, WORLD_HEIGHT + 140);
      for (const pt of this.terrainPoints) {
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(this.terrainPoints[this.terrainPoints.length - 1].x, WORLD_HEIGHT + 140);
      ctx.closePath();
      ctx.fill();

      // Grassy surface ridge
      ctx.strokeStyle = '#5a824e';
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      this.terrainPoints.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y + 3);
        else ctx.lineTo(pt.x, pt.y + 3);
      });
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
