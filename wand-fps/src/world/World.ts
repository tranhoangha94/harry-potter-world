import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRandom } from '../utils/random';
import {
  CASTLE_RECT,
  CLEARING,
  FOREST,
  FOREST_EDGE,
  GRAVEYARD,
  LAKE,
  NORTH_LOCH,
  OBELISK_SITES,
  WATER_LEVEL,
  PATHS,
  WORLD_RADIUS,
  distToPaths,
  heightAt,
  isWalkable,
} from './terrain';
import * as TX from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface CircleCollider {
  x: number;
  z: number;
  r: number;
  maxY: number;
}

interface Flame {
  sprite: THREE.Sprite;
  base: number;
  phase: number;
  light?: THREE.PointLight;
  lightBase?: number;
}

const CELL = 8;

export class World {
  readonly group = new THREE.Group();
  readonly boxes: BoxCollider[] = [];
  private readonly circleGrid = new Map<string, CircleCollider[]>();
  private readonly flames: Flame[] = [];
  private readonly spinning: THREE.Object3D[] = [];
  private water!: THREE.Mesh;
  private readonly rng = createSeededRandom(7);
  readonly moonDir = new THREE.Vector3(-0.45, 0.62, -0.64).normalize();
  readonly altarPos = new THREE.Vector3(GRAVEYARD.x, GRAVEYARD.h, GRAVEYARD.z);
  private altarRing!: THREE.Mesh;
  private altarLight!: THREE.PointLight;
  private ritualIntensity = 0.4;
  private readonly grassTime = { value: 0 };
  private readonly homes: Array<[number, number]> = [];
  private oakCrownGeo: THREE.BufferGeometry | null = null;
  /** Inferi may enter the courtyard only after the last chapter breaks the seal. */
  schoolOpen = false;
  private cottageGlow: THREE.MeshStandardMaterial | null = null;

  private readonly mat = {
    stone: new THREE.MeshStandardMaterial({ map: TX.stoneTexture(), color: '#b9b3a8', roughness: 0.92 }),
    darkStone: new THREE.MeshStandardMaterial({ map: TX.stoneTexture(), color: '#77736d', roughness: 0.95 }),
    roof: new THREE.MeshStandardMaterial({ map: TX.roofTexture(), color: '#9aa6c2', roughness: 0.7, metalness: 0.15 }),
    slate: new THREE.MeshStandardMaterial({ color: '#2a3038', roughness: 0.78, metalness: 0.06 }),
    glass: new THREE.MeshStandardMaterial({
      color: '#d5efe6',
      emissive: '#7ec9b4',
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.04,
      transparent: true,
      opacity: 0.72,
    }),
    window: new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: '#ffb45a', emissiveIntensity: 1.05 }),
    wood: new THREE.MeshStandardMaterial({ map: TX.woodTexture(), roughness: 0.8 }),
    iron: new THREE.MeshStandardMaterial({ color: '#25262a', roughness: 0.45, metalness: 0.85 }),
    bark: new THREE.MeshStandardMaterial({ map: TX.barkTexture(), roughness: 1 }),
    pine: new THREE.MeshStandardMaterial({ color: '#1a3324', roughness: 0.92, flatShading: true }),
    pine2: new THREE.MeshStandardMaterial({ color: '#2f5a38', roughness: 0.9, flatShading: true }),
    pineTip: new THREE.MeshStandardMaterial({ color: '#6a9a48', roughness: 0.85, flatShading: true }),
    pineLeaf: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.88, flatShading: true, side: THREE.DoubleSide }),
    foliage: new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }),
    plaster: new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.92, flatShading: true }),
    timber: new THREE.MeshStandardMaterial({ color: '#5c3a24', roughness: 0.82, flatShading: true }),
    terracotta: new THREE.MeshStandardMaterial({ color: '#c4654a', roughness: 0.78, flatShading: true }),
    tealRoof: new THREE.MeshStandardMaterial({ color: '#2f6f6c', roughness: 0.74, flatShading: true }),
    bloom: new THREE.MeshStandardMaterial({ color: '#d85a7f', roughness: 0.7, flatShading: true }),
    bloomGold: new THREE.MeshStandardMaterial({ color: '#f4c852', roughness: 0.7, flatShading: true }),
    bloomCream: new THREE.MeshStandardMaterial({ color: '#f7f1e3', roughness: 0.7, flatShading: true }),
    rock: new THREE.MeshStandardMaterial({ color: '#5c5a57', roughness: 0.95, flatShading: true }),
    grave: new THREE.MeshStandardMaterial({ map: TX.stoneTexture(), color: '#8d8a86', roughness: 1 }),
    gold: new THREE.MeshStandardMaterial({ color: '#c79a3c', roughness: 0.35, metalness: 0.9 }),
  };

  constructor() {
    this.group.name = 'world';
    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.buildCastle();
    this.buildForest();
    this.buildHamlet();
    this.buildGrass();
    this.buildGraveyard();
    this.buildProps();
  }

  // ───────────────────────────── queries ─────────────────────────────

  heightAt(x: number, z: number): number {
    return heightAt(x, z);
  }

  isWalkable(x: number, z: number): boolean {
    return isWalkable(x, z);
  }

  private addCircle(c: CircleCollider): void {
    const ix0 = Math.floor((c.x - c.r) / CELL);
    const ix1 = Math.floor((c.x + c.r) / CELL);
    const iz0 = Math.floor((c.z - c.r) / CELL);
    const iz1 = Math.floor((c.z + c.r) / CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const key = `${ix},${iz}`;
        let list = this.circleGrid.get(key);
        if (!list) {
          list = [];
          this.circleGrid.set(key, list);
        }
        list.push(c);
      }
    }
  }

  private circlesNear(x: number, z: number): CircleCollider[] | undefined {
    return this.circleGrid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  }

  /** Push a vertical capsule (feet y, radius) out of solid geometry on XZ. */
  resolve(pos: THREE.Vector3, radius: number, height = 1.8): void {
    for (const b of this.boxes) {
      if (pos.y > b.maxY - 0.2) continue;
      if (pos.y + height < -5) continue;
      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      let dx = pos.x - cx;
      let dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 < 1e-8) {
          // centre inside box: push out the shortest way
          const pushes = [pos.x - b.minX, b.maxX - pos.x, pos.z - b.minZ, b.maxZ - pos.z];
          const m = Math.min(...pushes);
          if (m === pushes[0]) pos.x = b.minX - radius;
          else if (m === pushes[1]) pos.x = b.maxX + radius;
          else if (m === pushes[2]) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        } else {
          const d = Math.sqrt(d2);
          dx /= d;
          dz /= d;
          pos.x = cx + dx * radius;
          pos.z = cz + dz * radius;
        }
      }
    }
    const near = this.circlesNear(pos.x, pos.z);
    if (near) {
      for (const c of near) {
        if (pos.y > c.maxY - 0.2) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const rr = c.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.001;
          pos.x = c.x + (dx / d) * rr;
          pos.z = c.z + (dz / d) * rr;
        }
      }
    }
    const r = Math.hypot(pos.x, pos.z);
    const lim = WORLD_RADIUS - 4;
    if (r > lim) {
      pos.x *= lim / r;
      pos.z *= lim / r;
    }
  }

  /** True if a point is inside world solids or under the ground. */
  pointSolid(p: THREE.Vector3): boolean {
    if (p.y < heightAt(p.x, p.z)) return true;
    for (const b of this.boxes) {
      if (p.y < b.maxY && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ) return true;
    }
    const near = this.circlesNear(p.x, p.z);
    if (near) {
      for (const c of near) {
        if (p.y < c.maxY && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r) return true;
      }
    }
    return false;
  }

  /** March a ray; returns distance to first solid hit or maxDist. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    const p = new THREE.Vector3();
    let t = 0.5;
    while (t < maxDist) {
      p.copy(origin).addScaledVector(dir, t);
      if (this.pointSolid(p)) {
        // refine
        let lo = t - (t < 20 ? 0.5 : 1.2);
        let hi = t;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2;
          p.copy(origin).addScaledVector(dir, mid);
          if (this.pointSolid(p)) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      t += t < 20 ? 0.5 : 1.2;
    }
    return maxDist;
  }

  setRitualIntensity(v: number): void {
    this.ritualIntensity = v;
  }

  update(dt: number, time: number): void {
    for (const f of this.flames) {
      const flick = 0.85 + Math.sin(time * 11 + f.phase) * 0.08 + Math.sin(time * 23 + f.phase * 2) * 0.07;
      f.sprite.scale.setScalar(f.base * flick);
      if (f.light && f.lightBase) f.light.intensity = f.lightBase * flick;
    }
    for (const s of this.spinning) s.rotation.y += dt * 0.25;
    if (this.altarRing) {
      this.altarRing.rotation.z += dt * 0.3 * (0.5 + this.ritualIntensity);
      const m = this.altarRing.material as THREE.MeshBasicMaterial;
      m.opacity = 0.2 + this.ritualIntensity * 0.35 + Math.sin(time * 3) * 0.06;
      this.altarLight.intensity = 6 + this.ritualIntensity * 18 + Math.sin(time * 5) * 2;
    }
    if (this.water) {
      const m = this.water.material as THREE.MeshStandardMaterial;
      if (m.normalMap) {
        m.normalMap.offset.set(time * 0.01, time * 0.007);
      }
    }
    this.grassTime.value = time;
  }

  // ───────────────────────────── builders ─────────────────────────────

  private buildSky(): void {
    const skyGeo = new THREE.SphereGeometry(500, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMoon: { value: this.moonDir },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uMoon;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 zenith = vec3(0.012, 0.018, 0.045);
          vec3 horizon = vec3(0.09, 0.12, 0.22);
          vec3 col = mix(horizon, zenith, pow(max(h, 0.0), 0.55));
          // aurora-ish dark-magic band low on the horizon
          float band = exp(-pow((h - 0.08) * 9.0, 2.0));
          col += vec3(0.02, 0.07, 0.05) * band;
          float m = max(dot(vDir, uMoon), 0.0);
          col += vec3(0.55, 0.62, 0.85) * pow(m, 60.0) * 0.6;
          col += vec3(0.2, 0.25, 0.4) * pow(m, 6.0) * 0.25;
          if (h < 0.0) col = mix(col, vec3(0.03, 0.04, 0.07), clamp(-h * 6.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.group.add(sky);

    // stars
    const starCount = 1800;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = this.rng();
      const v = this.rng() * 0.95 + 0.05;
      const theta = u * Math.PI * 2;
      const y = v;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(theta) * r * 470, y * 470, Math.sin(theta) * r * 470], i * 3);
      const b = 0.5 + this.rng() * 0.8;
      col.set([b, b, b * (1 + this.rng() * 0.2)], i * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }),
    );
    stars.frustumCulled = false;
    this.group.add(stars);

    // moon
    const moon = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: TX.glowTexture(), color: new THREE.Color(2.2, 2.3, 2.6), fog: false, depthWrite: false }),
    );
    moon.position.copy(this.moonDir).multiplyScalar(440);
    moon.scale.setScalar(70);
    this.group.add(moon);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(9, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.4), fog: false }),
    );
    disc.position.copy(this.moonDir).multiplyScalar(445);
    disc.lookAt(0, 0, 0);
    this.group.add(disc);
  }

  private buildTerrain(): void {
    const size = 420;
    const seg = 210;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color('#6e8f46');
    const grassDark = new THREE.Color('#3c5c32');
    const dirt = new THREE.Color('#7a6248');
    const rock = new THREE.Color('#7b7873');
    const sand = new THREE.Color('#8f8166');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const n = Math.sin(x * 0.3) * Math.cos(z * 0.27) * 0.5 + 0.5;
      tmp.copy(grass).lerp(grassDark, n * 0.7);
      const fd = Math.hypot(x - FOREST.x, z - FOREST.z);
      if (fd < FOREST.r) tmp.lerp(grassDark, 0.5);
      const pd = distToPaths(x, z);
      if (pd < 3.2) tmp.lerp(dirt, (1 - pd / 3.2) * 0.9);
      const gd = Math.hypot(x - GRAVEYARD.x, z - GRAVEYARD.z);
      if (gd < GRAVEYARD.r + 4) tmp.lerp(new THREE.Color('#545948'), 0.6 * (1 - Math.max(0, gd - GRAVEYARD.r) / 4));
      if (h < 0.2 && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6) tmp.lerp(sand, 0.7);
      if (h > 8) tmp.lerp(rock, Math.min(1, (h - 8) / 10));
      if (z < -42 && h < 1.5) tmp.lerp(rock, Math.min(1, (1.5 - h) / 6));
      colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tex = TX.grassTexture().clone();
    tex.needsUpdate = true;
    tex.repeat.set(70, 70);
    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.95 }),
    );
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    this.group.add(terrain);
  }

  private buildWater(): void {
    const normal = TX.cobbleTexture().clone();
    normal.needsUpdate = true;
    normal.repeat.set(10, 10);
    const geo = new THREE.CircleGeometry(LAKE.r + 14, 64);
    geo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: '#0d1a2a',
        roughness: 0.08,
        metalness: 0.7,
        transparent: true,
        opacity: 0.92,
        normalMap: normal,
        normalScale: new THREE.Vector2(0.15, 0.15),
      }),
    );
    water.position.set(LAKE.x, WATER_LEVEL, LAKE.z);
    water.receiveShadow = true;
    this.water = water;
    this.group.add(water);
  }

  private addBox(
    mesh: THREE.Mesh,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    collide = true,
  ): THREE.Mesh {
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    if (collide) this.boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, maxY: y + h });
    return mesh;
  }

  private stoneBox(x: number, y: number, z: number, w: number, h: number, d: number, collide = true): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    // scale UVs to world size so bricks stay ~1m tall
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const n = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(n.getX(i));
      const ny = Math.abs(n.getY(i));
      const sx = nx > 0.5 ? d : w;
      const sy = ny > 0.5 ? d : h;
      uv.setXY(i, (uv.getX(i) * sx) / 4, (uv.getY(i) * sy) / 4);
    }
    return this.addBox(new THREE.Mesh(geo, this.mat.stone), x, y, z, w, h, d, collide);
  }

  private wall(x0: number, z0: number, x1: number, z1: number, height: number, thick: number, merlonMesh: THREE.Vector3[]): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    this.stoneBox(cx, 0, cz, alongX ? len : thick, height, alongX ? thick : len);
    const count = Math.floor(len / 2.2);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const mx = x0 + (x1 - x0) * t;
      const mz = z0 + (z1 - z0) * t;
      merlonMesh.push(new THREE.Vector3(mx, height + 0.55, mz));
    }
  }

  private tower(x: number, z: number, radius: number, height: number, roofH: number, windows = 3): void {
    const geo = new THREE.CylinderGeometry(radius, radius * 1.08, height, 20, 1);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * radius * Math.PI * 2) / 4, (uv.getY(i) * height) / 4);
    const body = new THREE.Mesh(geo, this.mat.stone);
    body.position.set(x, height / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);
    // corbel ring
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.18, radius, 0.9, 20), this.mat.darkStone);
    ring.position.set(x, height + 0.45, z);
    ring.castShadow = true;
    this.group.add(ring);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.25, roofH, 12, 1), this.mat.slate);
    roof.position.set(x, height + 0.9 + roofH / 2, z);
    roof.castShadow = true;
    this.group.add(roof);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 6), this.mat.darkStone);
    spire.position.set(x, height + 0.9 + roofH + 1, z);
    this.group.add(spire);
    // lit windows facing all around
    const winGeo = new THREE.PlaneGeometry(0.7, 1.5);
    for (let level = 0; level < windows; level++) {
      const y = height * (0.35 + level * (0.55 / Math.max(1, windows)));
      const n = 4;
      for (let k = 0; k < n; k++) {
        if (this.rng() < 0.3) continue;
        const a = (k / n) * Math.PI * 2 + level * 0.7;
        const w = new THREE.Mesh(winGeo, this.mat.window);
        w.position.set(x + Math.cos(a) * (radius + 0.05), y, z + Math.sin(a) * (radius + 0.05));
        w.lookAt(x + Math.cos(a) * 10, y, z + Math.sin(a) * 10);
        this.group.add(w);
      }
    }
    this.addCircle({ x, z, r: radius * 1.05, maxY: height + roofH });
  }

  private torch(x: number, y: number, z: number, withLight: boolean, color = '#ffa040'): void {
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.6, 6), this.mat.iron);
    holder.position.set(x, y - 0.3, z);
    this.group.add(holder);
    const c = new THREE.Color(color).multiplyScalar(3.2);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: TX.glowTexture(), color: c, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    sprite.position.set(x, y + 0.1, z);
    sprite.scale.setScalar(1.1);
    this.group.add(sprite);
    const f: Flame = { sprite, base: 1.1, phase: this.rng() * 10 };
    if (withLight) {
      const light = new THREE.PointLight(color, 32, 22, 1.5);
      light.position.set(x, y + 0.4, z);
      this.group.add(light);
      f.light = light;
      f.lightBase = 32;
    }
    this.flames.push(f);
  }

  private banner(x: number, y: number, z: number, rotY: number, main: string, accent: string): void {
    const b = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 3.4),
      new THREE.MeshStandardMaterial({ map: TX.bannerTexture(main, accent), side: THREE.DoubleSide, transparent: true, alphaTest: 0.5, roughness: 0.85 }),
    );
    b.position.set(x, y, z);
    b.rotation.y = rotY;
    this.group.add(b);
  }

  /** A turret standing on the ground or on a roof. Dark cone, like the reference spires. */
  private turret(x: number, z: number, radius: number, base: number, height: number, roofH: number): void {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, height, 10), this.mat.stone);
    body.position.set(x, base + height / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    this.group.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.45, roofH, 10), this.mat.slate);
    roof.position.set(x, base + height + roofH / 2, z);
    roof.castShadow = true;
    this.group.add(roof);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.3, 6), this.mat.darkStone);
    finial.position.set(x, base + height + roofH + 0.55, z);
    this.group.add(finial);
    this.addCircle({ x, z, r: radius * 1.08, maxY: base + height + roofH });
  }

  /** Long pale glass roofs in the lower court, one each side of the gate path. */
  private glassHouse(x: number, z: number): void {
    const w = 7.2;
    const d = 15;
    const h = 2.6;
    this.stoneBox(x, 0, z, w, h, d);
    for (const side of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.12, d + 0.3), this.mat.glass);
      slab.position.set(x + side * w * 0.22, h + 1.15, z);
      slab.rotation.z = -side * 0.42;
      slab.castShadow = true;
      this.group.add(slab);
    }
    for (let i = -3; i <= 3; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.9, 0.08), this.mat.darkStone);
      rib.position.set(x, h + 0.7, z + i * 2.1);
      this.group.add(rib);
    }
  }

  /**
   * Massing taken from the school reference: a spired keep, an east range
   * joined by a bridge, a north wing, glass houses, and one free-standing spire.
   * The south gate and the fountain court stay open.
   */
  private buildCastleMass(): void {
    this.glassHouse(-12.4, 26);
    this.glassHouse(12.4, 26);

    const kh = 15;
    this.stoneBox(-1, 0, -1, 18, kh, 14);
    this.turret(-6, -5, 2.5, 0, 18, 10);
    this.turret(6, -4, 2.1, 0, 16, 8);
    this.turret(-8, 3, 1.7, 0, 12, 6);
    this.turret(-3, -4, 1.8, kh, 6, 9);
    this.turret(2, -2, 1.45, kh, 4, 7);
    this.turret(-1, 2, 1.2, kh, 3, 5);
    this.turret(5, 1, 1.15, kh, 5, 6);

    const doorZ = 6.05;
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 5.2),
      new THREE.MeshStandardMaterial({ map: TX.woodTexture(), roughness: 0.8 }),
    );
    door.position.set(-1, 2.6, doorZ);
    this.group.add(door);
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), this.mat.window);
    rose.position.set(-1, 11.2, doorZ);
    this.group.add(rose);
    const lancet = new THREE.PlaneGeometry(0.7, 2.4);
    for (const x of [-6.2, -4.2, 1.4, 3.4, 5.4]) {
      for (const y of [4.2, 8.4]) {
        const w = new THREE.Mesh(lancet, this.mat.window);
        w.position.set(x, y, doorZ);
        this.group.add(w);
      }
    }
    for (let s = 0; s < 3; s++) {
      this.stoneBox(-1, 0, 7.2 + s * 0.7, 7 - s, 0.45 - s * 0.1, 1.1, false);
    }

    this.stoneBox(-1, 0, -17, 16, 9, 7);
    const wing = new THREE.Shape();
    wing.moveTo(-8.4, 0);
    wing.lineTo(8.4, 0);
    wing.lineTo(0, 5.5);
    wing.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 8, bevelEnabled: false });
    wingGeo.translate(0, 0, -4);
    const wingRoof = new THREE.Mesh(wingGeo, this.mat.slate);
    wingRoof.position.set(-1, 9, -17);
    wingRoof.castShadow = true;
    this.group.add(wingRoof);

    this.stoneBox(18, 0, -8, 9, 12, 12);
    this.turret(20, -13, 2.2, 0, 16, 9);
    this.turret(16, -3, 1.7, 0, 11, 6);
    this.turret(21, -7, 1.15, 12, 4, 6);
    this.stoneBox(12, 8.4, -4, 8, 1.15, 2.8, false);
    this.stoneBox(12, 0, -4, 1.6, 8.4, 1.6);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.6, 8, 16), this.mat.stone);
    drum.position.set(-21, 4, 8);
    drum.castShadow = true;
    drum.receiveShadow = true;
    this.group.add(drum);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.mat.slate);
    dome.position.set(-21, 8, 8);
    dome.castShadow = true;
    this.group.add(dome);
    this.addCircle({ x: -21, z: 8, r: 3.7, maxY: 12 });

    this.turret(-25, -18, 1.35, 0, 20, 8);

    this.stoneBox(-22, 5.2, 20, 3.2, 1.1, 18, false);
    for (const [x, z] of [
      [-22, 28],
      [-22, 20],
      [-22, 13],
    ] as Array<[number, number]>) {
      this.stoneBox(x, 0, z, 1.7, 5.2, 1.7);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.28, 6, 14, Math.PI), this.mat.darkStone);
      arch.position.set(x, 3.4, z - 2.2);
      arch.rotation.y = Math.PI / 2;
      this.group.add(arch);
    }
  }

  private buildCastle(): void {
    const merlons: THREE.Vector3[] = [];
    const wallH = 9;
    const t = 2.2;
    // courtyard floor
    const cob = TX.cobbleTexture().clone();
    cob.needsUpdate = true;
    cob.repeat.set(16, 20);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(CASTLE_RECT.maxX - CASTLE_RECT.minX, CASTLE_RECT.maxZ - CASTLE_RECT.minZ),
      new THREE.MeshStandardMaterial({ map: cob, roughness: 0.9, color: '#a8a39a' }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, (CASTLE_RECT.minZ + CASTLE_RECT.maxZ) / 2);
    floor.receiveShadow = true;
    this.group.add(floor);

    // outer walls
    this.wall(-28, -26, -28, 40, wallH, t, merlons); // west
    this.wall(28, -26, 28, 40, wallH, t, merlons); // east
    this.wall(-28, 40, -6.5, 40, wallH, t, merlons); // south-left
    this.wall(6.5, 40, 28, 40, wallH, t, merlons); // south-right
    this.wall(-28, -26, -18, -26, wallH, t, merlons);
    this.wall(18, -26, 28, -26, wallH, t, merlons);
    // gate arch lintel
    this.stoneBox(0, 7.2, 40, 13, 3.4, t + 0.4, false);
    // portcullis (raised) silhouette
    const bars = new THREE.Group();
    for (let i = -5; i <= 5; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), this.mat.iron);
      bar.position.set(i * 0.55, 6.1, 40);
      bars.add(bar);
    }
    this.group.add(bars);

    this.buildCastleMass();

    // Curtain-wall towers. The gate opening stays between the two southern ones.
    this.tower(-28, -26, 4.6, 20, 11, 3);
    this.tower(28, -26, 4.6, 20, 11, 3);
    this.tower(-28, 40, 4.6, 18, 10, 3);
    this.tower(28, 40, 4.6, 18, 10, 3);
    this.tower(-6.8, 40, 2.9, 13, 6, 2);
    this.tower(6.8, 40, 2.9, 13, 6, 2);

    // merlons, instanced
    const mGeo = new THREE.BoxGeometry(1.1, 1.1, 2.4);
    const merlonInst = new THREE.InstancedMesh(mGeo, this.mat.stone, merlons.length);
    const m4 = new THREE.Matrix4();
    merlons.forEach((p, i) => {
      // orient along wall: walls along X have small z extents
      const alongX = Math.abs(p.z - 40) < 0.1 || Math.abs(p.z + 26) < 0.1;
      m4.makeRotationY(alongX ? Math.PI / 2 : 0);
      m4.setPosition(p);
      merlonInst.setMatrixAt(i, m4);
    });
    merlonInst.castShadow = true;
    merlonInst.receiveShadow = true;
    this.group.add(merlonInst);

    // fountain
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.9, 28, 1, true), this.mat.stone);
    basin.position.set(0, 0.45, 16);
    basin.castShadow = true;
    this.group.add(basin);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.22, 8, 32), this.mat.darkStone);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.9, 16);
    this.group.add(rim);
    const fwater = new THREE.Mesh(
      new THREE.CircleGeometry(3.3, 28),
      new THREE.MeshStandardMaterial({ color: '#1d3a52', roughness: 0.05, metalness: 0.6, emissive: '#0a2a3a', emissiveIntensity: 0.6 }),
    );
    fwater.rotation.x = -Math.PI / 2;
    fwater.position.set(0, 0.7, 16);
    this.group.add(fwater);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 3, 10), this.mat.stone);
    pillar.position.set(0, 1.5, 16);
    pillar.castShadow = true;
    this.group.add(pillar);
    // floating crystal on the fountain — a landmark
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.6, 0),
      new THREE.MeshStandardMaterial({ color: '#7fd4ff', emissive: '#3aa8ff', emissiveIntensity: 2.4, roughness: 0.1 }),
    );
    crystal.position.set(0, 3.8, 16);
    crystal.scale.y = 1.6;
    this.spinning.push(crystal);
    this.group.add(crystal);
    const fl = new THREE.PointLight('#6cc4ff', 10, 18, 1.6);
    fl.position.set(0, 4, 16);
    this.group.add(fl);
    this.addCircle({ x: 0, z: 16, r: 3.6, maxY: 4 });

    // torches along walls & gate
    const torchPos: Array<[number, number, number, boolean]> = [
      [-3.2, 4.2, 41.4, true],
      [3.2, 4.2, 41.4, true],
      [-3, 4.5, -3.6, true],
      [3, 4.5, -3.6, true],
      [-6.5, 4.2, 38.6, true],
      [6.5, 4.2, 38.6, false],
    ];
    for (let z = -16; z <= 34; z += 9) {
      const lit = Math.round((z + 16) / 9) % 2 === 0;
      torchPos.push([-26.6, 4, z, lit], [26.6, 4, z, !lit]);
    }
    for (const [x, y, z, l] of torchPos) this.torch(x, y, z, l);

    // banners in house-like colour pairs
    this.banner(-26.7, 6, 18, Math.PI / 2, '#7a1515', '#d4a52a');
    this.banner(26.7, 6, 18, -Math.PI / 2, '#16502e', '#b8bcc4');
    this.banner(-26.7, 6, 0, Math.PI / 2, '#1a2e66', '#b07a3a');
    this.banner(26.7, 6, 0, -Math.PI / 2, '#a8861c', '#1a1a1a');

    // courtyard trees & benches
    for (const [x, z] of [
      [-18, 30],
      [18, 30],
      [-18, 6],
      [18, 6],
    ]) {
      this.oakTree(x, z, 1.2);
      this.addCircle({ x, z, r: 0.6, maxY: 10 });
    }
    for (const [x, z, r] of [
      [-10, 16, 0],
      [10, 16, 0],
      [-14, 34, Math.PI / 2],
    ]) {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 0.7), this.mat.wood);
      seat.position.y = 0.5;
      bench.add(seat);
      for (const lx of [-1.3, 1.3]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.5, 0.6), this.mat.iron);
        leg.position.set(lx, 0.25, 0);
        bench.add(leg);
      }
      bench.position.set(x, 0, z);
      bench.rotation.y = r;
      bench.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      this.group.add(bench);
    }

    this.banner(-6.8, 8.5, 43.2, 0, '#4a2060', '#d4a52a');
    this.banner(6.8, 8.5, 43.2, 0, '#4a2060', '#d4a52a');
    this.stoneBox(0, 12.2, 40, 16, 1.1, 7.2, false);
    this.buildApproach();
    this.buildCrag();
  }

  /** Stone causeway from the south gate up into the trees, the only easy way onto the crag. */
  private buildApproach(): void {
    for (let z = 44; z <= 76; z += 2.4) {
      const y = heightAt(0, z);
      this.stoneBox(0, y - 0.2, z, 6.2, 0.26, 2.5, false);
    }
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 48 + (i % 8) * 3.4;
      const x = side * (6.2 + (i % 3) * 1.6);
      const y = heightAt(x, z);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (i % 4) * 0.22, 0), this.mat.rock);
      rock.position.set(x, y + 0.25, z);
      rock.rotation.set(i, i * 0.7, 0.3);
      rock.castShadow = true;
      this.group.add(rock);
    }
    for (const x of [-4.4, 4.4]) {
      const z = FOREST_EDGE.z;
      const y = heightAt(x, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.6, 8), this.mat.darkStone);
      post.position.set(x, y + 1.3, z);
      post.castShadow = true;
      this.group.add(post);
    }
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 16),
      new THREE.MeshBasicMaterial({ color: '#c5d0c8', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    mist.position.set(0, heightAt(0, 88) + 1.8, 88);
    this.group.add(mist);
  }

  /** North face: a loch under the crag, with rock along the lip. */
  private buildCrag(): void {
    const loch = new THREE.Mesh(
      new THREE.CircleGeometry(NORTH_LOCH.r, 36),
      new THREE.MeshStandardMaterial({ color: '#0a1624', roughness: 0.06, metalness: 0.75, transparent: true, opacity: 0.94 }),
    );
    loch.rotation.x = -Math.PI / 2;
    loch.position.set(NORTH_LOCH.x, WATER_LEVEL + 0.05, NORTH_LOCH.z);
    loch.receiveShadow = true;
    this.group.add(loch);
    for (let i = 0; i < 28; i++) {
      const x = -22 + (i % 10) * 4.8;
      const z = -46 - Math.floor(i / 10) * 5.5;
      const y = heightAt(x, z);
      const s = 1.3 + (i % 5) * 0.4;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), this.mat.rock);
      rock.position.set(x, y + s * 0.3, z);
      rock.rotation.set(i * 0.4, i * 0.8, 0.2);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }
  }

  /** Courtyard camphor: crooked trunk, buttress roots, and clumped foliage. */
  private oakTree(x: number, z: number, s: number): void {
    const y = heightAt(x, z);
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.42 * s, 3.1 * s, 7), this.mat.bark);
    trunk.position.y = 1.55 * s;
    trunk.rotation.z = 0.12;
    trunk.rotation.x = -0.05;
    g.add(trunk);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const root = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.13 * s, 1.15 * s, 5), this.mat.bark);
      root.position.set(Math.cos(a) * 0.38 * s, 0.28 * s, Math.sin(a) * 0.38 * s);
      root.rotation.z = Math.cos(a) * 0.95;
      root.rotation.x = -Math.sin(a) * 0.95;
      g.add(root);
    }
    if (!this.oakCrownGeo) this.oakCrownGeo = this.makeOakCrown();
    const crown = new THREE.Mesh(this.oakCrownGeo, this.mat.foliage);
    crown.scale.setScalar(s);
    g.add(crown);
    g.position.set(x, y, z);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    this.group.add(g);
  }

  private treeAllowed(x: number, z: number): boolean {
    if (x > CASTLE_RECT.minX - 10 && x < CASTLE_RECT.maxX + 10 && z > CASTLE_RECT.minZ - 10 && z < CASTLE_RECT.maxZ + 8) return false;
    if (distToPaths(x, z) < 4) return false;
    if (Math.hypot(x - CLEARING.x, z - CLEARING.z) < CLEARING.r) return false;
    if (Math.hypot(x - GRAVEYARD.x, z - GRAVEYARD.z) < GRAVEYARD.r + 3) return false;
    for (const o of OBELISK_SITES) if (Math.hypot(x - o.x, z - o.z) < 12) return false;
    if (!isWalkable(x, z)) return false;
    if (heightAt(x, z) < 0) return false;
    return true;
  }

  private buildForest(): void {
    const trunkGeo = this.flaredPineTrunk();
    const spots: Array<[number, number, number]> = [];
    let tries = 0;
    while (spots.length < 520 && tries < 8000) {
      tries++;
      let x: number;
      let z: number;
      if (spots.length < 340) {
        const a = this.rng() * Math.PI * 2;
        const r = Math.sqrt(this.rng()) * FOREST.r;
        x = FOREST.x + Math.cos(a) * r;
        z = FOREST.z + Math.sin(a) * r;
      } else {
        x = (this.rng() - 0.5) * 2 * (WORLD_RADIUS - 6);
        z = (this.rng() - 0.5) * 2 * (WORLD_RADIUS - 6);
        if (Math.hypot(x, z) > WORLD_RADIUS - 6) continue;
        if (this.rng() < 0.4) continue;
      }
      if (!this.treeAllowed(x, z)) continue;
      let crowded = false;
      for (const s of spots) {
        if ((s[0] - x) ** 2 + (s[1] - z) ** 2 < 9) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      spots.push([x, z, 0.8 + this.rng() * 0.9]);
    }
    // A denser belt on both shoulders of the south road, so the opening reads as a treeline.
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 58 + (i % 14) * 2.6;
      const x = side * (9 + (i % 5) * 2.2);
      if (!this.treeAllowed(x, z)) continue;
      spots.push([x, z, 0.95 + (i % 3) * 0.12]);
    }
    // ring of mountain-side pines
    for (let i = 0; i < 140; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = WORLD_RADIUS - 2 + this.rng() * 30;
      spots.push([Math.cos(a) * r, Math.sin(a) * r, 1 + this.rng() * 0.8]);
    }

    const cluster = this.pineCluster();
    const trunks = new THREE.InstancedMesh(trunkGeo, this.mat.bark, spots.length);
    const canopy = new THREE.InstancedMesh(cluster, this.mat.pineLeaf, spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    spots.forEach(([x, z, s], i) => {
      const y = heightAt(x, z) - 0.2;
      const h = 9 * s;
      const lean = Math.cos(i * 1.7);
      q.setFromEuler(new THREE.Euler(0, this.rng() * 6.28, 0));
      p.set(x, y, z);
      sc.set(s * 1.2, h * 0.4, s * 1.2);
      m.compose(p, q, sc);
      trunks.setMatrixAt(i, m);
      q.setFromEuler(new THREE.Euler(lean * 0.035, this.rng() * 6.28, Math.sin(i * 0.9) * 0.03));
      p.set(x + lean * 0.18 * s, y + h * 0.2, z);
      const treeH = h * 0.72;
      sc.set(treeH, treeH, treeH);
      m.compose(p, q, sc);
      canopy.setMatrixAt(i, m);
      if (Math.hypot(x, z) < WORLD_RADIUS) this.addCircle({ x, z, r: 0.45 * s + 0.15, maxY: y + h });
    });
    for (const inst of [trunks, canopy]) {
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    // rocks
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, this.mat.rock, 110);
    for (let i = 0; i < 110; i++) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 20; k++) {
        x = (this.rng() - 0.5) * 2 * (WORLD_RADIUS - 8);
        z = (this.rng() - 0.5) * 2 * (WORLD_RADIUS - 8);
        if (this.treeAllowed(x, z)) break;
      }
      const s = 0.4 + this.rng() * 1.4;
      q.setFromEuler(new THREE.Euler(this.rng() * 3, this.rng() * 3, this.rng() * 3));
      p.set(x, heightAt(x, z) + s * 0.2, z);
      sc.set(s * (1 + this.rng() * 0.6), s * 0.7, s);
      m.compose(p, q, sc);
      rocks.setMatrixAt(i, m);
      if (s > 0.9) this.addCircle({ x, z, r: s * 0.9, maxY: p.y + s * 0.6 });
    }
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.group.add(rocks);

    // clearing: abandoned cult camp — tents, campfire (landmark for quest 2)
    const cy = heightAt(CLEARING.x, CLEARING.z);
    this.torch(CLEARING.x, cy + 0.5, CLEARING.z, true, '#ff7a2a');
    const logs = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 6), this.mat.bark);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i / 5) * Math.PI;
      log.position.y = 0.15;
      logs.add(log);
    }
    logs.position.set(CLEARING.x, cy, CLEARING.z);
    this.group.add(logs);
    for (const [ox, oz, r] of [
      [-6, -3, 0.6],
      [5, -5, -0.4],
      [3, 6, 2.2],
    ]) {
      const tent = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 2.8, 4, 1, true),
        new THREE.MeshStandardMaterial({ color: '#3a2f2a', roughness: 1, side: THREE.DoubleSide, flatShading: true }),
      );
      const tx = CLEARING.x + ox;
      const tz = CLEARING.z + oz;
      tent.position.set(tx, heightAt(tx, tz) + 1.4, tz);
      tent.rotation.y = r;
      tent.castShadow = true;
      this.group.add(tent);
      this.addCircle({ x: tx, z: tz, r: 1.7, maxY: 3 });
    }
  }

  /** Unit-height pine: flared buttress, a slight crook, then a thin tip. */
  private flaredPineTrunk(): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(0.07, 0.34, 1, 7, 5);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const flare = y < 0.22 ? 1 + (0.22 - y) * 2.4 : 1;
      const crook = Math.sin(y * Math.PI) * 0.07;
      p.setX(i, p.getX(i) * flare + crook);
      p.setZ(i, p.getZ(i) * flare);
    }
    g.computeVertexNormals();
    return g;
  }

  /** Cottages along the south road: plaster, timber, steep gable, chimney, window box. */
  private buildHamlet(): void {
    const homes: Array<[number, number, number, boolean]> = [
      [-16, 52, 0.35, false],
      [15, 58, -0.5, true],
      [-18, 70, 0.15, true],
      [16, 76, 2.5, false],
      [-11, 86, 0.75, false],
    ];
    homes.forEach(([x, z, rot, teal], i) => {
      if (!isWalkable(x, z) || heightAt(x, z) < 0.2) return;
      this.homes.push([x, z]);
      this.cottage(x, z, rot, teal, i);
    });
  }

  /** Crossed leaf cards: dark core, sunlit tips. Shared by the courtyard camphors. */
  private makeOakCrown(): THREE.BufferGeometry {
    const clumps: Array<[number, number, number, number]> = [
      [0, 4.15, 0, 1.65],
      [0.95, 3.55, 0.35, 1.3],
      [-0.85, 3.7, -0.25, 1.25],
      [0.15, 4.85, -0.55, 1.05],
      [-0.35, 4.55, 0.75, 1.1],
      [0.55, 5.25, 0.05, 0.72],
      [-0.15, 5.05, -0.15, 0.62],
    ];
    const dark = new THREE.Color('#1a3d28');
    const mid = new THREE.Color('#3f7a38');
    const tip = new THREE.Color('#b6dc72');
    const tint = new THREE.Color();
    const parts: THREE.BufferGeometry[] = [];
    clumps.forEach(([cx, cy, cz, r], i) => {
      for (let k = 0; k < 6; k++) {
        const plane = new THREE.PlaneGeometry(r * 1.05, r * 0.78);
        const pos = plane.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        for (let v = 0; v < pos.count; v++) {
          const t = pos.getY(v) / (r * 0.78) + 0.5;
          tint.copy(dark).lerp(mid, t);
          if (t > 0.45) tint.lerp(tip, (t - 0.45) * 1.3);
          colors.set([tint.r, tint.g, tint.b], v * 3);
        }
        plane.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const ang = (k / 6) * Math.PI * 2 + i;
        plane.rotateX(0.4 + (k % 3) * 0.35);
        plane.rotateY(ang);
        plane.translate(cx + Math.cos(ang) * r * 0.28, cy + ((k % 3) - 1) * r * 0.12, cz + Math.sin(ang) * r * 0.28);
        parts.push(plane);
      }
    });
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return new THREE.SphereGeometry(1.4, 8, 6);
    merged.computeVertexNormals();
    return merged;
  }

  /** One pine: scalloped bough tiers that droop at the tips, dark inside and lit at the ends. */
  private pineCluster(): THREE.BufferGeometry {
    const dark = new THREE.Color('#14301e');
    const mid = new THREE.Color('#3c7340');
    const tip = new THREE.Color('#9ed46a');
    const tint = new THREE.Color();
    const parts: THREE.BufferGeometry[] = [];
    const paint = (geo: THREE.BufferGeometry) => {
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const rad = Math.hypot(pos.getX(i), pos.getZ(i));
        const h = Math.min(1, Math.max(0, pos.getY(i)));
        tint.copy(dark).lerp(mid, Math.min(1, rad * 1.6));
        tint.lerp(tip, Math.max(0, h - 0.25) * 0.85);
        colors.set([tint.r, tint.g, tint.b], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      parts.push(geo.toNonIndexed());
      geo.dispose();
    };
    const leader = new THREE.ConeGeometry(0.16, 0.55, 6);
    leader.translate(0, 0.78, 0);
    paint(leader);
    for (let t = 0; t < 4; t++) {
      const y = 0.08 + t * 0.2;
      const scale = 1 - t * 0.16;
      const count = 5;
      for (let b = 0; b < count; b++) {
        const branch = new THREE.ConeGeometry(0.11 * scale, 0.42 * scale, 5);
        branch.translate(0, 0.21 * scale, 0);
        branch.rotateZ(-Math.PI / 2 - 0.5);
        branch.rotateY((b / count) * Math.PI * 2 + t * 0.55);
        branch.translate(0, y, 0);
        paint(branch);
      }
    }
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return new THREE.ConeGeometry(1, 1, 8);
    merged.computeVertexNormals();
    return merged;
  }

  private gableRoof(width: number, rise: number, depth: number, material: THREE.Material): THREE.Mesh {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  private hipRoof(width: number, rise: number, depth: number, material: THREE.Material): THREE.Mesh {
    const hw = width / 2;
    const hd = depth / 2;
    const geo = new THREE.BufferGeometry();
    const v = new Float32Array([
      -hw, 0, -hd, hw, 0, -hd, 0, rise, 0,
      hw, 0, -hd, hw, 0, hd, 0, rise, 0,
      hw, 0, hd, -hw, 0, hd, 0, rise, 0,
      -hw, 0, hd, -hw, 0, -hd, 0, rise, 0,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  private addWindow(g: THREE.Group, x: number, y: number, z: number, w: number, h: number, rotY: number): void {
    if (!this.cottageGlow) {
      this.cottageGlow = this.mat.window.clone();
      this.cottageGlow.emissiveIntensity = 2.2;
    }
    const frame = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), this.cottageGlow);
    frame.add(pane);
    const t = 0.055;
    const bar = (sx: number, sy: number, sz: number, bw: number, bh: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.08), this.mat.timber);
      m.position.set(sx, sy, sz);
      frame.add(m);
    };
    bar(0, h / 2, 0.02, w + 0.12, t);
    bar(0, -h / 2, 0.02, w + 0.12, t);
    bar(-w / 2, 0, 0.02, t, h);
    bar(w / 2, 0, 0.02, t, h);
    bar(0, 0, 0.03, t * 0.7, h);
    bar(0, 0, 0.03, w, t * 0.7);
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;
    g.add(frame);
  }

  private cottage(x: number, z: number, rot: number, teal: boolean, variant: number): void {
    const y = heightAt(x, z);
    const g = new THREE.Group();
    const w = 4.2;
    const h = 2.7;
    const d = 3.5;
    const roofMat = teal ? this.mat.tealRoof : this.mat.terracotta;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.32, d + 0.45), this.mat.stone);
    plinth.position.y = 0.16;
    g.add(plinth);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat.plaster);
    wall.position.y = 0.32 + h / 2;
    g.add(wall);
    for (const sx of [-w / 2, w / 2]) {
      for (const sz of [-d / 2, d / 2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, h, 0.16), this.mat.timber);
        post.position.set(sx, 0.32 + h / 2, sz);
        g.add(post);
      }
    }
    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.14, d + 0.18), this.mat.timber);
    belt.position.y = 0.32 + h * 0.55;
    g.add(belt);

    const roof = teal
      ? this.hipRoof(w + 1.05, 1.55, d + 0.85, roofMat)
      : this.gableRoof(w + 0.95, 1.7, d + 0.75, roofMat);
    roof.position.y = 0.32 + h;
    g.add(roof);
    const eaves = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.1, d + 0.95), this.mat.timber);
    eaves.position.y = 0.32 + h + 0.02;
    g.add(eaves);

    const chimX = -w * 0.22;
    const chimZ = 0.15;
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.4, 0.55), this.mat.darkStone);
    chim.position.set(chimX, 0.32 + h + 1.35, chimZ);
    g.add(chim);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, 0.74), this.mat.darkStone);
    cap.position.set(chimX, 0.32 + h + 2.58, chimZ);
    g.add(cap);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.28, 6), this.mat.darkStone);
    pot.position.set(chimX, 0.32 + h + 2.78, chimZ);
    g.add(pot);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 0.08), this.mat.timber);
    door.position.set(-0.7, 0.32 + 0.78, -d / 2 - 0.02);
    g.add(door);
    for (let st = 0; st < 3; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.32), this.mat.stone);
      step.position.set(-0.7, 0.08 + st * 0.08, -d / 2 - 0.22 - st * 0.28);
      g.add(step);
    }

    this.addWindow(g, 0.85, 0.32 + 1.45, -d / 2 - 0.04, 0.78, 0.7, 0);
    this.addWindow(g, 0.15, 0.32 + 1.45, d / 2 + 0.04, 0.72, 0.66, Math.PI);
    this.addWindow(g, -w / 2 - 0.04, 0.32 + 1.45, 0.15, 0.62, 0.66, -Math.PI / 2);

    if (!teal) {
      const dx = variant % 2 === 0 ? 0.35 : -0.25;
      const dy = 0.32 + h + 0.7;
      const dz = -0.55;
      const dormer = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 0.9), this.mat.plaster);
      dormer.position.set(dx, dy, dz);
      g.add(dormer);
      const dRoof = this.gableRoof(1.4, 0.48, 1.05, roofMat);
      dRoof.position.set(dx, dy + 0.38, dz);
      g.add(dRoof);
      this.addWindow(g, dx, dy, dz - 0.5, 0.46, 0.42, 0);
    }

    const yard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.28), this.mat.stone);
    yard.position.set(w * 0.5 + 1.35, 0.28, 0.15);
    g.add(yard);
    const yardCap = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 0.4), this.mat.darkStone);
    yardCap.position.set(w * 0.5 + 1.35, 0.58, 0.15);
    g.add(yardCap);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.24), this.mat.timber);
    box.position.set(0.78, 0.32 + 1.02, -d / 2 - 0.18);
    g.add(box);
    const petals = [this.mat.bloom, this.mat.bloomGold, this.mat.bloomCream];
    for (let i = -2; i <= 2; i++) {
      const flower = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), petals[(i + 2) % 3]);
      flower.position.set(0.78 + i * 0.16, 0.32 + 1.18, -d / 2 - 0.18);
      g.add(flower);
    }

    g.position.set(x, y, z);
    g.rotation.y = rot;
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    this.group.add(g);
    this.addCircle({ x, z, r: 2.7, maxY: y + h + 2.2 });
  }

  private grassAllowed(x: number, z: number): boolean {
    if (heightAt(x, z) < 0.2) return false;
    if (!isWalkable(x, z)) return false;
    if (x > CASTLE_RECT.minX - 1 && x < CASTLE_RECT.maxX + 1 && z > CASTLE_RECT.minZ - 1 && z < CASTLE_RECT.maxZ + 1) return false;
    if (distToPaths(x, z) < 2.3) return false;
    if (Math.hypot(x - GRAVEYARD.x, z - GRAVEYARD.z) < GRAVEYARD.r - 1) return false;
    if (Math.hypot(x - CLEARING.x, z - CLEARING.z) < 7) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2) return false;
    for (const [hx, hz] of this.homes) if ((hx - x) ** 2 + (hz - z) ** 2 < 14) return false;
    return true;
  }

  /** A small radiating tuft. Root is dark, the tip is sunlit, and the shader bends the tip. */
  private grassTuft(): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const root = new THREE.Color('#1a3c26');
    const tip = new THREE.Color('#c8ea6e');
    const tint = new THREE.Color();
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + 0.35;
      const s = Math.sin(a);
      const co = Math.cos(a);
      const spread = 0.03;
      const h = 0.2 + (b % 2) * 0.07;
      const lean = 0.05 + (b % 3) * 0.02;
      const hw = 0.032;
      const x0 = co * spread;
      const z0 = s * spread;
      const pts: Array<[number, number, number]> = [
        [x0 - s * hw, 0, z0 + co * hw],
        [x0 + s * hw, 0, z0 - co * hw],
        [x0 + co * lean * 0.45, h * 0.55, z0 + s * lean * 0.45],
        [x0 + co * lean, h, z0 + s * lean],
      ];
      const push = (i: number, u: number, v: number) => {
        positions.push(pts[i][0], pts[i][1], pts[i][2]);
        uvs.push(u, v);
        tint.copy(root).lerp(tip, v);
        colors.push(tint.r, tint.g, tint.b);
      };
      push(0, 0, 0);
      push(1, 1, 0);
      push(2, 0.4, 0.55);
      push(2, 0.4, 0.55);
      push(1, 1, 0);
      push(3, 0.5, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildGrass(): void {
    const spots: Array<[number, number, number, boolean]> = [];
    const scatter = (x0: number, x1: number, z0: number, z1: number, step: number, height: number, forest: boolean) => {
      for (let x = x0; x <= x1; x += step) {
        for (let z = z0; z <= z1; z += step) {
          const jx = x + (this.rng() - 0.5) * step * 0.7;
          const jz = z + (this.rng() - 0.5) * step * 0.7;
          if (forest && Math.hypot(jx - FOREST.x, jz - FOREST.z) > FOREST.r - 6) continue;
          if (!this.grassAllowed(jx, jz)) continue;
          spots.push([jx, jz, height * (0.6 + this.rng() * 0.75), forest]);
        }
      }
    };
    scatter(-36, 36, 43, 102, 0.8, 0.85, false);
    scatter(FOREST.x - FOREST.r, FOREST.x + FOREST.r, FOREST.z - FOREST.r, FOREST.z + FOREST.r, 2.15, 0.5, true);
    scatter(-110, -36, -30, 80, 2.5, 0.7, false);
    scatter(36, 90, -40, 90, 2.5, 0.75, false);
    if (spots.length === 0) return;

    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
#ifdef USE_INSTANCING
          vec3 gWorld = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float gh = uv.y;
          float gust = sin(uTime * 1.45 + gWorld.x * 0.33 + gWorld.z * 0.21);
          transformed.x += gust * gh * gh * 0.28;
          transformed.z += cos(uTime * 1.15 + gWorld.z * 0.29) * gh * gh * 0.15;
#endif`,
        );
    };
    const mesh = new THREE.InstancedMesh(this.grassTuft(), mat, spots.length);
    mesh.name = 'grass';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    const meadow = new THREE.Color('#d2ee86');
    const shade = new THREE.Color('#6a9a48');
    const forestTint = new THREE.Color('#3e6a38');
    const col = new THREE.Color();
    spots.forEach(([x, z, h, forest], i) => {
      q.setFromEuler(new THREE.Euler(0, this.rng() * Math.PI * 2, 0));
      p.set(x, heightAt(x, z), z);
      sc.set(0.85 + this.rng() * 0.5, h, 0.85 + this.rng() * 0.5);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
      col.copy(forest ? forestTint : meadow).lerp(shade, this.rng() * 0.65);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
  }

  private buildGraveyard(): void {
    const g = GRAVEYARD;
    // tombstones
    const stoneGeo = new THREE.BoxGeometry(0.9, 1.3, 0.22);
    const topGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.22, 12, 1, false, 0, Math.PI);
    topGeo.rotateX(Math.PI / 2);
    topGeo.rotateZ(Math.PI / 2);
    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        if (Math.abs(row) <= 1 && Math.abs(col) <= 1) continue; // altar plaza
        if (this.rng() < 0.2) continue;
        const x = g.x + col * 4.2 + (this.rng() - 0.5) * 1.2;
        const z = g.z + row * 5 + (this.rng() - 0.5) * 1.2;
        if (Math.hypot(x - g.x, z - g.z) > g.r - 3) continue;
        const grp = new THREE.Group();
        const s = new THREE.Mesh(stoneGeo, this.mat.grave);
        s.position.y = 0.55;
        const tp = new THREE.Mesh(topGeo, this.mat.grave);
        tp.rotation.y = Math.PI / 2;
        tp.position.y = 1.2;
        grp.add(s, tp);
        grp.position.set(x, heightAt(x, z) - 0.05, z);
        grp.rotation.set((this.rng() - 0.5) * 0.25, Math.PI / 2 + (this.rng() - 0.5) * 0.4, (this.rng() - 0.5) * 0.2);
        grp.traverse((o) => {
          (o as THREE.Mesh).castShadow = true;
        });
        this.group.add(grp);
        this.addCircle({ x, z, r: 0.5, maxY: 1.4 });
      }
    }
    // iron fence ring
    const barGeo = new THREE.CylinderGeometry(0.04, 0.04, 2, 4);
    const count = 160;
    const bars = new THREE.InstancedMesh(barGeo, this.mat.iron, count);
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      if (Math.abs(a - 0) < 0.12 || Math.abs(a - Math.PI * 2) < 0.12) continue; // east gate
      if (Math.abs(a - Math.PI * 1.5) < 0.1) continue; // north gate
      const x = g.x + Math.cos(a) * g.r;
      const z = g.z + Math.sin(a) * g.r;
      m.makeTranslation(x, heightAt(x, z) + 1, z);
      bars.setMatrixAt(n++, m);
    }
    bars.count = n;
    this.group.add(bars);

    // mausoleum
    const mx = g.x - 16;
    const mz = g.z - 6;
    this.stoneBox(mx, g.h, mz, 7, 5, 8);
    const pedi = new THREE.Mesh(new THREE.ConeGeometry(5.5, 2.5, 4), this.mat.darkStone);
    pedi.position.set(mx, g.h + 6.2, mz);
    pedi.rotation.y = Math.PI / 4;
    pedi.scale.set(1, 1, 1.3);
    pedi.castShadow = true;
    this.group.add(pedi);
    for (const dz of [-2.2, 2.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 5, 10), this.mat.stone);
      col.position.set(mx + 4, g.h + 2.5, mz + dz);
      col.castShadow = true;
      this.group.add(col);
    }

    // hooded reaper statue — landmark visible from distance
    const statue = new THREE.Group();
    const robe = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.5, 10), this.mat.darkStone);
    robe.position.y = 2.75 + 1.5;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), this.mat.darkStone);
    hood.position.y = 6.2 + 1.5;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3, 1.5, 3), this.mat.stone);
    plinth.position.y = 0.75;
    const scythe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 7, 6), this.mat.iron);
    scythe.position.set(1.2, 5, 0.3);
    scythe.rotation.z = 0.15;
    const blade = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 4, 12, Math.PI * 0.7), this.mat.iron);
    blade.position.set(1.7, 8.3, 0.3);
    statue.add(robe, hood, plinth, scythe, blade);
    statue.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    statue.position.set(g.x, g.h, g.z - 14);
    this.group.add(statue);
    this.addCircle({ x: g.x, z: g.z - 14, r: 1.8, maxY: 9 });

    // altar + ritual circle
    const altar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 1.8), this.mat.darkStone);
    altar.position.set(g.x, g.h + 0.55, g.z);
    altar.castShadow = true;
    this.group.add(altar);
    this.boxes.push({ minX: g.x - 1.7, maxX: g.x + 1.7, minZ: g.z - 0.9, maxZ: g.z + 0.9, maxY: g.h + 1.1 });
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({
        map: TX.runeTexture(),
        color: new THREE.Color(0.25, 1.3, 0.5),
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(g.x, g.h + 0.06, g.z);
    this.altarRing = ring;
    this.group.add(ring);
    this.altarLight = new THREE.PointLight('#4dff9a', 8, 30, 1.4);
    this.altarLight.position.set(g.x, g.h + 3, g.z);
    this.group.add(this.altarLight);
    for (const [dx, dz] of [
      [-4, -4],
      [4, -4],
      [-4, 4],
      [4, 4],
    ]) {
      this.torch(g.x + dx, g.h + 1.6, g.z + dz, false, '#5dff8a');
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6), this.mat.iron);
      post.position.set(g.x + dx, g.h + 0.7, g.z + dz);
      this.group.add(post);
    }

    // dead twisted trees around graveyard
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const r = g.r + 4 + this.rng() * 6;
      this.deadTree(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r);
    }
  }

  private deadTree(x: number, z: number): void {
    const y = heightAt(x, z);
    const grp = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.45, 5, 6), this.mat.bark);
    trunk.position.y = 2.5;
    grp.add(trunk);
    for (let i = 0; i < 5; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 2.4, 5), this.mat.bark);
      br.position.set(0, 3.4 + i * 0.35, 0);
      br.rotation.set((this.rng() - 0.5) * 1.6, this.rng() * 6, 0.7 + this.rng() * 0.5);
      br.translateY(1.1);
      grp.add(br);
    }
    grp.position.set(x, y, z);
    grp.rotation.z = (this.rng() - 0.5) * 0.2;
    grp.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    this.group.add(grp);
    this.addCircle({ x, z, r: 0.5, maxY: y + 5 });
  }

  /** Iron lantern posts along every road; every third one casts real light. */
  private buildLanterns(): void {
    let n = 0;
    for (const path of PATHS) {
      for (let i = 0; i < path.length - 1; i++) {
        const [ax, az] = path[i];
        const [bx, bz] = path[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / len;
        const nz = (bx - ax) / len;
        for (let t = 6; t < len; t += 16) {
          const side = n % 2 === 0 ? 1 : -1;
          const x = ax + ((bx - ax) * t) / len + nx * 3.2 * side;
          const z = az + ((bz - az) * t) / len + nz * 3.2 * side;
          if (x > CASTLE_RECT.minX - 2 && x < CASTLE_RECT.maxX + 2 && z > CASTLE_RECT.minZ - 2 && z < CASTLE_RECT.maxZ + 2) continue;
          const y = heightAt(x, z);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.6, 6), this.mat.iron);
          post.position.set(x, y + 1.3, z);
          post.castShadow = true;
          this.group.add(post);
          const cage = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), this.mat.iron);
          cage.position.set(x, y + 2.75, z);
          this.group.add(cage);
          this.torch(x, y + 2.95, z, n % 3 === 0, '#ffc070');
          this.addCircle({ x, z, r: 0.2, maxY: y + 3 });
          n++;
        }
      }
    }
  }

  private buildProps(): void {
    this.buildLanterns();
    // boathouse dock on the lake shore
    const dx = LAKE.x - LAKE.r + 4;
    const dz = LAKE.z;
    const dock = new THREE.Mesh(new THREE.BoxGeometry(14, 0.3, 3), this.mat.wood);
    dock.position.set(dx + 4, 0.2, dz);
    dock.receiveShadow = true;
    dock.castShadow = true;
    this.group.add(dock);
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.5, 6), this.mat.wood);
        post.position.set(dx - 2 + i * 3, -0.6, dz + s * 1.4);
        this.group.add(post);
      }
    }
    this.torch(dx + 10.5, 1.6, dz + 1.2, true, '#ffb060');
    for (const o of OBELISK_SITES) {
      for (const s of [-1, 1]) {
        const x = o.x + s * 6;
        const z = o.z + 5;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.2, 0.5, 8), this.mat.iron);
        bowl.position.set(x, heightAt(x, z) + 1.1, z);
        this.group.add(bowl);
        this.torch(x, heightAt(x, z) + 1.6, z, s === 1, '#ff8a3a');
      }
    }
    // standing stones on the hill near the north-west obelisk
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const o = OBELISK_SITES[1];
      const x = o.x + Math.cos(a) * 11;
      const z = o.z + Math.sin(a) * 11;
      this.stoneBox(x, heightAt(x, z) - 0.3, z, 1.2, 3.5 + this.rng() * 1.5, 0.8);
    }
  }
}
