import Matter from 'matter-js';
import { BLOCKS } from '../config/blocks';
import {
  AI_ZONE,
  PLAYER_ZONE,
  PREP_BUDGET,
  PREP_DURATION_SEC,
  TURN_BUDGET_BONUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants';
import { WEAPONS } from '../config/weapons';
import { AIController, type AIDecision } from './AIController';
import { Arena, type CoverBlock } from './Arena';
import { Camera } from './Camera';
import { FogOfWar } from './FogOfWar';
import type { ProfileStore } from './ProfileStore';
import { RagdollFighter } from './RagdollFighter';
import type {
  ActiveTool,
  BlockType,
  FloatingText,
  GameHudState,
  GamePhase,
  Particle,
  Side,
  WeaponId,
} from './types';
import { WeaponSystem } from './WeaponSystem';

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly profileStore: ProfileStore;
  private readonly onHudUpdate: (state: GameHudState) => void;

  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;

  private engine!: Matter.Engine;
  private arena!: Arena;
  private fog!: FogOfWar;
  private camera!: Camera;
  private player!: RagdollFighter;
  private ai!: RagdollFighter;
  private weapons!: WeaponSystem;
  private aiController = new AIController();

  private paused = true;
  private phase: GamePhase = 'PREP';
  private activeSide: Side = 'player';
  private turnNumber = 0;

  private prepTimeRemaining = PREP_DURATION_SEC;
  private turnTimeRemaining = 20;
  private budget = PREP_BUDGET;
  private prepPlacedBlocks: CoverBlock[] = [];
  private selectedBlock: BlockType | null = 'wood';
  private selectedWeapon: WeaponId | null = null;

  private playerAmmo: Record<WeaponId, number> = {
    arbalet: Infinity,
    gun: Infinity,
    shotgun: WEAPONS.shotgun.ammo,
    f1: WEAPONS.f1.ammo,
    c4: WEAPONS.c4.ammo,
  };

  private bannerText = 'PREPARE YOUR FORT';
  private winner: Side | 'draw' | null = null;
  private winReason = '';
  private coinDelta = 0;

  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  // Pointer gesture state (used for both Slingshot Shoot and Swipe Move/Jump)
  private isPointerDown = false;
  private dragStart = { x: 0, y: 0 };
  private dragCurrent = { x: 0, y: 0 };
  private aimPower = 0;
  private aimValid = false;
  private moveDir: -1 | 0 | 1 = 0;
  private jumpTriggeredInSwipe = false;

  // AI active turn state
  private aiPlan: AIDecision | null = null;
  private aiActionTimerMs = 0;
  private aiMoving = false;
  private aiLastX = 0;

  private rafId = 0;
  private lastTime = 0;
  private lastHudPush = 0;
  private postFlightSide: Side = 'player';

  constructor(
    canvas: HTMLCanvasElement,
    profileStore: ProfileStore,
    onHudUpdate: (state: GameHudState) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.profileStore = profileStore;
    this.onHudUpdate = onHudUpdate;

    this.initMatch(true);
    this.bindInput();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
    this.minimapCtx = canvas ? canvas.getContext('2d') : null;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.syncPlayerSkins();
    }
  }

  public syncPlayerSkins(): void {
    if (this.player) {
      this.player.equippedSkins = { ...this.profileStore.getProfile().equipped };
    }
  }

  public initMatch(startPaused = false): void {
    this.paused = startPaused;
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
    });

    this.particles = [];
    this.floatingTexts = [];
    this.prepPlacedBlocks = [];

    this.fog = new FogOfWar();
    this.camera = new Camera();
    this.camera.setViewport(this.canvas.clientWidth || 800, this.canvas.clientHeight || 450);

    this.arena = new Arena(this.engine.world, (p) => this.particles.push(...p));
    const playerGroundY = this.arena.getTerrainHeight(PLAYER_ZONE.spawnX);
    const aiGroundY = this.arena.getTerrainHeight(AI_ZONE.spawnX);

    this.player = new RagdollFighter('player', PLAYER_ZONE.spawnX, playerGroundY);
    this.ai = new RagdollFighter('ai', AI_ZONE.spawnX, aiGroundY);
    this.syncPlayerSkins();

    Matter.World.add(this.engine.world, [this.player.composite, this.ai.composite]);
    this.arena.generateAIFort(AI_ZONE.spawnX);

    this.weapons = new WeaponSystem(
      this.engine,
      this.arena,
      this.fog,
      this.camera,
      { player: this.player, ai: this.ai },
      {
        onSpawnParticles: (p) => this.particles.push(...p),
        onSpawnFloatingText: (t) => this.floatingTexts.push(t),
        onDamageDealt: (attacker, amount) => {
          if (attacker === 'player') this.player.damageDealt += amount;
          else this.ai.damageDealt += amount;
        },
      }
    );

    this.aiController.reset();

    this.phase = 'PREP';
    this.activeSide = 'player';
    this.turnNumber = 0;
    this.prepTimeRemaining = PREP_DURATION_SEC;
    this.turnTimeRemaining = this.profileStore.getProfile().settings.turnTimeSec;
    this.budget = PREP_BUDGET;
    this.selectedBlock = 'wood';
    this.selectedWeapon = null;
    this.playerAmmo = {
      arbalet: Infinity,
      gun: Infinity,
      shotgun: WEAPONS.shotgun.ammo,
      f1: WEAPONS.f1.ammo,
      c4: WEAPONS.c4.ammo,
    };

    this.bannerText = 'PREPARE YOUR FORT';
    this.winner = null;
    this.winReason = '';
    this.coinDelta = 0;
    this.isPointerDown = false;
    this.aimValid = false;
    this.moveDir = 0;
    this.aiPlan = null;

    this.camera.focusZone('player');
    this.pushHud(true);
  }

  public startBattleFromPrep(): void {
    if (this.phase !== 'PREP') return;
    this.turnNumber = 1;
    this.selectedBlock = null;
    this.selectedWeapon = null;

    const playerStarts = Math.random() < 0.5;
    if (playerStarts) {
      this.beginPlayerTurn('COIN FLIP: YOU GO FIRST!');
    } else {
      this.beginAITurn('COIN FLIP: ENEMY GOES FIRST!');
    }
  }

  public selectBlock(blockType: BlockType): void {
    if (this.phase === 'PREP') {
      this.selectedBlock = blockType;
      this.pushHud(true);
      return;
    }
    if (this.phase !== 'PLAYER_TURN') return;
    this.selectedBlock = this.selectedBlock === blockType ? null : blockType;
    this.selectedWeapon = null;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.pushHud(true);
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (this.phase !== 'PLAYER_TURN') return;
    if (this.playerAmmo[weaponId] <= 0) return;

    this.selectedWeapon = this.selectedWeapon === weaponId ? null : weaponId;
    this.selectedBlock = null;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.pushHud(true);
  }

  public undoPrepBlock(): void {
    if (this.phase !== 'PREP' || this.prepPlacedBlocks.length === 0) return;
    const last = this.prepPlacedBlocks.pop()!;
    this.arena.removeBlock(last);
    this.budget += BLOCKS[last.type].cost;
    this.pushHud(true);
  }

  public endPlayerTurn(): void {
    if (this.phase !== 'PLAYER_TURN') return;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.advanceTurn('player');
  }

  public scrubCameraFromMinimap(normX: number): void {
    const clamped = Math.max(0, Math.min(1, normX));
    this.camera.panToWorldX(clamped * WORLD_WIDTH, true);
  }

  private getActiveTool(): ActiveTool {
    if (this.selectedWeapon) return 'SHOOT';
    if (this.selectedBlock) return 'BUILD';
    return 'MOVE';
  }

  private beginPlayerTurn(banner = 'YOUR TURN'): void {
    this.phase = 'PLAYER_TURN';
    this.activeSide = 'player';
    this.selectedBlock = null;
    this.selectedWeapon = null;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.budget += TURN_BUDGET_BONUS;
    this.turnTimeRemaining = this.profileStore.getProfile().settings.turnTimeSec;
    this.bannerText = banner;
    this.camera.focusZone('player');
    this.pushHud(true);
  }

  private beginAITurn(banner = 'ENEMY TURN'): void {
    this.phase = 'AI_TURN';
    this.activeSide = 'ai';
    this.moveDir = 0;
    this.isPointerDown = false;
    this.bannerText = banner;
    this.camera.focusZone('ai');

    this.aiPlan = this.aiController.planTurn(this.ai, this.player, this.arena, this.turnNumber);
    this.aiMoving = this.aiPlan.moveTargetX !== null;
    this.aiActionTimerMs = this.aiMoving ? 950 : 650;
    this.aiLastX = this.ai.x;

    this.pushHud(true);
  }

  private executeAIShot(): void {
    if (!this.aiPlan) {
      this.advanceTurn('ai');
      return;
    }

    if (this.aiPlan.type === 'REINFORCE') {
      this.floatingTexts.push({
        x: this.ai.x,
        y: this.ai.y - 45,
        vy: -0.9,
        text: 'ENEMY REINFORCED',
        color: '#93c5fd',
        lifeMs: 1000,
        maxLifeMs: 1000,
        scale: 1,
      });
      this.advanceTurn('ai');
      return;
    }

    // Recompute shot from AI's actual final position after moving
    const shot = this.aiController.computeShot(this.ai.x, this.ai.y, this.player, this.turnNumber);
    const wId = this.aiPlan.weaponId ?? shot.weaponId;
    this.ai.setAimAngle(shot.angle);
    this.aiController.consumeAmmo(wId);

    const origin = this.ai.getWeaponOrigin();
    this.weapons.fire('ai', wId, origin, shot.angle, shot.power);

    this.phase = 'PROJECTILE_FLIGHT';
    this.postFlightSide = 'ai';
    this.bannerText = `ENEMY FIRED ${WEAPONS[wId].shortName.toUpperCase()}`;
    this.aiPlan = null;
    this.pushHud(true);
  }

  private advanceTurn(justActed: Side): void {
    if (this.checkGameOver()) return;

    this.turnNumber += 1;
    if (justActed === 'player') {
      this.beginAITurn();
    } else {
      this.beginPlayerTurn();
    }
  }

  private checkGameOver(): boolean {
    if (!this.player.isAlive && !this.ai.isAlive) {
      this.finishMatch('draw', 'Double knockout!');
      return true;
    }
    if (!this.ai.isAlive) {
      this.finishMatch('player', 'Enemy eliminated!');
      return true;
    }
    if (!this.player.isAlive) {
      this.finishMatch('ai', 'You were eliminated!');
      return true;
    }
    return false;
  }

  private finishMatch(winner: Side | 'draw', reason: string): void {
    this.phase = 'GAME_OVER';
    this.winner = winner;
    this.winReason = reason;
    this.bannerText = winner === 'player' ? 'VICTORY!' : winner === 'ai' ? 'DEFEAT!' : 'DRAW!';
    this.coinDelta = this.profileStore.recordMatchResult(winner);
    this.pushHud(true);
  }

  private bindInput(): void {
    const getCanvasPos = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.paused) return;
      const pos = getCanvasPos(e);

      // PREP or BUILD mode: tap to place block
      if (
        (this.phase === 'PREP' && this.selectedBlock) ||
        (this.phase === 'PLAYER_TURN' && this.selectedBlock)
      ) {
        const world = this.camera.screenToWorld(pos.x, pos.y);
        this.tryPlacePlayerBlock(world.x, world.y);
        return;
      }

      if (this.phase !== 'PLAYER_TURN') return;

      this.canvas.setPointerCapture(e.pointerId);
      this.isPointerDown = true;
      this.dragStart = pos;
      this.dragCurrent = pos;
      this.aimValid = false;
      this.aimPower = 0;
      this.jumpTriggeredInSwipe = false;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isPointerDown || this.paused) return;
      this.dragCurrent = getCanvasPos(e);

      if (this.selectedWeapon) {
        // SHOOT mode: slingshot drag-back
        const dx = this.dragStart.x - this.dragCurrent.x;
        const dy = this.dragStart.y - this.dragCurrent.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 18) {
          this.aimValid = false;
          this.aimPower = 0;
        } else {
          this.aimValid = true;
          this.aimPower = Math.min(1, Math.max(0.22, dist / 160));
          this.player.setAimAngle(Math.atan2(dy, dx));
        }
      } else if (!this.selectedBlock && this.phase === 'PLAYER_TURN') {
        // FREE MOVE mode: swipe left/right to move, slide up to jump
        const dx = this.dragCurrent.x - this.dragStart.x;
        const dy = this.dragCurrent.y - this.dragStart.y;

        if (dx > 16) this.moveDir = 1;
        else if (dx < -16) this.moveDir = -1;
        else this.moveDir = 0;

        if (dy < -36 && !this.jumpTriggeredInSwipe) {
          this.jumpTriggeredInSwipe = true;
          this.player.jump(this.arena.getTerrainHeight(this.player.x));
        }
      }
    });

    const endPointer = () => {
      if (!this.isPointerDown) return;
      this.isPointerDown = false;
      this.moveDir = 0;

      if (this.aimValid && this.phase === 'PLAYER_TURN' && this.selectedWeapon) {
        const wId = this.selectedWeapon;
        if (this.playerAmmo[wId] > 0) {
          if (Number.isFinite(this.playerAmmo[wId])) {
            this.playerAmmo[wId] -= 1;
          }
          const origin = this.player.getWeaponOrigin();
          this.weapons.fire('player', wId, origin, this.player.aimAngle, this.aimPower);
          this.phase = 'PROJECTILE_FLIGHT';
          this.postFlightSide = 'player';
          this.selectedWeapon = null;
          this.bannerText = `FIRED ${WEAPONS[wId].shortName.toUpperCase()}`;
          this.pushHud(true);
        }
      }
      this.aimValid = false;
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }

  private tryPlacePlayerBlock(worldX: number, worldY: number): void {
    if (!this.selectedBlock) return;
    const cfg = BLOCKS[this.selectedBlock];
    if (this.budget < cfg.cost) {
      this.floatingTexts.push({
        x: worldX,
        y: worldY - 12,
        vy: -0.8,
        text: 'NOT ENOUGH BUDGET',
        color: '#f87171',
        lifeMs: 800,
        maxLifeMs: 800,
        scale: 0.9,
      });
      return;
    }

    const groundAtX = this.arena.getTerrainHeight(worldX);
    let placeY = worldY;
    if (Math.abs(placeY - (groundAtX - cfg.height / 2)) < 32) {
      placeY = groundAtX - cfg.height / 2;
    }

    const fighterBodies = [...this.player.parts, ...this.ai.parts];
    if (!this.arena.canPlaceBlock('player', worldX, placeY, this.selectedBlock, fighterBodies)) {
      return;
    }

    const block = this.arena.placeBlock('player', worldX, placeY, this.selectedBlock);
    this.budget -= cfg.cost;
    if (this.phase === 'PREP') {
      this.prepPlacedBlocks.push(block);
    }
    this.pushHud(true);
  }

  private handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.camera.setViewport(w, h);
    if (this.phase !== 'PROJECTILE_FLIGHT') {
      this.camera.focusZone(this.phase === 'AI_TURN' ? 'ai' : 'player');
    }
  };

  private loop = (now: number): void => {
    const dtMs = Math.min(33.3, Math.max(1, now - this.lastTime));
    this.lastTime = now;

    if (!this.paused) {
      this.update(dtMs);
    }
    this.render();
    this.renderMinimap();

    if (!this.paused && now - this.lastHudPush > 120) {
      this.pushHud(false);
      this.lastHudPush = now;
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dtMs: number): void {
    // Prep countdown
    if (this.phase === 'PREP') {
      this.prepTimeRemaining = Math.max(0, this.prepTimeRemaining - dtMs / 1000);
      if (this.prepTimeRemaining <= 0) {
        this.startBattleFromPrep();
      }
    }

    // Player turn timer & free-move controls
    if (this.phase === 'PLAYER_TURN') {
      this.turnTimeRemaining = Math.max(0, this.turnTimeRemaining - dtMs / 1000);
      if (this.turnTimeRemaining <= 0) {
        this.endPlayerTurn();
        return;
      }

      if (!this.selectedWeapon && !this.selectedBlock && this.moveDir !== 0) {
        this.player.move(this.moveDir);
        // Keep camera gently following player if they walk far
        this.camera.follow(this.player.x + 110, this.player.y - 60, this.camera.zoom);
      }
    }

    // AI active movement + attack
    if (this.phase === 'AI_TURN' && this.aiPlan) {
      this.aiActionTimerMs -= dtMs;
      if (this.aiMoving && this.aiPlan.moveTargetX !== null) {
        const diff = this.aiPlan.moveTargetX - this.ai.x;
        if (Math.abs(diff) > 16 && this.aiActionTimerMs > 280) {
          const dir: -1 | 1 = diff > 0 ? 1 : -1;
          this.ai.move(dir);
          // Jump if stuck against a block or steep hill
          if (Math.abs(this.ai.x - this.aiLastX) < 0.25 && Math.random() < 0.12) {
            this.ai.jump(this.arena.getTerrainHeight(this.ai.x));
          }
          this.aiLastX = this.ai.x;
        } else {
          this.aiMoving = false;
        }
      }

      if (this.aiActionTimerMs <= 0) {
        this.executeAIShot();
      }
    }

    this.player.update(dtMs);
    this.ai.update(dtMs);

    this.weapons.applyProjectileGravity();
    Matter.Engine.update(this.engine, 1000 / 60);
    this.weapons.update(dtMs);

    if (this.phase === 'PROJECTILE_FLIGHT') {
      const lead = this.weapons.getLeadProjectilePosition();
      if (lead) {
        this.camera.follow(lead.x, Math.min(lead.y, 700), 0.85);
      }
      if (!this.weapons.hasActiveProjectiles) {
        this.advanceTurn(this.postFlightSide);
      }
    }

    this.camera.update(dtMs);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.lifeMs -= dtMs;
      if (p.lifeMs <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.alpha = p.lifeMs / p.maxLifeMs;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.lifeMs -= dtMs;
      if (t.lifeMs <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy;
    }
  }

  private render(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const ctx = this.ctx;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.65, '#1e293b');
    sky.addColorStop(1, '#334155');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    this.camera.applyTransform(ctx);

    // Build zone highlight during PREP or BUILD
    if (
      (this.phase === 'PREP' || this.phase === 'PLAYER_TURN') &&
      this.selectedBlock !== null
    ) {
      ctx.save();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.fillRect(PLAYER_ZONE.minX, 140, PLAYER_ZONE.maxX - PLAYER_ZONE.minX, 660);
      ctx.strokeRect(PLAYER_ZONE.minX, 140, PLAYER_ZONE.maxX - PLAYER_ZONE.minX, 660);
      ctx.restore();
    }

    this.arena.render(ctx, (x, y) => this.fog.isVisible(x, y));

    this.player.render(
      ctx,
      this.phase === 'PLAYER_TURN' && this.selectedWeapon !== null,
      this.selectedWeapon
    );

    if (this.fog.isVisible(this.ai.x, this.ai.y) || !this.ai.isAlive) {
      this.ai.render(ctx, this.phase === 'AI_TURN', 'arbalet');
    }

    this.weapons.render(ctx);

    if (
      this.isPointerDown &&
      this.aimValid &&
      this.selectedWeapon &&
      this.profileStore.getProfile().settings.showTrajectory
    ) {
      this.renderAimPreview(ctx);
    }

    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.fog.render(ctx);

    for (const t of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.lifeMs / 350);
      ctx.font = `700 ${Math.round(16 * t.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.restore();

    // Screen-space gesture indicator
    if (this.isPointerDown && this.phase === 'PLAYER_TURN') {
      if (this.selectedWeapon) {
        ctx.save();
        ctx.strokeStyle = this.aimValid ? 'rgba(250, 204, 21, 0.85)' : 'rgba(148, 163, 184, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(this.dragStart.x, this.dragStart.y);
        ctx.lineTo(this.dragCurrent.x, this.dragCurrent.y);
        ctx.stroke();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
        ctx.beginPath();
        ctx.arc(this.dragStart.x, this.dragStart.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (this.aimValid) {
          ctx.font = '700 13px system-ui, sans-serif';
          ctx.fillStyle = '#fde047';
          ctx.fillText(`${Math.round(this.aimPower * 100)}%`, this.dragStart.x + 14, this.dragStart.y - 12);
        }
        ctx.restore();
      } else if (!this.selectedBlock) {
        // Free-move joystick hint
        ctx.save();
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.65)';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.dragStart.x, this.dragStart.y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(96, 165, 250, 0.9)';
        ctx.beginPath();
        ctx.arc(this.dragCurrent.x, this.dragCurrent.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private renderMinimap(): void {
    const canvas = this.minimapCanvas;
    const ctx = this.minimapCtx;
    if (!canvas || !ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / WORLD_WIDTH;
    const sy = h / WORLD_HEIGHT;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Terrain silhouette
    if (this.arena.terrainPoints.length > 1) {
      ctx.fillStyle = '#365336';
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (const pt of this.arena.terrainPoints) {
        ctx.lineTo(pt.x * sx, pt.y * sy);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }

    // Blocks
    for (const b of this.arena.blocks) {
      if (b.side === 'ai' && !this.fog.isVisible(b.body.position.x, b.body.position.y)) continue;
      ctx.fillStyle = b.side === 'player' ? '#60a5fa' : '#f87171';
      ctx.fillRect(b.body.position.x * sx - 2, b.body.position.y * sy - 2, 4, 4);
    }

    // Player dot
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(this.player.x * sx, this.player.y * sy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // AI dot if discovered
    if (this.fog.isVisible(this.ai.x, this.ai.y) || !this.ai.isAlive) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(this.ai.x * sx, this.ai.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Projectiles
    ctx.fillStyle = '#fde047';
    for (const p of this.weapons.projectiles) {
      ctx.beginPath();
      ctx.arc(p.body.position.x * sx, p.body.position.y * sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Unexplored fog tint on right half
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    if (!this.fog.isVisible(AI_ZONE.spawnX, 650)) {
      ctx.fillRect(1150 * sx, 0, w - 1150 * sx, h);
    }

    // Camera viewport box
    const vp = this.camera.getViewportWorldBounds();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      Math.max(0, vp.left * sx),
      Math.max(0, vp.top * sy),
      Math.min(w, vp.width * sx),
      Math.min(h, vp.height * sy)
    );
  }

  private renderAimPreview(ctx: CanvasRenderingContext2D): void {
    if (!this.selectedWeapon) return;
    const cfg = WEAPONS[this.selectedWeapon];
    const origin = this.player.getWeaponOrigin();
    const speed = cfg.speed * this.aimPower;
    let vx = Math.cos(this.player.aimAngle) * speed;
    let vy = Math.sin(this.player.aimAngle) * speed;
    let px = origin.x;
    let py = origin.y;
    const gravity = 0.278 * cfg.gravityScale;

    ctx.save();
    for (let step = 1; step <= 26; step++) {
      vy += gravity;
      px += vx;
      py += vy;
      if (step % 2 === 0) {
        ctx.fillStyle = `rgba(253, 224, 71, ${(1 - step / 30).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private pushHud(force: boolean): void {
    if (!force && this.phase === 'GAME_OVER') return;
    const profile = this.profileStore.getProfile();
    this.onHudUpdate({
      phase: this.phase,
      activeTool: this.getActiveTool(),
      turnNumber: this.turnNumber,
      turnTimeRemaining: Math.ceil(this.turnTimeRemaining),
      turnDurationSec: profile.settings.turnTimeSec,
      activeSide: this.activeSide,
      prepTimeRemaining: Math.ceil(this.prepTimeRemaining),
      budget: this.budget,
      selectedBlock: this.selectedBlock,
      selectedWeapon: this.selectedWeapon,
      playerAmmo: { ...this.playerAmmo },
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      playerDamageDealt: this.player.damageDealt,
      aiHp: this.ai.hp,
      aiMaxHp: this.ai.maxHp,
      aiDamageDealt: this.ai.damageDealt,
      coins: profile.coins,
      coinDelta: this.coinDelta,
      bannerText: this.bannerText,
      winner: this.winner,
      winReason: this.winReason,
      canUndoPrep: this.prepPlacedBlocks.length > 0,
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }
}
