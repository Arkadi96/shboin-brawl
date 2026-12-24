import Matter from 'matter-js';
import { BLOCKS, ENGINE_CONFIG, WHEEL_CONFIG } from '../config/blocks';
import {
  AI_ZONE,
  GROUND_Y,
  MAX_PREP_ENGINES,
  MAX_PREP_STICKS,
  MAX_PREP_WHEELS,
  PLAYER_ZONE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants';
import type { MapDefinition } from '../config/maps';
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

export interface WheelPart {
  id: number;
  body: Matter.Body;
  side: Side;
  hp: number;
  maxHp: number;
  radius: number;
  attachedBlockId: number | null;
  constraint: Matter.Constraint | null;
}

export interface EnginePart {
  id: number;
  body: Matter.Body;
  side: Side;
  hp: number;
  maxHp: number;
  angleOffset: number;
  attachedBlockId: number | null;
  constraints: Matter.Constraint[];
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

export interface Tree {
  x: number;
  y: number;
  height: number;
  style: 'pine' | 'oak' | 'palm';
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
  public readonly map: MapDefinition;
  public readonly terrainPoints: TerrainPoint[] = [];
  public waterDepth!: Float32Array;
  public segmentBodies: Array<Matter.Body | null> = [];
  public readonly boundaryBodies: Matter.Body[] = [];

  public blocks: CoverBlock[] = [];
  public wheels: WheelPart[] = [];
  public engines: EnginePart[] = [];
  public nails: NailJoint[] = [];
  public trees: Tree[] = [];
  public birds: Bird[] = [];

  private prepHistory: Array<{ kind: 'stick' | 'wheel' | 'engine'; id: number }> = [];
  private nextBlockId = 1;
  private waterTime = 0;
  private exhaustTimerMs = 0;
  private onSpawnParticles: (particles: Particle[]) => void;

  constructor(
    world: Matter.World,
    map: MapDefinition,
    onSpawnParticles: (particles: Particle[]) => void
  ) {
    this.world = world;
    this.map = map;
    this.onSpawnParticles = onSpawnParticles;

    this.generateMapTerrain();
    this.initFluidWater();
    this.buildAllTerrainSegments();
    this.spawnTrees();
    this.spawnBirds();
  }

  private generateMapTerrain(): void {
    for (let x = -80; x <= WORLD_WIDTH + 80; x += TERRAIN_STEP) {
      const y = this.map.sampleHeight(x);
      this.terrainPoints.push({ x, y });
    }
  }

  private initFluidWater(): void {
    this.waterDepth = new Float32Array(this.terrainPoints.length);
    for (let i = 0; i < this.terrainPoints.length; i++) {
      const pt = this.terrainPoints[i];
      for (const lake of this.map.initialLakes) {
        if (pt.x >= lake.minX && pt.x <= lake.maxX) {
          const depth = Math.max(0, pt.y - lake.surfaceY);
          if (depth > this.waterDepth[i]) {
            this.waterDepth[i] = depth;
          }
        }
      }
    }
  }

  private updateWaterFlow(): void {
    const n = this.terrainPoints.length;
    if (n < 2) return;

    // 4 relaxation passes per frame so water flows smoothly into blasted voids/craters
    // while strictly conserving total water volume
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < n - 1; i++) {
        const dA = this.waterDepth[i];
        const dB = this.waterDepth[i + 1];
        if (dA <= 0.1 && dB <= 0.1) continue;

        const surfA = this.terrainPoints[i].y - dA;
        const surfB = this.terrainPoints[i + 1].y - dB;
        const diff = surfB - surfA; // positive means A's surface is higher than B's

        if (diff > 0.25 && dA > 0) {
          const flow = Math.min(dA, diff * 0.28);
          this.waterDepth[i] -= flow;
          this.waterDepth[i + 1] += flow;
        } else if (diff < -0.25 && dB > 0) {
          const flow = Math.min(dB, -diff * 0.28);
          this.waterDepth[i + 1] -= flow;
          this.waterDepth[i] += flow;
        }
      }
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

  public getWaterAt(x: number): { surfaceY: number; depth: number } | null {
    if (this.terrainPoints.length === 0) return null;
    const first = this.terrainPoints[0];
    const idx = Math.max(0, Math.min(this.terrainPoints.length - 1, Math.round((x - first.x) / TERRAIN_STEP)));
    const depth = this.waterDepth[idx];
    if (depth < 4) return null;
    return {
      surfaceY: this.terrainPoints[idx].y - depth,
      depth,
    };
  }

  public isInWater(x: number, y: number): boolean {
    const w = this.getWaterAt(x);
    if (!w) return false;
    return y > w.surfaceY && y < this.getTerrainHeight(x) + 14;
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
      friction: 1.0,
      frictionStatic: 2.5,
      restitution: 0.04,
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
      radius = 44;
      maxDepth = 34;
      centerX = impactX + Math.sign(dirX) * 12;
    } else if (style === 'crater') {
      radius = 86;
      maxDepth = 62;
    } else if (style === 'c4') {
      radius = 165;
      maxDepth = 145;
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
        const prevY = pt.y;
        const nextY = Math.min(WORLD_HEIGHT - 16, pt.y + carve);
        const delta = nextY - prevY;
        pt.y = nextY;
        // Keep water surface elevation constant when carving under existing water
        if (this.waterDepth[i] > 0) {
          this.waterDepth[i] += delta;
        }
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

    const count = style === 'c4' ? 28 : style === 'crater' ? 14 : 7;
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
        color: i % 2 === 0 ? '#5c4033' : this.map.grassColor,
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
      if (this.getWaterAt(x)) continue;
      const y = this.getTerrainHeight(x);
      const style: Tree['style'] =
        this.map.treeStyle === 'palm'
          ? 'palm'
          : this.map.treeStyle === 'pine'
            ? 'pine'
            : Math.random() < 0.55
              ? 'pine'
              : 'oak';
      this.trees.push({
        x,
        y,
        height: 46 + Math.random() * 28,
        style,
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
    this.updateWaterFlow();

    for (const b of this.birds) {
      b.x += b.dir * b.speed * dtMs;
      b.wingPhase += dtMs * 0.012;
      if (b.dir > 0 && b.x > WORLD_WIDTH + 60) b.x = -60;
      if (b.dir < 0 && b.x < -60) b.x = WORLD_WIDTH + 60;
    }
  }

  public updateEngines(dtMs: number, active: boolean): void {
    if (!active) {
      // Lock player wheels so they don't spin/roll unless an engine is pushing them
      for (const w of this.wheels) {
        if (w.side !== 'player') continue;
        Matter.Body.setAngularVelocity(w.body, 0);
        Matter.Body.setVelocity(w.body, {
          x: w.body.velocity.x * 0.65,
          y: w.body.velocity.y,
        });
      }
      return;
    }
    this.exhaustTimerMs += dtMs;
    const emitExhaust = this.exhaustTimerMs >= 45;
    if (emitExhaust) this.exhaustTimerMs = 0;

    for (const eng of this.engines) {
      if (eng.side !== 'player') continue;
      const angle = eng.body.angle;
      const fx = Math.cos(angle) * ENGINE_CONFIG.thrust;
      const fy = Math.sin(angle) * ENGINE_CONFIG.thrust;
      Matter.Body.applyForce(eng.body, eng.body.position, { x: fx, y: fy });

      if (emitExhaust) {
        const backX = eng.body.position.x - Math.cos(angle) * 16;
        const backY = eng.body.position.y - Math.sin(angle) * 16;
        this.onSpawnParticles([
          {
            x: backX + (Math.random() - 0.5) * 4,
            y: backY + (Math.random() - 0.5) * 4,
            vx: -Math.cos(angle) * (3.5 + Math.random() * 2),
            vy: -Math.sin(angle) * (3.5 + Math.random() * 2),
            radius: 3 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#fde047' : '#f97316',
            alpha: 0.95,
            lifeMs: 220,
            maxLifeMs: 220,
            gravity: -0.02,
          },
        ]);
      }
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
    if (side === 'player' && this.playerStickCount >= MAX_PREP_STICKS) {
      return null;
    }
    if (!this.canPlaceStick(side, x1, y1, x2, y2, fighterBodies)) {
      return null;
    }

    const cfg = BLOCKS.wood;
    const g = this.computeStickGeometry(x1, y1, x2, y2);

    const body = Matter.Bodies.rectangle(g.cx, g.cy, g.length, cfg.thickness, {
      angle: g.angle,
      density: cfg.density,
      friction: 1.0,
      frictionStatic: 2.0,
      frictionAir: 0.025,
      restitution: 0.03,
      collisionFilter: { group: side === 'player' ? -3 : -4 },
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
    if (side === 'player') {
      this.prepHistory.push({ kind: 'stick', id: block.id });
    }

    // 1. Ground nailing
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
          stiffness: 0.98,
          damping: 0.45,
        });
        const pinB = Matter.Constraint.create({
          bodyA: body,
          pointA: { x: a.local.x * 0.8, y: a.local.y * 0.8 },
          pointB: { x: g.cx + a.local.x * 0.8, y: g.cy + a.local.y * 0.8 },
          length: 0,
          stiffness: 0.96,
          damping: 0.45,
        });
        Matter.World.add(this.world, [pinA, pinB]);
        this.nails.push(
          { constraint: pinA, blockAId: block.id, blockBId: null, worldAnchor: { x: a.x, y: a.y } },
          { constraint: pinB, blockAId: block.id, blockBId: null, worldAnchor: { x: a.x, y: a.y } }
        );
      }
    }

    // 2. Rigid 2-point stick-to-stick nailing (eliminates wobbling!)
    const newEnds = [
      { x: g.x1, y: g.y1, local: { x: -Math.cos(g.angle) * (g.length * 0.46), y: -Math.sin(g.angle) * (g.length * 0.46) } },
      { x: g.x2, y: g.y2, local: { x: Math.cos(g.angle) * (g.length * 0.46), y: Math.sin(g.angle) * (g.length * 0.46) } },
    ];

    for (const other of this.blocks) {
      if (other.id === block.id || other.side !== side) continue;
      const oEnds = this.getStickEndpoints(other);
      const oCos = Math.cos(other.body.angle);
      const oSin = Math.sin(other.body.angle);
      const oHalf = other.width * 0.46;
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
            const c1 = Matter.Constraint.create({
              bodyA: body,
              pointA: na.local,
              bodyB: other.body,
              pointB: oa.local,
              length: 0,
              stiffness: 0.98,
              damping: 0.45,
            });
            // Second offset pin 10px inward to lock relative rotation rigidly
            const offA = { x: na.local.x * 0.78, y: na.local.y * 0.78 };
            const wxOff = g.cx + offA.x;
            const wyOff = g.cy + offA.y;
            const offB = { x: wxOff - other.body.position.x, y: wyOff - other.body.position.y };
            const c2 = Matter.Constraint.create({
              bodyA: body,
              pointA: offA,
              bodyB: other.body,
              pointB: offB,
              length: 0,
              stiffness: 0.96,
              damping: 0.45,
            });
            Matter.World.add(this.world, [c1, c2]);
            this.nails.push(
              { constraint: c1, blockAId: block.id, blockBId: other.id },
              { constraint: c2, blockAId: block.id, blockBId: other.id }
            );
            nailedToOther = true;
            break;
          }
        }
      }
    }

    return block;
  }

  private findNearestStick(x: number, y: number, side: Side, maxDist = 44): CoverBlock | null {
    let best: CoverBlock | null = null;
    let bestD = maxDist;
    for (const b of this.blocks) {
      if (b.side !== side) continue;
      const d = Math.hypot(b.body.position.x - x, b.body.position.y - y);
      const ends = this.getStickEndpoints(b);
      const dA = Math.hypot(ends.a.x - x, ends.a.y - y);
      const dB = Math.hypot(ends.b.x - x, ends.b.y - y);
      const minD = Math.min(d, dA, dB);
      if (minD < bestD) {
        bestD = minD;
        best = b;
      }
    }
    return best;
  }

  public placeWheel(side: Side, x: number, y: number, fighterBodies: Matter.Body[]): WheelPart | null {
    if (side === 'player' && this.playerWheelCount >= MAX_PREP_WHEELS) return null;
    const zone = side === 'player' ? PLAYER_ZONE : AI_ZONE;
    if (x < zone.minX || x > zone.maxX) return null;
    const gy = this.getTerrainHeight(x);
    const placeY = Math.min(y, gy - WHEEL_CONFIG.radius - 1);
    if (placeY < 130) return null;

    const testBounds: Matter.Bounds = {
      min: { x: x - WHEEL_CONFIG.radius, y: placeY - WHEEL_CONFIG.radius },
      max: { x: x + WHEEL_CONFIG.radius, y: placeY + WHEEL_CONFIG.radius },
    };
    for (const fb of fighterBodies) {
      if (Matter.Bounds.overlaps(testBounds, fb.bounds)) return null;
    }

    const body = Matter.Bodies.circle(x, placeY, WHEEL_CONFIG.radius, {
      density: WHEEL_CONFIG.density,
      friction: 1.0,
      frictionStatic: 2.0,
      frictionAir: 0.04,
      restitution: 0.05,
      collisionFilter: { group: side === 'player' ? -3 : -4 },
      label: 'wheel',
    });

    const host = this.findNearestStick(x, placeY, side, 48);
    let constraint: Matter.Constraint | null = null;
    if (host) {
      constraint = Matter.Constraint.create({
        bodyA: body,
        pointA: { x: 0, y: 0 },
        bodyB: host.body,
        pointB: { x: x - host.body.position.x, y: placeY - host.body.position.y },
        length: 0,
        stiffness: 0.85,
        damping: 0.5,
      });
      Matter.World.add(this.world, constraint);
    }

    const wheel: WheelPart = {
      id: this.nextBlockId++,
      body,
      side,
      hp: WHEEL_CONFIG.hp,
      maxHp: WHEEL_CONFIG.hp,
      radius: WHEEL_CONFIG.radius,
      attachedBlockId: host ? host.id : null,
      constraint,
    };

    this.wheels.push(wheel);
    Matter.World.add(this.world, body);
    if (side === 'player') {
      this.prepHistory.push({ kind: 'wheel', id: wheel.id });
    }
    return wheel;
  }

  public placeEngine(
    side: Side,
    x: number,
    y: number,
    angleDeg: number,
    fighterBodies: Matter.Body[]
  ): EnginePart | null {
    if (side === 'player' && this.playerEngineCount >= MAX_PREP_ENGINES) return null;
    const zone = side === 'player' ? PLAYER_ZONE : AI_ZONE;
    if (x < zone.minX || x > zone.maxX) return null;
    const gy = this.getTerrainHeight(x);
    const placeY = Math.min(y, gy - 12);
    if (placeY < 130) return null;

    const testBounds: Matter.Bounds = {
      min: { x: x - 14, y: placeY - 10 },
      max: { x: x + 14, y: placeY + 10 },
    };
    for (const fb of fighterBodies) {
      if (Matter.Bounds.overlaps(testBounds, fb.bounds)) return null;
    }

    const rad = (angleDeg * Math.PI) / 180;
    const body = Matter.Bodies.rectangle(x, placeY, ENGINE_CONFIG.width, ENGINE_CONFIG.height, {
      angle: rad,
      density: ENGINE_CONFIG.density,
      friction: 0.9,
      collisionFilter: { group: side === 'player' ? -3 : -4 },
      label: 'engine',
    });

    const host = this.findNearestStick(x, placeY, side, 48);
    const constraints: Matter.Constraint[] = [];
    if (host) {
      const c1 = Matter.Constraint.create({
        bodyA: body,
        pointA: { x: -6, y: 0 },
        bodyB: host.body,
        pointB: { x: x - 6 - host.body.position.x, y: placeY - host.body.position.y },
        length: 0,
        stiffness: 0.96,
        damping: 0.4,
      });
      const c2 = Matter.Constraint.create({
        bodyA: body,
        pointA: { x: 6, y: 0 },
        bodyB: host.body,
        pointB: { x: x + 6 - host.body.position.x, y: placeY - host.body.position.y },
        length: 0,
        stiffness: 0.96,
        damping: 0.4,
      });
      constraints.push(c1, c2);
      Matter.World.add(this.world, constraints);
    }

    const eng: EnginePart = {
      id: this.nextBlockId++,
      body,
      side,
      hp: ENGINE_CONFIG.hp,
      maxHp: ENGINE_CONFIG.hp,
      angleOffset: rad,
      attachedBlockId: host ? host.id : null,
      constraints,
    };

    this.engines.push(eng);
    Matter.World.add(this.world, body);
    if (side === 'player') {
      this.prepHistory.push({ kind: 'engine', id: eng.id });
    }
    return eng;
  }

  public get canUndoPrep(): boolean {
    return this.prepHistory.length > 0;
  }

  public get prepCount(): number {
    return this.prepHistory.length;
  }

  public get playerStickCount(): number {
    return this.blocks.filter((b) => b.side === 'player').length;
  }

  public get playerWheelCount(): number {
    return this.wheels.filter((w) => w.side === 'player').length;
  }

  public get playerEngineCount(): number {
    return this.engines.filter((e) => e.side === 'player').length;
  }

  public get hasPlayerEngines(): boolean {
    return this.engines.some((e) => e.side === 'player');
  }

  public undoLastPrepPart(): void {
    const last = this.prepHistory.pop();
    if (!last) return;
    if (last.kind === 'stick') {
      const b = this.blocks.find((x) => x.id === last.id);
      if (b) this.removeBlock(b);
    } else if (last.kind === 'wheel') {
      const idx = this.wheels.findIndex((x) => x.id === last.id);
      if (idx !== -1) this.removeWheel(this.wheels[idx]);
    } else if (last.kind === 'engine') {
      const idx = this.engines.findIndex((x) => x.id === last.id);
      if (idx !== -1) this.removeEngine(this.engines[idx]);
    }
  }

  public clearAllPrepParts(): void {
    while (this.prepHistory.length > 0) {
      this.undoLastPrepPart();
    }
  }

  private removeWheel(w: WheelPart): void {
    if (w.constraint) Matter.World.remove(this.world, w.constraint);
    Matter.World.remove(this.world, w.body);
    const idx = this.wheels.indexOf(w);
    if (idx !== -1) this.wheels.splice(idx, 1);
  }

  private removeEngine(e: EnginePart): void {
    for (const c of e.constraints) Matter.World.remove(this.world, c);
    Matter.World.remove(this.world, e.body);
    const idx = this.engines.indexOf(e);
    if (idx !== -1) this.engines.splice(idx, 1);
  }

  public removeBlock(block: CoverBlock): void {
    for (let i = this.nails.length - 1; i >= 0; i--) {
      const n = this.nails[i];
      if (n.blockAId === block.id || n.blockBId === block.id) {
        Matter.World.remove(this.world, n.constraint);
        this.nails.splice(i, 1);
      }
    }
    for (const w of this.wheels) {
      if (w.attachedBlockId === block.id && w.constraint) {
        Matter.World.remove(this.world, w.constraint);
        w.constraint = null;
        w.attachedBlockId = null;
      }
    }
    for (const e of this.engines) {
      if (e.attachedBlockId === block.id && e.constraints.length > 0) {
        for (const c of e.constraints) Matter.World.remove(this.world, c);
        e.constraints = [];
        e.attachedBlockId = null;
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

    this.placeStick('ai', leftWallX, leftY - 2, leftWallX, roofY, []);
    this.placeStick('ai', rightWallX, rightY - 2, rightWallX, roofY, []);
    this.placeStick('ai', leftWallX - 10, roofY, leftWallX + 80, roofY, []);
    this.placeStick('ai', leftWallX + 70, roofY, rightWallX + 10, roofY, []);

    const braceX = leftWallX - 58;
    const braceY = this.getTerrainHeight(braceX);
    this.placeStick('ai', braceX, braceY - 2, leftWallX, leftY - 75, []);
  }

  public render(ctx: CanvasRenderingContext2D, isVisible: (x: number, y: number) => boolean): void {
    // Ambient birds
    ctx.save();
    ctx.strokeStyle = this.map.birdColor;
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

    // Fluid water columns (renders dynamically wherever waterDepth > 2)
    this.renderFluidWater(ctx);

    // Curvy landscape polygon
    if (this.terrainPoints.length > 1) {
      const grad = ctx.createLinearGradient(0, 580, 0, WORLD_HEIGHT + 120);
      grad.addColorStop(0, this.map.terrainTopColor);
      grad.addColorStop(1, this.map.terrainBottomColor);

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

      ctx.strokeStyle = this.map.grassColor;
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
      } else if (t.style === 'palm') {
        ctx.fillStyle = '#65a30d';
        for (let a = -2; a <= 2; a++) {
          ctx.beginPath();
          ctx.ellipse(t.x + a * 9, t.y - t.height * 0.55 + Math.abs(a) * 4, 14, 5, a * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.height * 0.65, t.height * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderFluidWater(ctx: CanvasRenderingContext2D): void {
    const n = this.terrainPoints.length;
    let i = 0;
    while (i < n) {
      if (this.waterDepth[i] < 2) {
        i++;
        continue;
      }
      const start = Math.max(0, i - 1);
      while (i < n && this.waterDepth[i] >= 2) {
        i++;
      }
      const end = Math.min(n - 1, i);

      ctx.save();
      ctx.fillStyle = this.map.waterFill;
      ctx.beginPath();
      for (let k = start; k <= end; k++) {
        const pt = this.terrainPoints[k];
        const surfY = pt.y - this.waterDepth[k] + Math.sin(pt.x * 0.04 + this.waterTime) * 1.8;
        if (k === start) ctx.moveTo(pt.x, surfY);
        else ctx.lineTo(pt.x, surfY);
      }
      for (let k = end; k >= start; k--) {
        ctx.lineTo(this.terrainPoints[k].x, this.terrainPoints[k].y + 4);
      }
      ctx.closePath();
      ctx.fill();

      // Surface highlight
      ctx.strokeStyle = this.map.waterSurface;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let k = start; k <= end; k++) {
        const pt = this.terrainPoints[k];
        const surfY = pt.y - this.waterDepth[k] + Math.sin(pt.x * 0.04 + this.waterTime) * 1.8;
        if (k === start) ctx.moveTo(pt.x, surfY);
        else ctx.lineTo(pt.x, surfY);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  public renderBlocks(ctx: CanvasRenderingContext2D, enginesActive = false): void {
    // Sticks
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

    // Wheels
    for (const w of this.wheels) {
      ctx.save();
      ctx.translate(w.body.position.x, w.body.position.y);
      ctx.rotate(w.body.angle);

      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Spokes
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      for (let s = 0; s < 4; s++) {
        const a = (s * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * (w.radius - 4), -Math.sin(a) * (w.radius - 4));
        ctx.lineTo(Math.cos(a) * (w.radius - 4), Math.sin(a) * (w.radius - 4));
        ctx.stroke();
      }

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Reactive Engines
    for (const e of this.engines) {
      ctx.save();
      ctx.translate(e.body.position.x, e.body.position.y);
      ctx.rotate(e.body.angle);

      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-ENGINE_CONFIG.width / 2, -ENGINE_CONFIG.height / 2, ENGINE_CONFIG.width, ENGINE_CONFIG.height, 4);
      ctx.fill();
      ctx.stroke();

      // Nozzle tip
      ctx.fillStyle = enginesActive ? '#f97316' : '#dc2626';
      ctx.fillRect(-ENGINE_CONFIG.width / 2 - 4, -5, 5, 10);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(4, -3, 6, 6);
      ctx.restore();
    }

    // Metallic nail heads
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
