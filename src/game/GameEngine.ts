import Matter from 'matter-js';
import { AI_BOT_BLUEPRINTS, type BotBlueprint } from '../config/botParts';
import {
  AI_ZONE,
  KO_DELAY_MS,
  PLAYER_ZONE,
  POST_ACTION_DELAY_MS,
  TURN_INTRO_DELAY_MS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/constants';
import { MAPS, renderParallaxBackground, type MapDefinition } from '../config/maps';
import { WEAPONS } from '../config/weapons';
import { AIController, type AIDecision } from './AIController';
import { Arena } from './Arena';
import { BotSystem, type BotControlKey } from './BotSystem';
import { Camera } from './Camera';
import { FogOfWar } from './FogOfWar';
import type { ProfileStore } from './ProfileStore';
import { RagdollFighter } from './RagdollFighter';
import type {
  ActiveTool,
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
  private botSystem!: BotSystem;
  private aiController = new AIController();

  private paused = true;
  private phase: GamePhase = 'TURN_INTRO';
  private activeSide: Side = 'player';
  private turnNumber = 1;

  private currentMap: MapDefinition = MAPS[0];
  private activeBlueprint!: BotBlueprint;
  private turnTimeRemaining = 20;
  private selectedWeapon: WeaponId | null = null;
  private botCommandOpen = false;

  private playerAmmo: Record<WeaponId, number> = {
    arbalet: Infinity,
    gun: Infinity,
    shotgun: WEAPONS.shotgun.ammo,
    f1: WEAPONS.f1.ammo,
    c4: WEAPONS.c4.ammo,
    molotov: WEAPONS.molotov.ammo,
  };

  private bannerText = 'YOU';
  private toastText = '';
  private toastTimerMs = 0;
  private phaseTimerMs = 0;
  private pendingNextSide: Side = 'player';
  private pendingKoWinner: Side | 'draw' = 'player';
  private pendingKoReason = '';

  private winner: Side | 'draw' | null = null;
  private winReason = '';
  private coinDelta = 0;
  private xpGain = 0;
  private leveledUp = false;

  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  private isPointerDown = false;
  private dragStart = { x: 0, y: 0 };
  private dragCurrent = { x: 0, y: 0 };
  private aimPower = 0;
  private aimValid = false;
  private moveDir: -1 | 0 | 1 = 0;
  private jumpTriggeredInSwipe = false;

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

  private showToast(text: string, durationMs = 1200): void {
    this.toastText = text;
    this.toastTimerMs = durationMs;
  }

  public initMatch(startPaused = false, botId?: string, mapId?: string): void {
    this.paused = startPaused;
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1, scale: 0.001 },
      positionIterations: 10,
      velocityIterations: 8,
    });

    this.particles = [];
    this.floatingTexts = [];
    this.currentMap =
      (mapId ? MAPS.find((m) => m.id === mapId) : undefined) ??
      MAPS[Math.floor(Math.random() * MAPS.length)];

    this.fog = new FogOfWar();
    this.camera = new Camera();
    this.camera.setViewport(this.canvas.clientWidth || 800, this.canvas.clientHeight || 450);

    this.arena = new Arena(this.engine.world, this.currentMap, (p) => this.particles.push(...p));
    const playerGroundY = this.arena.getTerrainHeight(PLAYER_ZONE.spawnX);
    const aiGroundY = this.arena.getTerrainHeight(AI_ZONE.spawnX);

    this.player = new RagdollFighter('player', PLAYER_ZONE.spawnX, playerGroundY);
    this.ai = new RagdollFighter('ai', AI_ZONE.spawnX, aiGroundY);
    this.syncPlayerSkins();

    Matter.World.add(this.engine.world, [this.player.composite, this.ai.composite]);
    // AI wooden fort removed per user request

    const callbacks = {
      onSpawnParticles: (p: Particle[]) => this.particles.push(...p),
      onSpawnFloatingText: (t: FloatingText) => this.floatingTexts.push(t),
      onDamageDealt: (attacker: Side, amount: number) => {
        if (attacker === 'player') this.player.damageDealt += amount;
        else this.ai.damageDealt += amount;
      },
    };

    this.botSystem = new BotSystem(this.engine.world, this.camera, callbacks);
    this.weapons = new WeaponSystem(
      this.engine,
      this.arena,
      this.fog,
      this.camera,
      { player: this.player, ai: this.ai },
      callbacks
    );
    this.weapons.setBotSystem(this.botSystem);

    // Spawn player's chosen robot (if not empty) & level-matched enemy robot
    const profile = this.profileStore.getProfile();
    this.activeBlueprint = this.profileStore.getBlueprintById(botId);
    if (this.activeBlueprint.parts.length > 0) {
      const pBotX = PLAYER_ZONE.spawnX + 115;
      this.botSystem.spawnBot(
        'player',
        this.activeBlueprint,
        profile.partUpgrades,
        pBotX,
        this.arena.getTerrainHeight(pBotX)
      );
    }

    const aiBp = AI_BOT_BLUEPRINTS[Math.floor(Math.random() * AI_BOT_BLUEPRINTS.length)];
    const aiTier = Math.max(1, Math.min(5, Math.ceil(profile.level / 2)));
    const aiUpgrades = {
      frame: aiTier,
      wheel: aiTier,
      tank_tread: aiTier,
      engine: aiTier,
      saw: aiTier,
      drill: aiTier,
      chainsaw: aiTier,
      gas: aiTier,
      bomb: aiTier,
    };
    const aBotX = AI_ZONE.spawnX - 155;
    this.botSystem.spawnBot(
      'ai',
      aiBp,
      aiUpgrades,
      aBotX,
      this.arena.getTerrainHeight(aBotX)
    );

    // Brief physics settle before starting
    for (let i = 0; i < 20; i++) {
      this.player.update(1000 / 60);
      this.ai.update(1000 / 60);
      Matter.Engine.update(this.engine, 1000 / 60);
    }

    this.aiController.reset();

    this.turnNumber = 1;
    this.turnTimeRemaining = profile.settings.turnTimeSec;
    this.selectedWeapon = null;
    this.playerAmmo = {
      arbalet: Infinity,
      gun: Infinity,
      shotgun: WEAPONS.shotgun.ammo,
      f1: WEAPONS.f1.ammo,
      c4: WEAPONS.c4.ammo,
      molotov: WEAPONS.molotov.ammo,
    };

    this.winner = null;
    this.winReason = '';
    this.coinDelta = 0;
    this.xpGain = 0;
    this.leveledUp = false;
    this.isPointerDown = false;
    this.botCommandOpen = false;
    this.aimValid = false;
    this.moveDir = 0;
    this.aiPlan = null;

    const playerStarts = Math.random() < 0.5;
    this.startTurnIntro(playerStarts ? 'player' : 'ai', true);
  }

  public togglePlayerBotControl(key: BotControlKey): void {
    const pBot = this.botSystem.getBot('player');
    if (!pBot) return;
    this.botSystem.toggleControl(pBot, key);
    this.pushHud(true);
  }

  public closeBotCommand(): void {
    if (!this.botCommandOpen) return;
    this.botCommandOpen = false;
    this.pushHud(true);
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (this.phase !== 'PLAYER_TURN') return;
    if (this.player.isFloatingInWater) {
      this.floatingTexts.push({
        x: this.player.x,
        y: this.player.y - 40,
        vy: -0.9,
        text: "CAN'T SHOOT IN WATER",
        color: '#38bdf8',
        lifeMs: 900,
        maxLifeMs: 900,
        scale: 0.95,
      });
      return;
    }
    if (this.playerAmmo[weaponId] <= 0) return;

    this.selectedWeapon = this.selectedWeapon === weaponId ? null : weaponId;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.pushHud(true);
  }

  public endPlayerTurn(timedOut = false): void {
    if (this.phase !== 'PLAYER_TURN') return;
    this.moveDir = 0;
    this.isPointerDown = false;
    if (timedOut) {
      this.showToast("TIME'S UP!", 1100);
    }
    this.enterPostAction('player');
  }

  public scrubCameraFromMinimap(normX: number): void {
    const clamped = Math.max(0, Math.min(1, normX));
    this.camera.panToWorldX(clamped * WORLD_WIDTH, true);
  }

  private getActiveTool(): ActiveTool {
    return this.selectedWeapon ? 'SHOOT' : 'MOVE';
  }

  private startTurnIntro(side: Side, firstTurn = false): void {
    this.phase = 'TURN_INTRO';
    this.activeSide = side;
    this.phaseTimerMs = TURN_INTRO_DELAY_MS;
    this.player.stopBleeding();
    this.ai.stopBleeding();
    const targetFighter = side === 'player' ? this.player : this.ai;
    this.camera.focusFighter(targetFighter.x, targetFighter.y, side, true);
    this.bannerText = side === 'player' ? 'YOU' : 'ENEMY';
    if (firstTurn) {
      this.showToast(
        `${this.currentMap.name.toUpperCase()} • ${side === 'player' ? 'YOU FIRST!' : 'ENEMY FIRST!'}`,
        TURN_INTRO_DELAY_MS + 450
      );
    } else {
      this.showToast(side === 'player' ? 'YOUR TURN' : 'ENEMY TURN', TURN_INTRO_DELAY_MS);
    }
    this.pushHud(true);
  }

  private beginPlayerTurn(): void {
    this.phase = 'PLAYER_TURN';
    this.activeSide = 'player';
    this.selectedWeapon = null;
    this.moveDir = 0;
    this.isPointerDown = false;
    this.turnTimeRemaining = this.profileStore.getProfile().settings.turnTimeSec;
    this.bannerText = 'YOUR TURN';
    this.camera.focusFighter(this.player.x, this.player.y, 'player');
    this.pushHud(true);
  }

  private beginAITurn(): void {
    this.phase = 'AI_TURN';
    this.activeSide = 'ai';
    this.moveDir = 0;
    this.isPointerDown = false;
    this.bannerText = 'ENEMY';
    this.camera.focusFighter(this.ai.x, this.ai.y, 'ai');

    this.aiPlan = this.aiController.planTurn(this.ai, this.player, this.arena, this.turnNumber);
    this.aiMoving = this.aiPlan.moveTargetX !== null;
    this.aiActionTimerMs = this.aiMoving ? 950 : 650;
    this.aiLastX = this.ai.x;
    this.pushHud(true);
  }

  private executeAIShot(): void {
    if (!this.aiPlan) {
      this.enterPostAction('ai');
      return;
    }

    const shot = this.aiController.computeShot(
      this.ai.x,
      this.ai.y,
      this.player,
      this.arena,
      this.turnNumber,
      this.aiPlan.weaponId ?? 'arbalet'
    );
    this.ai.setAimAngle(shot.angle);
    this.ai.triggerShootRecoil(shot.angle);
    this.aiController.consumeAmmo(shot.weaponId);

    const origin = this.ai.getWeaponOrigin();
    this.weapons.fire('ai', shot.weaponId, origin, shot.angle, shot.power);

    this.phase = 'PROJECTILE_FLIGHT';
    this.postFlightSide = 'ai';
    this.bannerText = WEAPONS[shot.weaponId].shortName.toUpperCase();
    this.aiPlan = null;
    this.pushHud(true);
  }

  private enterPostAction(justActed: Side): void {
    if (this.checkKO()) return;
    this.phase = 'POST_ACTION';
    this.phaseTimerMs = POST_ACTION_DELAY_MS;
    this.pendingNextSide = justActed === 'player' ? 'ai' : 'player';
    this.pushHud(true);
  }

  private checkKO(): boolean {
    if (this.phase === 'KO_DELAY' || this.phase === 'GAME_OVER') return true;
    if (!this.player.isAlive && !this.ai.isAlive) {
      this.startKoDelay('draw', 'Double knockout!');
      return true;
    }
    if (!this.ai.isAlive) {
      this.startKoDelay('player', 'Enemy eliminated!');
      return true;
    }
    if (!this.player.isAlive) {
      this.startKoDelay('ai', 'You were eliminated!');
      return true;
    }
    return false;
  }

  private startKoDelay(winner: Side | 'draw', reason: string): void {
    this.phase = 'KO_DELAY';
    this.phaseTimerMs = KO_DELAY_MS;
    this.pendingKoWinner = winner;
    this.pendingKoReason = reason;
    this.showToast('KNOCKOUT!', KO_DELAY_MS);
    if (winner === 'player') {
      this.camera.follow(this.ai.x, this.ai.y - 30, 0.9, 0.005);
    } else if (winner === 'ai') {
      this.camera.follow(this.player.x, this.player.y - 30, 0.9, 0.005);
    }
    this.pushHud(true);
  }

  private finishMatch(winner: Side | 'draw', reason: string): void {
    this.phase = 'GAME_OVER';
    this.winner = winner;
    this.winReason = reason;
    this.bannerText = winner === 'player' ? 'VICTORY!' : winner === 'ai' ? 'DEFEAT!' : 'DRAW!';
    const res = this.profileStore.recordMatchResult(winner, {
      botId: this.activeBlueprint.id,
      botName: this.activeBlueprint.name,
      mapName: this.currentMap.name,
      damageDealt: this.player.damageDealt,
    });
    this.coinDelta = res.coinDelta;
    this.xpGain = res.xpGain;
    this.leveledUp = res.leveledUp;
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
      if (this.paused || this.phase !== 'PLAYER_TURN') return;
      const pos = getCanvasPos(e);

      // Tap on player's robot opens/closes its floating command overlay
      if (!this.selectedWeapon) {
        const pBot = this.botSystem.getBot('player');
        if (pBot) {
          const world = this.camera.screenToWorld(pos.x, pos.y);
          const c = this.botSystem.getBotCenter(pBot);
          if (Math.hypot(world.x - c.x, world.y - c.y) <= 68) {
            this.botCommandOpen = !this.botCommandOpen;
            this.pushHud(true);
            return;
          }
        }
        if (this.botCommandOpen) {
          this.botCommandOpen = false;
          this.pushHud(true);
        }
      }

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
        const dx = this.dragStart.x - this.dragCurrent.x;
        const dy = this.dragStart.y - this.dragCurrent.y;
        const dist = Math.hypot(dx, dy);

        if (dist < 18) {
          this.aimValid = false;
          this.aimPower = 0;
          this.camera.focusFighter(this.player.x, this.player.y, 'player');
        } else {
          this.aimValid = true;
          this.aimPower = Math.min(1, Math.max(0.22, dist / 160));
          this.player.setAimAngle(Math.atan2(dy, dx));
          this.camera.aimView(this.player.x, this.player.y, this.player.aimAngle, this.aimPower);
        }
      } else if (this.phase === 'PLAYER_TURN') {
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
          this.player.triggerShootRecoil(this.player.aimAngle);
          this.weapons.fire('player', wId, origin, this.player.aimAngle, this.aimPower);
          this.phase = 'PROJECTILE_FLIGHT';
          this.postFlightSide = 'player';
          this.selectedWeapon = null;
          this.bannerText = WEAPONS[wId].shortName.toUpperCase();
          this.pushHud(true);
        }
      } else if (this.phase === 'PLAYER_TURN') {
        this.camera.focusFighter(this.player.x, this.player.y, 'player');
      }
      this.aimValid = false;
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }

  private handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.camera.setViewport(w, h);
    if (this.phase !== 'PROJECTILE_FLIGHT') {
      const f = this.phase === 'AI_TURN' ? this.ai : this.player;
      this.camera.focusFighter(f.x, f.y, this.phase === 'AI_TURN' ? 'ai' : 'player');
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
    this.arena.update(dtMs);
    this.fog.update(dtMs);

    if (this.toastTimerMs > 0) {
      this.toastTimerMs = Math.max(0, this.toastTimerMs - dtMs);
      if (this.toastTimerMs === 0) {
        this.toastText = '';
      }
    }

    if (this.phase === 'TURN_INTRO') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        if (this.activeSide === 'player') {
          this.beginPlayerTurn();
        } else {
          this.beginAITurn();
        }
      }
    } else if (this.phase === 'PLAYER_TURN') {
      this.turnTimeRemaining = Math.max(0, this.turnTimeRemaining - dtMs / 1000);
      if (this.turnTimeRemaining <= 0) {
        this.endPlayerTurn(true);
        return;
      }

      if (this.selectedWeapon && this.player.isFloatingInWater) {
        this.selectedWeapon = null;
        this.isPointerDown = false;
        this.aimValid = false;
        this.pushHud(true);
      }

      if (this.isPointerDown && this.selectedWeapon && this.aimValid) {
        this.camera.aimView(this.player.x, this.player.y, this.player.aimAngle, this.aimPower);
      } else if (!this.selectedWeapon && this.moveDir !== 0) {
        const blocked = this.isWalkBlocked(this.player, this.moveDir);
        this.player.move(this.moveDir, blocked);
        this.camera.focusFighter(this.player.x, this.player.y, 'player');
      }
    } else if (this.phase === 'AI_TURN' && this.aiPlan) {
      this.aiActionTimerMs -= dtMs;
      if (this.aiMoving && this.aiPlan.moveTargetX !== null) {
        const diff = this.aiPlan.moveTargetX - this.ai.x;
        if (Math.abs(diff) > 16 && this.aiActionTimerMs > 280) {
          const dir: -1 | 1 = diff > 0 ? 1 : -1;
          const blocked = this.isWalkBlocked(this.ai, dir);
          this.ai.move(dir, blocked);
          if (blocked || (Math.abs(this.ai.x - this.aiLastX) < 0.25 && Math.random() < 0.12)) {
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
    } else if (this.phase === 'POST_ACTION') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        if (!this.checkKO()) {
          this.turnNumber += 1;
          this.startTurnIntro(this.pendingNextSide, false);
        }
      }
    } else if (this.phase === 'KO_DELAY') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        this.finishMatch(this.pendingKoWinner, this.pendingKoReason);
      }
    }

    // Autonomous bots act continuously in every combat phase!
    if (this.phase !== 'GAME_OVER') {
      this.botSystem.update(dtMs, { player: this.player, ai: this.ai }, this.arena);
      this.checkKO();
    }

    // Local fluid water physics for fighters & blocks
    const pWater = this.arena.getWaterAt(this.player.x);
    if (this.player.applyWaterPhysics(pWater, this.arena.getTerrainHeight(this.player.x)) && pWater) {
      this.weapons.spawnWaterSplash(this.player.x, pWater.surfaceY);
    }
    const aWater = this.arena.getWaterAt(this.ai.x);
    if (this.ai.applyWaterPhysics(aWater, this.arena.getTerrainHeight(this.ai.x)) && aWater) {
      this.weapons.spawnWaterSplash(this.ai.x, aWater.surfaceY);
    }

    this.particles.push(...this.player.emitBloodParticles(dtMs));
    this.particles.push(...this.ai.emitBloodParticles(dtMs));

    this.player.update(dtMs);
    this.ai.update(dtMs);

    this.weapons.applyProjectileGravity();
    Matter.Engine.update(this.engine, 1000 / 60);
    this.weapons.update(dtMs);

    if (this.phase === 'PROJECTILE_FLIGHT') {
      const lead = this.weapons.getLeadProjectilePosition();
      if (lead) {
        this.camera.follow(lead.x, Math.min(lead.y, 700), 0.85, 0.011);
      }
      if (!this.weapons.hasActiveProjectiles) {
        this.enterPostAction(this.postFlightSide);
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

  private isWalkBlocked(fighter: RagdollFighter, dir: -1 | 1): boolean {
    if (fighter.inWater || Math.abs(fighter.torso.velocity.y) >= 2.2) {
      return false;
    }

    const curY = this.arena.getTerrainHeight(fighter.x);
    const aheadY = this.arena.getTerrainHeight(fighter.x + dir * 24);
    if (curY - aheadY > 18) {
      return true;
    }

    for (const b of this.arena.blocks) {
      const dx = (b.body.position.x - fighter.x) * dir;
      if (dx >= 8 && dx <= b.width * 0.5 + 24) {
        const blockTop = b.body.position.y - b.height * 0.5;
        if (blockTop < fighter.torso.position.y + 24) {
          return true;
        }
      }
    }

    return false;
  }

  private render(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const ctx = this.ctx;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderParallaxBackground(ctx, this.currentMap, this.camera.x, w, h);

    ctx.save();
    this.camera.applyTransform(ctx);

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

    // Temporarily render fortifications & bots above fog for experimentation
    this.arena.renderBlocks(ctx, false);
    this.botSystem.render(ctx);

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
      } else {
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

    ctx.fillStyle = 'rgba(14, 165, 233, 0.55)';
    for (let i = 0; i < this.arena.terrainPoints.length; i++) {
      const d = this.arena.waterDepth[i];
      if (d < 3) continue;
      const pt = this.arena.terrainPoints[i];
      ctx.fillRect(pt.x * sx, (pt.y - d) * sy, 3, d * sy);
    }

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

    for (const bot of this.botSystem.bots) {
      if (!bot.isAlive) continue;
      const c = this.botSystem.getBotCenter(bot);
      ctx.fillStyle = bot.side === 'player' ? '#93c5fd' : '#fca5a5';
      ctx.fillRect(c.x * sx - 3, c.y * sy - 3, 6, 4);
    }

    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(this.player.x * sx, this.player.y * sy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    if (this.fog.isVisible(this.ai.x, this.ai.y) || !this.ai.isAlive) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(this.ai.x * sx, this.ai.y * sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fde047';
    for (const p of this.weapons.projectiles) {
      ctx.beginPath();
      ctx.arc(p.body.position.x * sx, p.body.position.y * sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    if (!this.fog.isVisible(AI_ZONE.spawnX, 650)) {
      ctx.fillRect(1150 * sx, 0, w - 1150 * sx, h);
    }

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
    const pBot = this.botSystem.getBot('player');
    const aBot = this.botSystem.getBot('ai');
    let botCommandPos: { x: number; y: number } | null = null;
    if (this.botCommandOpen && pBot) {
      const c = this.botSystem.getBotCenter(pBot);
      botCommandPos = this.camera.worldToScreen(c.x, c.y - 54);
    }

    this.onHudUpdate({
      phase: this.phase,
      activeTool: this.getActiveTool(),
      turnNumber: this.turnNumber,
      turnTimeRemaining: Math.ceil(this.turnTimeRemaining),
      turnDurationSec: profile.settings.turnTimeSec,
      activeSide: this.activeSide,
      mapName: this.currentMap.name,
      selectedWeapon: this.selectedWeapon,
      playerAmmo: { ...this.playerAmmo },
      playerHp: this.player.hp,
      playerMaxHp: this.player.maxHp,
      playerDamageDealt: this.player.damageDealt,
      playerBotHp: pBot?.hp ?? 0,
      playerBotMaxHp: pBot?.maxHp ?? 0,
      aiHp: this.ai.hp,
      aiMaxHp: this.ai.maxHp,
      aiDamageDealt: this.ai.damageDealt,
      aiBotHp: aBot?.hp ?? 0,
      aiBotMaxHp: aBot?.maxHp ?? 0,
      coins: profile.coins,
      coinDelta: this.coinDelta,
      xpGain: this.xpGain,
      leveledUp: this.leveledUp,
      playerLevel: profile.level,
      playerFloatingInWater: this.player.isFloatingInWater,
      botCommandOpen: this.botCommandOpen && !!pBot,
      botCommandPos,
      botCapabilities: pBot ? this.botSystem.getCapabilities(pBot) : [],
      botControls: pBot ? { ...pBot.controls } : null,
      bannerText: this.bannerText,
      toastText: this.toastText,
      winner: this.winner,
      winReason: this.winReason,
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }
}
