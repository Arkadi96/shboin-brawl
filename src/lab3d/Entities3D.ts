import * as THREE from 'three';
import type { WeaponId } from '../game/types';
import type { Arena3D } from './Arena3D';

export class Enemy3D {
  public readonly group = new THREE.Group();
  public readonly head: THREE.Mesh;
  public readonly torso: THREE.Mesh;
  private readonly hpFill: THREE.Mesh;

  public hp = 100;
  public readonly maxHp = 100;
  public isAlive = true;
  private hitFlash = 0;
  private strafePhase = 0;
  private baseX = 0;
  private baseZ = -32;

  constructor(scene: THREE.Scene, arena: Arena3D) {
    const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.7 });
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.6 });
    const limbMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });

    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 12), skinMat);
    this.head.position.y = 2.35;

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.47, 0.16, 12),
      new THREE.MeshBasicMaterial({ color: '#b91c1c' })
    );
    band.position.y = 0.1;
    this.head.add(band);

    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 0.52), bodyMat);
    this.torso.position.y = 1.35;

    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 0.28), bodyMat);
    lArm.position.set(-0.68, 1.35, 0);
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 0.28), bodyMat);
    rArm.position.set(0.68, 1.35, 0);

    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 0.32), limbMat);
    lLeg.position.set(-0.25, 0.45, 0);
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 0.32), limbMat);
    rLeg.position.set(0.25, 0.45, 0);

    // Floating 3D HP Bar
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 0.2),
      new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide })
    );
    hpBg.position.y = 3.25;

    this.hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.14),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide })
    );
    this.hpFill.position.set(0, 3.25, 0.02);

    this.group.add(this.head, this.torso, lArm, rArm, lLeg, rLeg, hpBg, this.hpFill);
    this.reset(arena);
    scene.add(this.group);
  }

  public reset(arena: Arena3D): void {
    this.hp = this.maxHp;
    this.isAlive = true;
    this.hitFlash = 0;
    this.strafePhase = 0;
    this.group.rotation.set(0, 0, 0);
    this.group.position.set(this.baseX, arena.getHeightAt(this.baseX, this.baseZ), this.baseZ);
    this.updateHpBar();
  }

  public applyDamage(dmg: number): void {
    if (!this.isAlive) return;
    this.hp = Math.max(0, this.hp - Math.round(dmg));
    this.hitFlash = 0.2;
    this.updateHpBar();
    if (this.hp <= 0) {
      this.isAlive = false;
    }
  }

  private updateHpBar(): void {
    const r = Math.max(0.001, this.hp / this.maxHp);
    this.hpFill.scale.x = r;
    this.hpFill.position.x = -(1 - r) * 0.85;
  }

  public update(dtSec: number, arena: Arena3D, lookAtPos: THREE.Vector3): void {
    if (!this.isAlive) {
      // Collapse backward
      this.group.rotation.x = Math.min(Math.PI / 2, this.group.rotation.x + dtSec * 3.5);
      return;
    }

    this.strafePhase += dtSec * 0.9;
    const nx = this.baseX + Math.sin(this.strafePhase) * 6;
    const ny = arena.getHeightAt(nx, this.baseZ);
    this.group.position.set(nx, ny, this.baseZ);

    // Keep HP bar facing player camera
    this.hpFill.parent?.lookAt(lookAtPos.x, this.group.position.y + 3.25, lookAtPos.z);

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dtSec);
      (this.torso.material as THREE.MeshStandardMaterial).emissive.setHex(0xffffff);
      (this.torso.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.8;
    } else {
      (this.torso.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    }
  }
}

export class Bot3D {
  public readonly group = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly saw: THREE.Mesh;
  private readonly flame: THREE.Mesh;

  public active = false;
  private sawTick = 0;

  constructor(scene: THREE.Scene, arena: Arena3D) {
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.55, 2.8),
      new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.5 })
    );
    chassis.position.y = 0.65;
    this.group.add(chassis);

    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
    for (const [wx, wz] of [
      [-1.1, -1.0],
      [1.1, -1.0],
      [-1.1, 1.0],
      [1.1, 1.0],
    ]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.45, wz);
      this.group.add(w);
      this.wheels.push(w);
    }

    // Rear rocket engine + flame
    const thruster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.38, 0.7, 10),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.5 })
    );
    thruster.rotation.x = Math.PI / 2;
    thruster.position.set(0, 0.8, 1.6);
    this.group.add(thruster);

    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 1.1, 8),
      new THREE.MeshBasicMaterial({ color: '#f97316' })
    );
    this.flame.rotation.x = Math.PI / 2;
    this.flame.position.set(0, 0.8, 2.4);
    this.flame.visible = false;
    this.group.add(this.flame);

    // Front spinning 3D Star-Sawblade
    this.saw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.7, roughness: 0.25 })
    );
    this.saw.rotation.z = Math.PI / 2;
    this.saw.position.set(0, 0.7, -1.85);
    this.group.add(this.saw);

    this.reset(arena);
    scene.add(this.group);
  }

  public reset(arena: Arena3D): void {
    this.active = false;
    this.sawTick = 0;
    this.flame.visible = false;
    const x = 3.5;
    const z = 29;
    this.group.position.set(x, arena.getHeightAt(x, z), z);
    this.group.rotation.set(0, 0, 0);
  }

  public update(
    dtSec: number,
    arena: Arena3D,
    enemy: Enemy3D,
    onSawHit: (dmg: number) => void
  ): void {
    this.flame.visible = this.active;
    if (!this.active) return;

    this.saw.rotation.x += dtSec * 14;
    for (const w of this.wheels) {
      w.rotation.x -= dtSec * 8;
    }

    if (enemy.isAlive) {
      const toEnemy = new THREE.Vector3().subVectors(enemy.group.position, this.group.position);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > 2.2) {
        toEnemy.normalize();
        const speed = 7.5;
        this.group.position.x += toEnemy.x * speed * dtSec;
        this.group.position.z += toEnemy.z * speed * dtSec;
        this.group.rotation.y = Math.atan2(-toEnemy.x, -toEnemy.z);
      }

      this.sawTick = Math.max(0, this.sawTick - dtSec);
      if (dist < 3.0 && this.sawTick <= 0) {
        enemy.applyDamage(12);
        onSawHit(12);
        this.sawTick = 0.55;
      }
    }

    const groundY = arena.getHeightAt(this.group.position.x, this.group.position.z);
    this.group.position.y = groundY;
  }
}

export class WeaponView3D {
  public readonly group = new THREE.Group();
  private readonly meshes: Record<WeaponId, THREE.Object3D>;
  private readonly flash: THREE.Mesh;
  private recoil = 0;
  private flashTime = 0;

  constructor(camera: THREE.Camera) {
    this.group.position.set(0.42, -0.34, -0.68);

    const metal = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.6, roughness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7 });
    const wood = new THREE.MeshStandardMaterial({ color: '#b67c43', roughness: 0.8 });

    // Arbalet
    const arbalet = new THREE.Group();
    const bodyA = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.65), wood);
    const bowA = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.05), metal);
    bowA.position.z = -0.28;
    arbalet.add(bodyA, bowA);

    // Gun
    const gun = new THREE.Group();
    const barrelG = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.42), dark);
    gun.add(barrelG);

    // Shotgun
    const shotgun = new THREE.Group();
    const barrelS = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.72), metal);
    const stockS = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.28), wood);
    stockS.position.z = 0.24;
    shotgun.add(barrelS, stockS);

    // F1
    const f1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#5a8f49' })
    );

    // C4
    const c4 = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.14, 0.16),
      new THREE.MeshStandardMaterial({ color: '#e63946' })
    );

    // Molotov
    const molotov = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: '#f97316', transparent: true, opacity: 0.85 })
    );

    this.meshes = { arbalet, gun, shotgun, f1, c4, molotov };
    Object.values(this.meshes).forEach((m) => {
      m.visible = false;
      this.group.add(m);
    });
    this.meshes.arbalet.visible = true;

    this.flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    this.flash.position.set(0, 0.04, -0.42);
    this.flash.visible = false;
    this.group.add(this.flash);

    camera.add(this.group);
  }

  public setWeapon(id: WeaponId): void {
    (Object.keys(this.meshes) as WeaponId[]).forEach((k) => {
      this.meshes[k].visible = k === id;
    });
  }

  public triggerFire(): void {
    this.recoil = 1;
    this.flashTime = 0.08;
  }

  public update(dtSec: number): void {
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dtSec * 6);
    }
    this.group.position.z = -0.68 + this.recoil * 0.12;
    this.group.rotation.x = this.recoil * 0.18;

    if (this.flashTime > 0) {
      this.flashTime = Math.max(0, this.flashTime - dtSec);
      this.flash.visible = this.flashTime > 0;
    } else {
      this.flash.visible = false;
    }
  }
}
