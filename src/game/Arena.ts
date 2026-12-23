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

export interface NailJoint {
  constraint: Matter.Constraint;
  blockAId: number;
  blockBId: number | null;
  worldAnchor?: { x: number; y: number };
}

export interface TerrainPoint {
  x: number;
  y: number;
}

export interface Lake {
  minX: number;
  maxX: number;
  surfaceY: number;
}

export interface Tree {
  x: number;
  y: number;
  height: number;
  style: 'pine' | 'oak';
  hp: number;
}

export interface Bird {
  x: number;
  y: number;
  speed: number;
  wingPhase: number;
  dir: -1 | 1;
}

const TERRAIN_STEP = 24;

export class Arena {
  public readonly world: Matter.World;
  public readonly waterLevel = 735;
  public readonly lakes: Lake[] = [];
  public readonly terrainPoints: TerrainPoint[] = [];
  public segmentBodies: Array<Matter.Body | null> = [];
  public readonly boundaryBodies: Matter.Body[] = [];
  public blocks: CoverBlock[] = [];
  public nails: NailJoint[] = [];
  public trees: Tree[] = [];
  public birds: Bird[] = [];

  private nextBlockId = 1;
  private waterTime = 0;
  private onSpawnParticles: (particles: Particle[]) => void;

  constructor(world: Matter.World, onSpawnParticles: (particles: Particle[]) => void) {
    this.world = world;
    this.onSpawnParticles = onSpawnParticles;

    this.generateRandomTerrain();
    this.buildAllTerrainSegments();
    this.spawnTrees();
    this.spawnBirds();
  }

  private generateRandomTerrain(): void {
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    const p3 = Math.random() * Math.PI * 2;
    const a1 = 36 + Math.random() * 26;
    const a2 = 16 + Math.random() * 16;
    const a3 = 7 + Math.random() * 8;
    const baseHeight = GROUND_Y - 58;

    const lake1X = 1040 + Math.random() * 320;
    const lake1Half = 145;
    this.lakes.push({
      minX: lake1X - lake1Half,
      maxX: lake1X + lake1Half,
      surfaceY: this.waterLevel,
    });

    const hasSecondLake = Math.random() < 0.55;
    const lake2X = Math.random() < 0.5 ? 730 + Math.random() * 70 : 1590 + Math.random() * 80;
    const lake2Half = 105;
    if (hasSecondLake) {
      this.lakes.push({
        minX: lake2X - lake2Half,
        maxX: lake2X + lake2Half,
        surfaceY: this.waterLevel,
      });
    }

    for (let x = -80; x <= WORLD_WIDTH + 80; x += TERRAIN_STEP) {
      const n1 = Math.sin(x * 0.0028 + p1) * a1;
      const n2 = Math.sin(x * 0.0068 + p2) * a2;
      const n3 = Math.cos(x * 0.014 + p3) * a3;
      let rawY = baseHeight + n1 + n2 + n3;

      const d1 = Math.abs(x - lake1X);
      if (d1 < lake1Half) {
        rawY += Math.cos((d1 / lake1Half) * (Math.PI / 2)) * 145;
      }
      if (hasSecondLake) {
        const d2 = Math.abs(x - lake2X);
        if (d2 < lake2Half) {
          rawY += Math.cos((d2 / lake2Half) * (Math.PI / 2)) * 135;
        }
      }

      const distPlayer = Math.abs(x - PLAYER_ZONE.spawnX);
      if (distPlayer < 160) {
        const blend = 1 - distPlayer / 160;
        rawY = rawY * (1 - blend * 0.75) + 695 * (blend * 0.75);
      }
      const distAi = Math.abs(x - AI_ZONE.spawnX);
      if (distAi < 160) {
        const blend = 1 - distAi / 160;
        rawY = rawY * (1 - blend * 0.75) + 695 * (blend * 0.75);
      }

      const y = Math.max(595, Math.min(WORLD_HEIGHT - 16, rawY));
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

  public getLakeAt(x: number): Lake | null {
    for (const lake of this.lakes) {
      if (x >= lake.minX && x <= lake.maxX) {
        return lake;
      }
    }
    return null;
  }

  public isInWater(x: number, y: number): boolean {
    const lake = this.getLakeAt(x);
    if (!lake) return false;
    return y > lake.surfaceY && y < this.getTerrainHeight(x) + 14;
  }

  private createSegmentBody(i: number): Matter.Body {
    const p0 = this.terrainPoints[i];
    const p1 = this.terrainPoints[i + 1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const thickness = 220;

    const nx = -dy / len;
    const ny = dx / len;
    const cx = (p0.x + p1.x) * 0.5 + nx * (thickness * 0.5);
    const cy = (p0.y + p1.y) * 0.5 + ny * (thickness * 0.5);

    return Matter.Bodies.rectangle(cx, cy, len + 4, thickness, {
      isStatic: true,
      angle,
      friction: 0.9,
      frictionStatic: 1.0,
      restitution: 0.08,
      label: 'ground',
    });
  }

  private buildAllTerrainSegments(): void {
    this.segmentBodies = [];
    const toAdd: Matter.Body[] = [];

    for (let i = 0; i < this.terrainPoints.length - 1; i++) {
      const seg = this.createSegmentBody(i);
      this.segmentBodies.push(seg);
      toAdd.push(seg);
    }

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

    this.boundaryBodies.push(bottomFloor, leftWall, rightWall);
    Matter.World.add(this.world, [...toAdd, ...this.boundaryBodies]);
  }

  public deformTerrain(
    impactX: number,
    _impactY: number,
    style: 'line' | 'crater' | 'c4',
    dirX = 0,
    _dirY = 1
  ): void {
    if (this.terrainPoints.length < 2) return;
    const firstX = this.terrainPoints[0].x;

    let radius = 34;
    let maxDepth = 22;
    let centerX = impactX;

    if (style === 'line') {
      radius = 34;
      maxDepth = 24;
      centerX = impactX + Math.sign(dirX) * 10;
    } else if (style === 'crater') {
      radius = 68;
      maxDepth = 46;
    } else if (style === 'c4') {
      radius = 112;
      maxDepth = 90;
    }

    const minIdx = Math.max(0, Math.floor((centerX - radius - firstX) / TERRAIN_STEP));
    const maxIdx = Math.min(
      this.terrainPoints.length - 1,
      Math.ceil((centerX + radius - firstX) / TERRAIN_STEP)
    );

    let modified = false;
    for (let i = minIdx; i <= maxIdx; i++) {
      const pt = this.terrainPoints[i];
      const dist = Math.abs(pt.x - centerX);
      if (dist >= radius) continue;

      const norm = 1 - dist / radius;
      let carve = 0;
      if (style === 'c4') {
        carve = maxDepth * Math.pow(norm, 1.65);
      } else if (style === 'line') {
        carve = maxDepth * Math.pow(norm, 0.9);
      } else {
        carve = maxDepth * Math.sqrt(Math.max(0, 1 - (dist / radius) * (dist / radius)));
      }

      if (carve > 1) {
        pt.y = Math.min(WORLD_HEIGHT - 16, pt.y + carve);
        modified = true;
      }
    }

    if (!modified) return;

    const segStart = Math.max(0, minIdx - 1);
    const segEnd = Math.min(this.segmentBodies.length - 1, maxIdx);
    for (let i = segStart; i <= segEnd; i++) {
      const old = this.segmentBodies[i];
      if (old) {
        Matter.World.remove(this.world, old);
      }
      const next = this.createSegmentBody(i);
      this.segmentBodies[i] = next;
      Matter.World.add(this.world, next);
    }

    // Remove ground nails whose earth was blown away
    for (let i = this.nails.length - 1; i >= 0; i--) {
      const nail = this.nails[i];
      if (nail.blockBId === null && nail.worldAnchor) {
        if (this.getTerrainHeight(nail.worldAnchor.x) > nail.worldAnchor.y + 22) {
          Matter.World.remove(this.world, nail.constraint);
          this.nails.splice(i, 1);
        }
      }
    }

    for (const b of this.blocks) {
      if (Math.abs(b.body.position.x - centerX) < radius + 80) {
        Matter.Sleeping.set(b.body, false);
      }
    }

    const count = style === 'c4' ? 18 : style === 'crater' ? 12 : 6;
    const dirt: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 2 + Math.random() * (style === 'c4' ? 6.5 : 4.2);
      dirt.push({
        x: centerX + (Math.random() - 0.5) * radius * 0.6,
        y: this.getTerrainHeight(centerX) - 6,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 1.5,
        radius: 2.5 + Math.random() * 3.5,
        color: i % 2 === 0 ? '#5c4033' : '#4d6b41',
        alpha: 1,
        lifeMs: 400 + Math.random() * 250,
        maxLifeMs: 650,
        gravity: 0.2,
      });
    }
    this.onSpawnParticles(dirt);

    for (let i = this.trees.length - 1; i >= 0; i--) {
      const t = this.trees[i];
      const newGround = this.getTerrainHeight(t.x);
      if (newGround > t.y + 18) {
        this.destroyTree(i);
      }
    }
  }

  private spawnTrees(): void {
    const count = 4 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const x = 220 + Math.random() * (WORLD_WIDTH - 440);
      if (Math.abs(x - PLAYER_ZONE.spawnX) < 120 || Math.abs(x - AI_ZONE.spawnX) < 120) {
        continue;
      }
      if (this.getLakeAt(x)) continue;
      const y = this.getTerrainHeight(x);
      if (y >= this.waterLevel - 12) continue;
      this.trees.push({
        x,
        y,
        height: 46 + Math.random() * 28,
        style: Math.random() < 0.55 ? 'pine' : 'oak',
        hp: 40,
      });
    }
  }

  private spawnBirds(): void {
    for (let i = 0; i < 3; i++) {
      const dir: -1 | 1 = Math.random() < 0.5 ? 1 : -1;
      this.birds.push({
        x: Math.random() * WORLD_WIDTH,
        y: 80 + Math.random() * 170,
        speed: 0.045 + Math.random() * 0.045,
        wingPhase: Math.random() * Math.PI * 2,
        dir,
      });
    }
  }

  public damageTreesInRadius(x: number, y: number, radius: number, dmg: number): void {
    for (let i = this.trees.length - 1; i >= 0; i--) {
      const t = this.trees[i];
      if (Math.hypot(t.x - x, t.y - t.height * 0.5 - y) <= radius) {
        t.hp -= dmg;
        if (t.hp <= 0) {
          this.destroyTree(i);
        }
      }
    }
  }

  private destroyTree(index: number): void {
    const t = this.trees[index];
    this.trees.splice(index, 1);
    const leaves: Particle[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4;
      leaves.push({
        x: t.x + (Math.random() - 0.5) * 20,
        y: t.y - t.height * (0.3 + Math.random() * 0.6),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 1.5,
        radius: 3 + Math.random() * 3,
        color: i % 3 === 0 ? '#78350f' : '#22c55e',
        alpha: 1,
        lifeMs: 500 + Math.random() * 300,
        maxLifeMs: 800,
        gravity: 0.12,
      });
    }
    this.onSpawnParticles(leaves);
  }

  public update(dtMs: number): void {
    this.waterTime += dtMs * 0.004;
    for (const b of this.birds) {
      b.x += b.dir * b.speed * dtMs;
      b.wingPhase += dtMs * 0.012;
      if (b.dir > 0 && b.x > WORLD_WIDTH + 60) b.x = -60;
      if (b.dir < 0 && b.x < -60) b.x = WORLD_WIDTH + 60;
    }
  }

  public getStickEndpoints(block: CoverBlock): { a: { x: number; y: number }; b: { x: number; y: number } } {
    const half = block.width * 0.5;
    const cos = Math.cos(block.body.angle);
    const sin = Math.sin(block.body.angle);
    return {
      a: { x: block.body.position.x - cos * half, y: block.body.position.y - sin * half },
      b: { x: block.body.position.x + cos * half, y: block.body.position.y + sin * half },
    };
  }

  public snapPoint(x: number, y: number, side: Side): { x: number; y: number; snapped: boolean } {
    const zone = side === 'player' ? PLAYER_ZONE : AI_ZONE;
    const clampedX = Math.max(zone.minX, Math.min(zone.maxX, x));
    const clampedY = Math.max(140, Math.min(WORLD_HEIGHT - 20, y));

    let bestX = clampedX;
    let bestY = clampedY;
    let bestDist = 22;
    let snapped = false;

    // 1. Snap to existing stick endpoints on the same side
    for (const b of this.blocks) {
      if (b.side !== side) continue;
      const ends = this.getStickEndpoints(b);
      for (const pt of [ends.a, ends.b]) {
        const d = Math.hypot(pt.x - clampedX, pt.y - clampedY);
        if (d < bestDist) {
          bestDist = d;
          bestX = pt.x;
          bestY = pt.y;
          snapped = true;
        }
      }
    }

    // 2. Snap to ground surface if close
    if (!snapped) {
      const gy = this.getTerrainHeight(clampedX);
      if (Math.abs(clampedY - gy) < 22) {
        bestY = gy - 4;
        snapped = true;
      }
    }

    return { x: bestX, y: bestY, snapped };
  }

  public computeStickGeometry(
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): { cx: number; cy: number; length: number; angle: number; x1: number; y1: number; x2: number; y2: number } {
    const cfg = BLOCKS.wood;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const rawLen = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    const length = Math.max(cfg.minLength, Math.min(cfg.maxLength, rawLen));
    const ex2 = x1 + Math.cos(angle) * length;
    const ey2 = y1 + Math.sin(angle) * length;
    return {
      cx: (x1 + ex2) * 0.5,
      cy: (y1 + ey2) * 0.5,
      length,
      angle,
      x1,
      y1,
      x2: ex2,
      y2: ey2,
    };
  }

  public canPlaceStick(
    side: Side,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    fighterBodies: Matter.Body[]
  ): boolean {
    const g = this.computeStickGeometry(x1, y1, x2, y2);
    const zone = side === 'player' ? PLAYER_ZONE : AI_ZONE;

    if (
      g.x1 < zone.minX ||
      g.x1 > zone.maxX ||
      g.x2 < zone.minX ||
      g.x2 > zone.maxX
    ) {
      return false;
    }

    const groundMid = this.getTerrainHeight(g.cx);
    if (g.cy > groundMid + 14 || g.cy < 120) {
      return false;
    }

    // Check overlap with fighters at a few sample points along the stick
    for (const t of [0.15, 0.5, 0.85]) {
      const sx = g.x1 + (g.x2 - g.x1) * t;
      const sy = g.y1 + (g.y2 - g.y1) * t;
      const ptBounds: Matter.Bounds = {
        min: { x: sx - 5, y: sy - 5 },
        max: { x: sx + 5, y: sy + 5 },
      };
      for (const fb of fighterBodies) {
        if (Matter.Bounds.overlaps(ptBounds, fb.bounds)) {
          return false;
        }
      }
    }

    return true;
  }

  public placeStick(
    side: Side,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    fighterBodies: Matter.Body[]
  ): CoverBlock | null {
    if (!this.canPlaceStick(side, x1, y1, x2, y2, fighterBodies)) {
      return null;
    }

    const cfg = BLOCKS.wood;
    const g = this.computeStickGeometry(x1, y1, x2, y2);

    const body = Matter.Bodies.rectangle(g.cx, g.cy, g.length, cfg.thickness, {
      angle: g.angle,
      density: cfg.density,
      friction: 0.9,
      frictionStatic: 1.0,
      restitution: 0.05,
      label: 'block',
    });

    const block: CoverBlock = {
      id: this.nextBlockId++,
      body,
      type: 'wood',
      side,
      hp: cfg.hp,
      maxHp: cfg.hp,
      width: g.length,
      height: cfg.thickness,
    };

    body.plugin = { block };
    this.blocks.push(block);
    Matter.World.add(this.world, body);

    // 1. Ground nailing: pin any endpoint or midpoint near ground with two offset anchors
    //    so angled sticks hold weight solidly!
    const anchors = [
      { x: g.x1, y: g.y1, local: { x: -Math.cos(g.angle) * (g.length * 0.45), y: -Math.sin(g.angle) * (g.length * 0.45) } },
      { x: g.x2, y: g.y2, local: { x: Math.cos(g.angle) * (g.length * 0.45), y: Math.sin(g.angle) * (g.length * 0.45) } },
    ];

    for (const a of anchors) {
      const gy = this.getTerrainHeight(a.x);
      if (a.y >= gy - 26) {
        const pinA = Matter.Constraint.create({
          bodyA: body,
          pointA: a.local,
          pointB: { x: a.x, y: a.y },
          length: 0,
          stiffness: 0.95,
          damping: 0.35,
        });
        const pinB = Matter.Constraint.create({
          bodyA: body,
          pointA: { x: a.local.x * 0.82, y: a.local.y * 0.82 },
          pointB: { x: g.cx + a.local.x * 0.82, y: g.cy + a.local.y * 0.82 },
          length: 0,
          stiffness: 0.92,
          damping: 0.35,
        });
        Matter.World.add(this.world, [pinA, pinB]);
        this.nails.push(
          { constraint: pinA, blockAId: block.id, blockBId: null, worldAnchor: { x: a.x, y: a.y } },
          { constraint: pinB, blockAId: block.id, blockBId: null, worldAnchor: { x: a.x, y: a.y } }
        );
      }
    }

    // 2. Stick-to-stick nailing at nearby endpoints/joints
    const newEnds = [
      { x: g.x1, y: g.y1, local: { x: -Math.cos(g.angle) * (g.length * 0.48), y: -Math.sin(g.angle) * (g.length * 0.48) } },
      { x: g.x2, y: g.y2, local: { x: Math.cos(g.angle) * (g.length * 0.48), y: Math.sin(g.angle) * (g.length * 0.48) } },
    ];

    for (const other of this.blocks) {
      if (other.id === block.id || other.side !== side) continue;
      const oEnds = this.getStickEndpoints(other);
      const oCos = Math.cos(other.body.angle);
      const oSin = Math.sin(other.body.angle);
      const oHalf = other.width * 0.48;
      const otherAnchors = [
        { x: oEnds.a.x, y: oEnds.a.y, local: { x: -oCos * oHalf, y: -oSin * oHalf } },
        { x: oEnds.b.x, y: oEnds.b.y, local: { x: oCos * oHalf, y: oSin * oHalf } },
        { x: other.body.position.x, y: other.body.position.y, local: { x: 0, y: 0 } },
      ];

      let nailedToOther = false;
      for (const na of newEnds) {
        if (nailedToOther) break;
        for (const oa of otherAnchors) {
          if (Math.hypot(na.x - oa.x, na.y - oa.y) < 26) {
            const c = Matter.Constraint.create({
              bodyA: body,
              pointA: na.local,
              bodyB: other.body,
              pointB: oa.local,
              length: 0,
              stiffness: 0.92,
              damping: 0.3,
            });
            Matter.World.add(this.world, c);
            this.nails.push({ constraint: c, blockAId: block.id, blockBId: other.id });
            nailedToOther = true;
            break;
          }
        }
      }
    }

    return block;
  }

  public removeBlock(block: CoverBlock): void {
    for (let i = this.nails.length - 1; i >= 0; i--) {
      const n = this.nails[i];
      if (n.blockAId === block.id || n.blockBId === block.id) {
        Matter.World.remove(this.world, n.constraint);
        this.nails.splice(i, 1);
      }
    }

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
          radius: 3 + Math.random() * 3.5,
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
    const leftWallX = aiX - 75;
    const rightWallX = aiX + 75;
    const leftY = this.getTerrainHeight(leftWallX);
    const rightY = this.getTerrainHeight(rightWallX);
    const roofY = Math.min(leftY, rightY) - 105;

    // Build a nailed wooden room/bunker around the AI fighter
    this.placeStick('ai', leftWallX, leftY - 2, leftWallX, roofY, []);
    this.placeStick('ai', rightWallX, rightY - 2, rightWallX, roofY, []);
    this.placeStick('ai', leftWallX - 10, roofY, leftWallX + 80, roofY, []);
    this.placeStick('ai', leftWallX + 70, roofY, rightWallX + 10, roofY, []);

    // Front angled shield brace
    const braceX = leftWallX - 58;
    const braceY = this.getTerrainHeight(braceX);
    this.placeStick('ai', braceX, braceY - 2, leftWallX, leftY - 75, []);
  }

  public render(ctx: CanvasRenderingContext2D, isVisible: (x: number, y: number) => boolean): void {
    // Ambient birds
    ctx.save();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    for (const b of this.birds) {
      const wingY = Math.sin(b.wingPhase) * 5;
      ctx.beginPath();
      ctx.moveTo(b.x - 8, b.y + wingY);
      ctx.quadraticCurveTo(b.x - 3, b.y - 4, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 3, b.y - 4, b.x + 8, b.y + wingY);
      ctx.stroke();
    }
    ctx.restore();

    // Local water lakes
    ctx.save();
    for (const lake of this.lakes) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.52)';
      ctx.fillRect(lake.minX, lake.surfaceY, lake.maxX - lake.minX, 170);

      ctx.strokeStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = lake.minX; x <= lake.maxX; x += 14) {
        const waveY = lake.surfaceY + Math.sin(x * 0.04 + this.waterTime) * 2;
        if (x === lake.minX) ctx.moveTo(x, waveY);
        else ctx.lineTo(x, waveY);
      }
      ctx.stroke();
    }
    ctx.restore();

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

    // Ambient trees
    for (const t of this.trees) {
      if (t.x >= 1150 && !isVisible(t.x, t.y - 30)) continue;
      ctx.save();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(t.x - 4, t.y - t.height * 0.45, 8, t.height * 0.48);

      if (t.style === 'pine') {
        ctx.fillStyle = '#15803d';
        ctx.beginPath();
        ctx.moveTo(t.x, t.y - t.height);
        ctx.lineTo(t.x - 18, t.y - t.height * 0.35);
        ctx.lineTo(t.x + 18, t.y - t.height * 0.35);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.height * 0.65, t.height * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  public renderBlocks(ctx: CanvasRenderingContext2D): void {
    for (const b of this.blocks) {
      const cfg = BLOCKS[b.type];
      const hpRatio = Math.max(0, b.hp / b.maxHp);

      ctx.save();
      ctx.translate(b.body.position.x, b.body.position.y);
      ctx.rotate(b.body.angle);

      ctx.fillStyle = cfg.color;
      ctx.strokeStyle = cfg.borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-b.width / 2, -b.height / 2, b.width, b.height, 3);
      ctx.fill();
      ctx.stroke();

      // Wood grain line
      ctx.strokeStyle = 'rgba(107, 66, 38, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-b.width * 0.42, 0);
      ctx.lineTo(b.width * 0.42, 0);
      ctx.stroke();

      if (hpRatio < 0.7) {
        ctx.strokeStyle = 'rgba(20, 20, 20, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-b.width * 0.15, -b.height * 0.4);
        ctx.lineTo(0, 0);
        ctx.lineTo(b.width * 0.15, b.height * 0.4);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Metallic nail heads at joints
    ctx.save();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    for (const n of this.nails) {
      const body = n.constraint.bodyA;
      const pt = n.constraint.pointA;
      if (!body || !pt) continue;
      const wx = body.position.x + pt.x;
      const wy = body.position.y + pt.y;
      ctx.beginPath();
      ctx.arc(wx, wy, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}
