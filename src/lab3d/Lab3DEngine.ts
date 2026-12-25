import * as THREE from 'three';
import { WEAPON_ORDER, WEAPONS } from '../config/weapons';
import type { WeaponId } from '../game/types';
import { Arena3D } from './Arena3D';
import { Bot3D, Enemy3D, WeaponView3D } from './Entities3D';

interface Projectile3D {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  weaponId: WeaponId;
  gravity: number;
  life: number;
  fuse: number;
  stuck: boolean;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FirePatch3D {
  x: number;
  z: number;
  life: number;
  tick: number;
}

export class Lab3DEngine {
  private readonly root: HTMLElement;
  private readonly onExit: () => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly arena: Arena3D;
  private readonly enemy: Enemy3D;
  private readonly bot: Bot3D;
  private readonly weaponView: WeaponView3D;

  private projectiles: Projectile3D[] = [];
  private particles: Particle3D[] = [];
  private fires: FirePatch3D[] = [];

  private selectedWeapon: WeaponId = 'arbalet';
  private yaw = 0;
  private pitch = 0;
  private playerPos = new THREE.Vector3(0, 3, 34);
  private playerVelY = 0;
  private onGround = true;

  // Dual-thumb touch state
  private movePointerId: number | null = null;
  private moveOrigin = { x: 0, y: 0 };
  private moveVec = { x: 0, y: 0 };
  private lookPointerId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private keys = new Set<string>();

  private hitBannerEl!: HTMLElement;
  private enemyHpEl!: HTMLElement;
  private botBtnEl!: HTMLElement;
  private hitTimer = 0;

  private rafId = 0;
  private lastTime = performance.now();
  private destroyed = false;

  constructor(root: HTMLElement, onExit: () => void) {
    this.root = root;
    this.onExit = onExit;

    this.scene = new THREE.Scene();
    const w = root.clientWidth || window.innerWidth;
    const h = root.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 220);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h);
    this.renderer.domElement.className = 'lab3d-canvas';

    this.arena = new Arena3D(this.scene);
    this.enemy = new Enemy3D(this.scene, this.arena);
    this.bot = new Bot3D(this.scene, this.arena);
    this.weaponView = new WeaponView3D(this.camera);

    this.playerPos.y = this.arena.getHeightAt(this.playerPos.x, this.playerPos.z) + 2.1;

    this.buildUI();
    this.bindEvents();

    window.addEventListener('resize', this.handleResize);
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private buildUI(): void {
    this.root.innerHTML = '';
    this.root.style.display = 'block';
    this.root.appendChild(this.renderer.domElement);

    const overlay = document.createElement('div');
    overlay.className = 'lab3d-hud';
    overlay.innerHTML = `
      <div class="lab3d-top">
        <div class="coin-pill">🧪 3D FPV Lab • <span data-el="e-hp">Enemy: 100 HP</span></div>
        <div class="btn-group">
          <button class="btn compact" data-el="bot-btn">🤖 Bot: OFF</button>
          <button class="btn compact" data-el="reset-btn">Reset</button>
          <button class="btn compact warn" data-el="exit-btn">Exit 2D</button>
        </div>
      </div>
      <div class="lab3d-crosshair">+</div>
      <div class="lab3d-hit" data-el="hit-banner"></div>
      <div class="lab3d-bottom">
        <div class="hint-text">Left drag: Move • Right drag: Look</div>
        <div class="btn-group" data-el="w-group"></div>
        <div class="btn-group">
          <button class="btn compact warn" data-el="jump-btn">JUMP</button>
          <button class="btn compact primary" data-el="fire-btn">FIRE</button>
        </div>
      </div>
    `;

    this.hitBannerEl = overlay.querySelector('[data-el="hit-banner"]')!;
    this.enemyHpEl = overlay.querySelector('[data-el="e-hp"]')!;
    this.botBtnEl = overlay.querySelector('[data-el="bot-btn"]')!;

    const wGroup = overlay.querySelector('[data-el="w-group"]')!;
    for (const wId of WEAPON_ORDER) {
      const btn = document.createElement('button');
      btn.className = `btn compact ${this.selectedWeapon === wId ? 'active' : ''}`;
      btn.textContent = WEAPONS[wId].shortName;
      btn.addEventListener('click', () => {
        this.selectedWeapon = wId;
        this.weaponView.setWeapon(wId);
        wGroup.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
      wGroup.appendChild(btn);
    }

    this.botBtnEl.addEventListener('click', () => {
      this.bot.active = !this.bot.active;
      this.botBtnEl.textContent = this.bot.active ? '🤖 Bot: ON' : '🤖 Bot: OFF';
      this.botBtnEl.classList.toggle('primary', this.bot.active);
    });

    overlay.querySelector('[data-el="reset-btn"]')?.addEventListener('click', () => {
      this.enemy.reset(this.arena);
      this.bot.reset(this.arena);
      this.botBtnEl.textContent = '🤖 Bot: OFF';
      this.botBtnEl.classList.remove('primary');
      this.enemyHpEl.textContent = `Enemy: ${this.enemy.hp} HP`;
    });

    overlay.querySelector('[data-el="exit-btn"]')?.addEventListener('click', () => {
      this.destroy();
      this.onExit();
    });

    overlay.querySelector('[data-el="jump-btn"]')?.addEventListener('click', () => {
      if (this.onGround) {
        this.playerVelY = 10.5;
        this.onGround = false;
      }
    });

    overlay.querySelector('[data-el="fire-btn"]')?.addEventListener('click', () => {
      this.fireWeapon();
    });

    this.root.appendChild(overlay);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    canvas.addEventListener('pointerdown', (e) => {
      const halfW = window.innerWidth * 0.45;
      if (e.clientX < halfW && this.movePointerId === null) {
        this.movePointerId = e.pointerId;
        this.moveOrigin = { x: e.clientX, y: e.clientY };
        this.moveVec = { x: 0, y: 0 };
      } else if (this.lookPointerId === null) {
        this.lookPointerId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.movePointerId) {
        const dx = e.clientX - this.moveOrigin.x;
        const dy = e.clientY - this.moveOrigin.y;
        const maxR = 55;
        this.moveVec = {
          x: Math.max(-1, Math.min(1, dx / maxR)),
          y: Math.max(-1, Math.min(1, dy / maxR)),
        };
      } else if (e.pointerId === this.lookPointerId) {
        const dx = e.clientX - this.lookLast.x;
        const dy = e.clientY - this.lookLast.y;
        this.lookLast = { x: e.clientX, y: e.clientY };
        this.yaw -= dx * 0.0055;
        this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.0055));
      }
    });

    const endPointer = (e: PointerEvent) => {
      if (e.pointerId === this.movePointerId) {
        this.movePointerId = null;
        this.moveVec = { x: 0, y: 0 };
      }
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
      }
    };

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.code === 'Space' && this.onGround) {
      this.playerVelY = 10.5;
      this.onGround = false;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleResize = (): void => {
    const w = this.root.clientWidth || window.innerWidth;
    const h = this.root.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private showHit(text: string): void {
    this.hitBannerEl.textContent = text;
    this.hitBannerEl.classList.add('visible');
    this.hitTimer = 1.0;
    this.enemyHpEl.textContent = this.enemy.isAlive ? `Enemy: ${this.enemy.hp} HP` : 'ENEMY KO!';
  }

  private fireWeapon(): void {
    const cfg = WEAPONS[this.selectedWeapon];
    this.weaponView.triggerFire();

    const dir = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation).normalize();
    const startPos = this.camera.position.clone().addScaledVector(dir, 0.9);
    const speed = cfg.speed * 1.35;
    const grav = 22 * cfg.gravityScale;

    for (let i = 0; i < cfg.pellets; i++) {
      const shotDir = dir.clone();
      if (cfg.pellets > 1) {
        shotDir.x += (Math.random() - 0.5) * 0.14;
        shotDir.y += (Math.random() - 0.5) * 0.1;
        shotDir.z += (Math.random() - 0.5) * 0.14;
        shotDir.normalize();
      }

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.isExplosive ? 0.24 : 0.14, 8, 8),
        new THREE.MeshBasicMaterial({ color: cfg.color })
      );
      mesh.position.copy(startPos);
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        pos: startPos.clone(),
        vel: shotDir.multiplyScalar(speed),
        weaponId: this.selectedWeapon,
        gravity: grav,
        life: 6.0,
        fuse: cfg.isExplosive ? cfg.fuseMs / 1000 : 0,
        stuck: false,
      });
    }
  }

  private spawnExplosion3D(pos: THREE.Vector3, radius: number, dmg: number, craterDepth: number): void {
    this.arena.deformCrater(pos.x, pos.z, radius * 0.85, craterDepth);

    const pGeo = new THREE.SphereGeometry(0.24, 6, 6);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#fde047' : '#ef4444',
      });
      const m = new THREE.Mesh(pGeo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          Math.random() * 10 + 2,
          (Math.random() - 0.5) * 14
        ),
        life: 0.7,
        maxLife: 0.7,
        gravity: 16,
      });
    }

    if (this.enemy.isAlive) {
      const d = pos.distanceTo(this.enemy.group.position.clone().setY(this.enemy.group.position.y + 1.2));
      if (d <= radius) {
        const dealt = Math.round(dmg * Math.max(0.3, 1 - d / radius));
        this.enemy.applyDamage(dealt);
        this.showHit(`BOOM -${dealt}`);
      }
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const dtSec = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.update(dtSec);
    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dtSec: number): void {
    if (this.hitTimer > 0) {
      this.hitTimer -= dtSec;
      if (this.hitTimer <= 0) this.hitBannerEl.classList.remove('visible');
    }

    // Player movement (dual-thumb or WASD)
    let moveX = this.moveVec.x;
    let moveZ = this.moveVec.y;
    if (this.keys.has('KeyA')) moveX -= 1;
    if (this.keys.has('KeyD')) moveX += 1;
    if (this.keys.has('KeyW')) moveZ -= 1;
    if (this.keys.has('KeyS')) moveZ += 1;

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const speed = 11.5;

    this.playerPos.addScaledVector(fwd, -moveZ * speed * dtSec);
    this.playerPos.addScaledVector(right, moveX * speed * dtSec);
    this.playerPos.x = Math.max(-55, Math.min(55, this.playerPos.x));
    this.playerPos.z = Math.max(-55, Math.min(55, this.playerPos.z));

    this.playerVelY -= 25 * dtSec;
    this.playerPos.y += this.playerVelY * dtSec;
    const groundH = this.arena.getHeightAt(this.playerPos.x, this.playerPos.z) + 2.1;
    if (this.playerPos.y <= groundH) {
      this.playerPos.y = groundH;
      this.playerVelY = 0;
      this.onGround = true;
    }

    this.camera.position.copy(this.playerPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    this.arena.update(dtSec);
    this.weaponView.update(dtSec);
    this.enemy.update(dtSec, this.arena, this.camera.position);
    this.bot.update(dtSec, this.arena, this.enemy, (dmg) => {
      this.showHit(`BOT SAW -${dmg}`);
    });

    // Update 3D projectiles
    const headWorld = new THREE.Vector3();
    this.enemy.head.getWorldPosition(headWorld);
    const torsoWorld = new THREE.Vector3();
    this.enemy.torso.getWorldPosition(torsoWorld);

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!p.stuck) {
        p.vel.y -= p.gravity * dtSec;
        p.pos.addScaledVector(p.vel, dtSec);
        p.mesh.position.copy(p.pos);
      }

      const cfg = WEAPONS[p.weaponId];

      // Fuse countdown for F1 & stuck C4
      if (cfg.isExplosive && (!cfg.isSticky || p.stuck)) {
        p.fuse -= dtSec;
        if (p.fuse <= 0) {
          this.spawnExplosion3D(
            p.pos,
            p.weaponId === 'c4' ? 8.5 : 6.5,
            cfg.baseDamage,
            p.weaponId === 'c4' ? 3.2 : 1.9
          );
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Enemy hit check
      if (this.enemy.isAlive && !cfg.isExplosive) {
        if (p.pos.distanceTo(headWorld) < 0.75) {
          const dealt = Math.round(cfg.baseDamage * cfg.headshotBonus);
          this.enemy.applyDamage(dealt);
          this.showHit(`HEADSHOT -${dealt}`);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
        if (p.pos.distanceTo(torsoWorld) < 1.05) {
          this.enemy.applyDamage(cfg.baseDamage);
          this.showHit(`HIT -${cfg.baseDamage}`);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Terrain collision
      const gH = this.arena.getHeightAt(p.pos.x, p.pos.z);
      if (p.pos.y <= gH + 0.15) {
        p.pos.y = gH + 0.15;
        if (cfg.isSticky) {
          p.stuck = true;
          p.vel.set(0, 0, 0);
        } else if (cfg.isExplosive) {
          p.vel.y = Math.abs(p.vel.y) * 0.45;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        } else if (cfg.isIncendiary) {
          for (let f = 0; f < 3; f++) {
            this.fires.push({
              x: p.pos.x + (Math.random() - 0.5) * 3,
              z: p.pos.z + (Math.random() - 0.5) * 3,
              life: 5.5,
              tick: 0,
            });
          }
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
        } else {
          this.arena.deformCrater(p.pos.x, p.pos.z, 1.8, 0.55);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
        }
      }
    }

    // Update 3D fire patches
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.life -= dtSec;
      f.tick += dtSec;
      if (f.life <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      if (Math.random() < 0.35) {
        const fm = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 6, 6),
          new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? '#fde047' : '#f97316' })
        );
        const fy = this.arena.getHeightAt(f.x, f.z);
        fm.position.set(f.x + (Math.random() - 0.5) * 1.2, fy + 0.2, f.z + (Math.random() - 0.5) * 1.2);
        this.scene.add(fm);
        this.particles.push({
          mesh: fm,
          vel: new THREE.Vector3(0, 3.2, 0),
          life: 0.45,
          maxLife: 0.45,
          gravity: -1,
        });
      }
      if (f.tick >= 0.6 && this.enemy.isAlive) {
        f.tick = 0;
        if (Math.hypot(this.enemy.group.position.x - f.x, this.enemy.group.position.z - f.z) < 2.8) {
          this.enemy.applyDamage(5);
          this.showHit('BURN -5');
        }
      }
    }

    // Update 3D particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dtSec;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= pt.gravity * dtSec;
      pt.mesh.position.addScaledVector(pt.vel, dtSec);
      pt.mesh.scale.setScalar(Math.max(0.1, pt.life / pt.maxLife));
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.dispose();
    this.root.innerHTML = '';
    this.root.style.display = 'none';
  }
}
