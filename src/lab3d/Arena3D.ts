import * as THREE from 'three';

export class Arena3D {
  public readonly size = 140;
  public readonly segs = 64;
  public readonly waterY = -2.2;

  public readonly terrainGeo: THREE.PlaneGeometry;
  public readonly terrainMesh: THREE.Mesh;
  public readonly waterMesh: THREE.Mesh;
  public readonly trees: THREE.Group[] = [];

  private readonly heights: Float32Array;
  private waterTime = 0;

  constructor(scene: THREE.Scene) {
    // Sky & atmospheric fog
    scene.background = new THREE.Color('#132238');
    scene.fog = new THREE.FogExp2('#1a2c44', 0.0085);

    // Lighting
    const hemi = new THREE.HemisphereLight('#bae6fd', '#334155', 0.9);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fef08a', 1.35);
    sun.position.set(35, 55, 25);
    scene.add(sun);

    // Terrain mesh
    this.terrainGeo = new THREE.PlaneGeometry(this.size, this.size, this.segs, this.segs);
    this.terrainGeo.rotateX(-Math.PI / 2);

    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    this.heights = new Float32Array(pos.count);
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.sampleInitialHeight(x, z);
      pos.setY(i, y);
      this.heights[i] = y;
      this.writeVertexColor(colors, i, y);
    }

    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, terrainMat);
    scene.add(this.terrainMesh);

    // Water lake plane
    const waterGeo = new THREE.PlaneGeometry(this.size, this.size, 24, 24);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#0ea5e9',
      transparent: true,
      opacity: 0.62,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = this.waterY;
    scene.add(this.waterMesh);

    this.spawnTrees(scene);
  }

  private sampleInitialHeight(x: number, z: number): number {
    let y =
      Math.sin(x * 0.075) * 1.9 +
      Math.cos(z * 0.065) * 2.1 +
      Math.sin((x + z) * 0.04) * 1.4;

    // Central lake basin around (0, 0)
    const dLake = Math.hypot(x - 2, z + 2);
    if (dLake < 18) {
      y -= Math.cos((dLake / 18) * (Math.PI / 2)) * 5.2;
    }

    // Elevated dry spawn plateaus for player (0, 34) & enemy (0, -32)
    const dp = Math.hypot(x, z - 34);
    if (dp < 12) {
      const b = 1 - dp / 12;
      y = y * (1 - b * 0.8) + 1.2 * (b * 0.8);
    }
    const de = Math.hypot(x, z + 32);
    if (de < 12) {
      const b = 1 - de / 12;
      y = y * (1 - b * 0.8) + 1.4 * (b * 0.8);
    }
    return y;
  }

  private writeVertexColor(colors: Float32Array, idx: number, y: number): void {
    let r = 0.25;
    let g = 0.48;
    let b = 0.24;
    if (y < -1.6) {
      // Sand / lakebed
      r = 0.56;
      g = 0.48;
      b = 0.34;
    } else if (y > 2.0) {
      // Rocky ridge
      r = 0.42;
      g = 0.45;
      b = 0.48;
    }
    colors[idx * 3] = r;
    colors[idx * 3 + 1] = g;
    colors[idx * 3 + 2] = b;
  }

  public getHeightAt(wx: number, wz: number): number {
    const half = this.size / 2;
    const gx = Math.max(0, Math.min(this.segs - 0.001, ((wx + half) / this.size) * this.segs));
    const gz = Math.max(0, Math.min(this.segs - 0.001, ((wz + half) / this.size) * this.segs));

    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const tx = gx - ix;
    const tz = gz - iz;
    const stride = this.segs + 1;

    const h00 = this.heights[iz * stride + ix];
    const h10 = this.heights[iz * stride + ix + 1];
    const h01 = this.heights[(iz + 1) * stride + ix];
    const h11 = this.heights[(iz + 1) * stride + ix + 1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  public deformCrater(wx: number, wz: number, radius: number, depth: number): void {
    const pos = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    let changed = false;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const d = Math.hypot(vx - wx, vz - wz);
      if (d < radius) {
        const carve = depth * Math.pow(1 - d / radius, 1.35);
        const ny = Math.max(-7.5, pos.getY(i) - carve);
        pos.setY(i, ny);
        this.heights[i] = ny;
        // Scorch darkening
        colors.setXYZ(
          i,
          colors.getX(i) * 0.55,
          colors.getY(i) * 0.5,
          colors.getZ(i) * 0.45
        );
        changed = true;
      }
    }

    if (changed) {
      pos.needsUpdate = true;
      colors.needsUpdate = true;
      this.terrainGeo.computeVertexNormals();
    }
  }

  private spawnTrees(scene: THREE.Scene): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.85 });

    for (let i = 0; i < 16; i++) {
      const x = (Math.random() - 0.5) * 95;
      const z = (Math.random() - 0.5) * 95;
      if (Math.hypot(x, z - 34) < 10 || Math.hypot(x, z + 32) < 10) continue;
      const y = this.getHeightAt(x, z);
      if (y < this.waterY + 0.5) continue;

      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.4, 6), trunkMat);
      trunk.position.y = 1.2;
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.8, 7), leafMat);
      crown.position.y = 3.6;
      tree.add(trunk, crown);
      tree.position.set(x, y, z);
      scene.add(tree);
      this.trees.push(tree);
    }
  }

  public update(dtSec: number): void {
    this.waterTime += dtSec * 1.8;
    this.waterMesh.position.y = this.waterY + Math.sin(this.waterTime) * 0.06;
  }
}
