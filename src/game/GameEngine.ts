import Matter from 'matter-js';
import { BLOCKS } from '../config/blocks';
import {
  AI_ZONE,
  GROUND_Y,
  MAX_TURNS,
  MOVE_STAMINA,
  PLAYER_ZONE,
  PREP_BUDGET,
  PREP_DURATION_SEC,
  REINFORCE_BUDGET_BONUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants';
import { WEAPONS } from '../config/weapons';
import { AIController } from './AIController';
import { Arena, type CoverBlock } from './Arena';
import { Camera } from './Camera';
import { FogOfWar } from './FogOfWar';
import { RagdollFighter } from './RagdollFighter';
import type {
  BlockType,
  FloatingText,
  GameHudState,
  GamePhase,
  Particle,
  Side,
  TurnActionMode,
  WeaponId,
} from './types';
import { WeaponSystem } from './WeaponSystem';

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onHudUpdate: (state: GameHudState) => void;

  private engine!: Matter.Engine;
  private arena!: Arena;
  private fog!: FogOfWar;
  private camera!: Camera;
  private player!: RagdollFighter;
  private ai!: RagdollFighter;
  private weapons!: WeaponSystem;
  private aiController = new AIController();

  private phase: GamePhase = 'PREP';
  private turnMode: TurnActionMode = 'ATTACK';
  private activeSide: Side = 'player';
  private turnNumber = 0;

  private prepTimeRemaining = PREP_DURATION_SEC;
  private budget = PREP_BUDGET;
  private prepPlacedBlocks: CoverBlock[] = [];
  private selectedBlock: BlockType = 'wood';
  private selectedWeapon: WeaponId = 'arbalet';
  private buildBonusUsedThisTurn = false;

  private playerAmmo: Record<WeaponId, number> = {
    arbalet: Infinity,
    gun: Infinity,
    shotgun: WEAPONS.shotgun.ammo,
    f1: WEAPONS.f1.ammo,
    c4: WEAPONS.c4.ammo,
  };

  private moveStamina = MOVE_STAMINA;
  private moveDir: -1 | 0 | 1 = 0;
  private overviewActive = false;
  private bannerText = 'PREPARE YOUR FORT';
  private winner: Side | 'draw' | null = null;
  private winReason = '';

  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  // Slingshot aim state
  private isDraggingAim = false;
  private dragStart = { x: 0, y: 0 };
  private dragCurrent = { x: 0, y: 0 };
  private aimPower = 0;
  private aimValid = false;

  private aiTimerId: number | null = null;
  private rafId = 0;
  private lastTime = 0;
  private lastHudPush = 0;
  private postFlightSide: Side = 'player';

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (state: GameHudState) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;

    this.initMatch();
    this.bindInput();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public initMatch(): void {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }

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
    this.player = new RagdollFighter('player', PLAYER_ZONE.spawnX);
    this.ai = new RagdollFighter('ai', AI_ZONE.spawnX);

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
    this.turnMode = 'ATTACK';
    this.turnNumber = 0;
    this.prepTimeRemaining = PREP_DURATION_SEC;
    this.budget = PREP_BUDGET;
    this.selectedBlock = 'wood';
    this.selectedWeapon = 'arbalet';
    this.buildBonusUsedThisTurn = false;
    this.playerAmmo = {
      arbalet: Infinity,
      gun: Infinity,
      shotgun: WEAPONS.shotgun.ammo,
      f1: WEAPONS.f1.ammo,
      c4: WEAPONS.c4.ammo,
    };
    this.moveStamina = MOVE_STAMINA;
    this.moveDir = 0;
    this.overviewActive = false;
    this.bannerText = 'PREPARE YOUR FORT';
    this.winner = null;
    this.winReason = '';
    this.isDraggingAim = false;

    this.camera.focusZone('player');
    this.pushHud(true);
  }

  public startBattleFromPrep(): void {
    if (this.phase !== 'PREP') return;
    this.turnNumber = 1;
    const playerStarts = Math.random() < 0.5;
    if (playerStarts) {
      this.beginPlayerTurn('COIN FLIP: YOU ATTACK FIRST!');
    } else {
      this.beginAITurn('COIN FLIP: ENEMY ATTACKS FIRST!');
    }
  }

  public selectBlock(blockType: BlockType): void {
    this.selectedBlock = blockType;
    this.pushHud(true);
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (this.playerAmmo[weaponId] <= 0) return;
    this.selectedWeapon = weaponId;
    this.pushHud(true);
  }

  public undoPrepBlock(): void {
    if (this.phase !== 'PREP' || this.prepPlacedBlocks.length === 0) return;
    const last = this.prepPlacedBlocks.pop()!;
    this.arena.removeBlock(last);
    this.budget += BLOCKS[last.type].cost;
    this.pushHud(true);
  }

  public setTurnMode(mode: TurnActionMode): void {
    if (this.phase !== 'PLAYER_TURN') return;
    this.turnMode = mode;
    this.isDraggingAim = false;
    this.moveDir = 0;

    if (mode === 'BUILD' && !this.buildBonusUsedThisTurn) {
      this.budget += REINFORCE_BUDGET_BONUS;
      this.buildBonusUsedThisTurn = true;
    }

    if (mode === 'MOVE' || mode === 'BUILD') {
      this.overviewActive = false;
      this.camera.focusZone('player');
    }
    this.pushHud(true);
  }

  public setMoveDirection(dir: -1 | 0 | 1): void {
    this.moveDir = dir;
  }

  public triggerJump(): void {
    if (this.phase !== 'PLAYER_TURN' || this.turnMode !== 'MOVE') return;
    if (this.moveStamina < 25) return;
    if (this.player.jump()) {
      this.moveStamina = Math.max(0, this.moveStamina - 25);
      this.pushHud(true);
    }
  }

  public finishUtilityAction(): void {
    if (this.phase !== 'PLAYER_TURN') return;
    this.moveDir = 0;
    this.advanceTurn('player');
  }

  public toggleOverview(): void {
    this.overviewActive = !this.overviewActive;
    if (this.overviewActive) {
      this.camera.overview();
    } else if (this.phase === 'AI_TURN') {
      this.camera.focusZone('ai');
    } else {
      this.camera.focusZone('player');
    }
    this.pushHud(true);
  }

  private beginPlayerTurn(banner = 'YOUR TURN'): void {
    this.phase = 'PLAYER_TURN';
    this.activeSide = 'player';
    this.turnMode = 'ATTACK';
    this.moveStamina = MOVE_STAMINA;
    this.buildBonusUsedThisTurn = false;
    this.moveDir = 0;
    this.bannerText = banner;
    if (!this.overviewActive) {
      this.camera.focusZone('player');
    }
    this.pushHud(true);
  }

  private beginAITurn(banner = 'ENEMY TURN'): void {
    this.phase = 'AI_TURN';
    this.activeSide = 'ai';
    this.moveDir = 0;
    this.bannerText = banner;
    if (!this.overviewActive) {
      this.camera.focusZone('ai');
    }
    this.pushHud(true);

    this.aiTimerId = window.setTimeout(() => {
      this.aiTimerId = null;
      if (this.phase !== 'AI_TURN') return;

      const decision = this.aiController.decide(this.ai, this.player, this.arena, this.turnNumber);
      if (decision.type === 'REINFORCE') {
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

      const wId = decision.weaponId ?? 'arbalet';
      const angle = decision.angle ?? Math.PI + 0.35;
      const power = decision.power ?? 0.85;

      this.ai.setAimAngle(angle);
      this.aiController.consumeAmmo(wId);
      const origin = this.ai.getWeaponOrigin();
      this.weapons.fire('ai', wId, origin, angle, power);

      this.phase = 'PROJECTILE_FLIGHT';
      this.postFlightSide = 'ai';
      this.bannerText = `ENEMY FIRED ${WEAPONS[wId].shortName.toUpperCase()}`;
      this.pushHud(true);
    }, 850);
  }

  private advanceTurn(justActed: Side): void {
    if (this.checkGameOver()) return;

    if (this.turnNumber >= MAX_TURNS) {
      this.resolveMatchByScore();
      return;
    }

    this.turnNumber += 1;
    if (justActed === 'player') {
      this.beginAITurn();
    } else {
      this.beginPlayerTurn();
    }
  }

  private checkGameOver(): boolean {
    if (!this.player.isAlive && !this.ai.isAlive) {
      this.phase = 'GAME_OVER';
      this.winner = 'draw';
      this.winReason = 'Double knockout!';
      this.bannerText = 'DRAW!';
      this.pushHud(true);
      return true;
    }
    if (!this.ai.isAlive) {
      this.phase = 'GAME_OVER';
      this.winner = 'player';
      this.winReason = 'Enemy eliminated!';
      this.bannerText = 'VICTORY!';
      this.pushHud(true);
      return true;
    }
    if (!this.player.isAlive) {
      this.phase = 'GAME_OVER';
      this.winner = 'ai';
      this.winReason = 'You were eliminated!';
      this.bannerText = 'DEFEAT!';
      this.pushHud(true);
      return true;
    }
    return false;
  }

  private resolveMatchByScore(): void {
    this.phase = 'GAME_OVER';
    if (this.player.damageDealt > this.ai.damageDealt) {
      this.winner = 'player';
      this.winReason = `Most damage dealt (${this.player.damageDealt} vs ${this.ai.damageDealt})`;
      this.bannerText = 'VICTORY!';
    } else if (this.ai.damageDealt > this.player.damageDealt) {
      this.winner = 'ai';
      this.winReason = `Enemy dealt more damage (${this.ai.damageDealt} vs ${this.player.damageDealt})`;
      this.bannerText = 'DEFEAT!';
    } else if (this.player.hp > this.ai.hp) {
      this.winner = 'player';
      this.winReason = `Higher remaining HP (${this.player.hp} vs ${this.ai.hp})`;
      this.bannerText = 'VICTORY!';
    } else if (this.ai.hp > this.player.hp) {
      this.winner = 'ai';
      this.winReason = `Enemy had higher HP (${this.ai.hp} vs ${this.player.hp})`;
      this.bannerText = 'DEFEAT!';
    } else {
      this.winner = 'draw';
      this.winReason = 'Equal damage and HP after max turns.';
      this.bannerText = 'DRAW!';
    }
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
      const pos = getCanvasPos(e);

      if (this.phase === 'PREP' || (this.phase === 'PLAYER_TURN' && this.turnMode === 'BUILD')) {
        const world = this.camera.screenToWorld(pos.x, pos.y);
        this.tryPlacePlayerBlock(world.x, world.y);
        return;
      }

      if (this.phase === 'PLAYER_TURN' && this.turnMode === 'ATTACK') {
        this.canvas.setPointerCapture(e.pointerId);
        this.isDraggingAim = true;
        this.dragStart = pos;
        this.dragCurrent = pos;
        this.aimValid = false;
        this.aimPower = 0;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDraggingAim) return;
      this.dragCurrent = getCanvasPos(e);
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
    });

    const endDrag = () => {
      if (!this.isDraggingAim) return;
      this.isDraggingAim = false;

      if (this.aimValid && this.phase === 'PLAYER_TURN' && this.turnMode === 'ATTACK') {
        const wId = this.selectedWeapon;
        if (this.playerAmmo[wId] > 0) {
          if (Number.isFinite(this.playerAmmo[wId])) {
            this.playerAmmo[wId] -= 1;
          }
          const origin = this.player.getWeaponOrigin();
          this.weapons.fire('player', wId, origin, this.player.aimAngle, this.aimPower);
          this.phase = 'PROJECTILE_FLIGHT';
          this.postFlightSide = 'player';
          this.overviewActive = false;
          this.bannerText = `FIRED ${WEAPONS[wId].shortName.toUpperCase()}`;

          // If current weapon ran out, fallback to arbalet for next turn
          if (this.playerAmmo[wId] <= 0) {
            this.selectedWeapon = 'arbalet';
          }
          this.pushHud(true);
        }
      }
      this.aimValid = false;
    };

    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  private tryPlacePlayerBlock(worldX: number, worldY: number): void {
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

    // Snap Y gently toward ground if close to ground
    let placeY = worldY;
    if (Math.abs(placeY - (GROUND_Y - cfg.height / 2)) < 26) {
      placeY = GROUND_Y - cfg.height / 2;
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
    if (this.overviewActive) {
      this.camera.overview();
    } else if (this.phase !== 'PROJECTILE_FLIGHT') {
      this.camera.focusZone(this.phase === 'AI_TURN' ? 'ai' : 'player');
    }
  };

  private loop = (now: number): void => {
    const dtMs = Math.min(33.3, Math.max(1, now - this.lastTime));
    this.lastTime = now;

    this.update(dtMs);
    this.render();

    if (now - this.lastHudPush > 120) {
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

    // Player movement during MOVE mode
    if (this.phase === 'PLAYER_TURN' && this.turnMode === 'MOVE' && this.moveDir !== 0) {
      if (this.moveStamina > 0) {
        this.player.move(this.moveDir);
        this.moveStamina = Math.max(0, this.moveStamina - dtMs * 0.12);
      }
    }

    this.player.update(dtMs);
    this.ai.update(dtMs);

    this.weapons.applyProjectileGravity();
    Matter.Engine.update(this.engine, 1000 / 60);
    this.weapons.update(dtMs);

    // Camera tracking during projectile flight
    if (this.phase === 'PROJECTILE_FLIGHT') {
      const lead = this.weapons.getLeadProjectilePosition();
      if (lead && !this.overviewActive) {
        this.camera.follow(lead.x, Math.min(lead.y, GROUND_Y - 120), 0.85);
      }
      if (!this.weapons.hasActiveProjectiles) {
        this.advanceTurn(this.postFlightSide);
      }
    }

    this.camera.update(dtMs);

    // Particles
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

    // Floating texts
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

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0f172a');
    sky.addColorStop(0.65, '#1e293b');
    sky.addColorStop(1, '#334155');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    this.camera.applyTransform(ctx);

    // Build zone highlight during PREP or BUILD
    if (this.phase === 'PREP' || (this.phase === 'PLAYER_TURN' && this.turnMode === 'BUILD')) {
      ctx.save();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.fillRect(PLAYER_ZONE.minX, 140, PLAYER_ZONE.maxX - PLAYER_ZONE.minX, GROUND_Y - 140);
      ctx.strokeRect(PLAYER_ZONE.minX, 140, PLAYER_ZONE.maxX - PLAYER_ZONE.minX, GROUND_Y - 140);
      ctx.restore();
    }

    // Arena & blocks
    this.arena.render(ctx, (x, y) => this.fog.isVisible(x, y));

    // Player fighter
    this.player.render(
      ctx,
      this.phase === 'PLAYER_TURN' && this.turnMode === 'ATTACK',
      this.selectedWeapon
    );

    // AI fighter (only visible if fog cleared at AI position)
    if (this.fog.isVisible(this.ai.x, this.ai.y) || !this.ai.isAlive) {
      this.ai.render(ctx, this.phase === 'AI_TURN', 'arbalet');
    }

    // Projectiles
    this.weapons.render(ctx);

    // Aim trajectory preview
    if (this.isDraggingAim && this.aimValid) {
      this.renderAimPreview(ctx);
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fog of war overlay
    this.fog.render(ctx);

    // Floating combat text (drawn above fog so damage numbers are always readable)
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

    // World bounds subtle frame
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.restore();

    // Screen-space slingshot indicator
    if (this.isDraggingAim) {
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
    }
  }

  private renderAimPreview(ctx: CanvasRenderingContext2D): void {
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
    this.onHudUpdate({
      phase: this.phase,
      turnMode: this.turnMode,
      turnNumber: this.turnNumber,
      maxTurns: MAX_TURNS,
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
      moveStamina: Math.round(this.moveStamina),
      maxMoveStamina: MOVE_STAMINA,
      overviewActive: this.overviewActive,
      bannerText: this.bannerText,
      winner: this.winner,
      winReason: this.winReason,
      canUndoPrep: this.prepPlacedBlocks.length > 0,
      buildBonusUsedThisTurn: this.buildBonusUsedThisTurn,
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
    }
  }
}
