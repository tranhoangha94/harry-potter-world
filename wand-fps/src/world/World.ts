import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';
import {
  CASTLE_RECT,
  CLEARING,
  FOREST,
  GRAVEYARD,
  LAKE,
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

  private readonly mat = {
    stone: new THREE.MeshStandardMaterial({ map: TX.stoneTexture(), color: '#b9b3a8', roughness: 0.92 }),
    darkStone: new THREE.MeshStandardMaterial({ map: TX.stoneTexture(), color: '#77736d', roughness: 0.95 }),
    roof: new THREE.MeshStandardMaterial({ map: TX.roofTexture(), color: '#9aa6c2', roughness: 0.7, metalness: 0.15 }),
    window: new THREE.MeshStandardMaterial({ color: '#2a1a08', emissive: '#ffb45a', emissiveIntensity: 1.05 }),
    wood: new THREE.MeshStandardMaterial({ map: TX.woodTexture(), roughness: 0.8 }),
    iron: new THREE.MeshStandardMaterial({ color: '#25262a', roughness: 0.45, metalness: 0.85 }),
    bark: new THREE.MeshStandardMaterial({ map: TX.barkTexture(), roughness: 1 }),
    pine: new THREE.MeshStandardMaterial({ color: '#1f3a2c', roughness: 0.9, flatShading: true }),
    pine2: new THREE.MeshStandardMaterial({ color: '#2a4a36', roughness: 0.9, flatShading: true }),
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
    const grass = new THREE.Color('#6f7f55');
    const grassDark = new THREE.Color('#4e5c3c');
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
    const roof = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.25, roofH, 20, 1), this.mat.roof);
    roof.position.set(x, height + 0.9 + roofH / 2, z);
    roof.castShadow = true;
    this.group.add(roof);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 6), this.mat.gold);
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

    // Great Hall
    const hallW = 36;
    const hallD = 22;
    const hallH = 14;
    const hallZ = -15;
    this.stoneBox(0, 0, hallZ, hallW, hallH, hallD);
    // pitched roof (triangular prism)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-hallW / 2 - 0.8, 0);
    roofShape.lineTo(hallW / 2 + 0.8, 0);
    roofShape.lineTo(0, 9);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: hallD + 1.6, bevelEnabled: false });
    roofGeo.translate(0, 0, -(hallD + 1.6) / 2);
    const roofTex = TX.roofTexture().clone();
    roofTex.needsUpdate = true;
    roofTex.repeat.set(0.15, 0.15);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ map: roofTex, color: '#9aa6c2', roughness: 0.7, metalness: 0.15 }));
    // Shape spans X, extruded along Z → ridge runs north-south over the hall.
    roof.position.set(0, hallH, hallZ);
    roof.castShadow = true;
    this.group.add(roof);
    // tall lancet windows on the hall facade (south face z = -4) and sides
    const lancet = new THREE.PlaneGeometry(1.6, 6);
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const w = new THREE.Mesh(lancet, this.mat.window);
      w.position.set(i * 4.6, 7.5, hallZ + hallD / 2 + 0.03);
      this.group.add(w);
    }
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const w = new THREE.Mesh(lancet, this.mat.window);
        w.position.set(side * (hallW / 2 + 0.03), 7.5, hallZ + i * 4);
        w.rotation.y = side * Math.PI / 2;
        this.group.add(w);
      }
    }
    // rose window
    const rose = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), this.mat.window);
    rose.position.set(0, 11.2, hallZ + hallD / 2 + 0.04);
    this.group.add(rose);
    // great door
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4, 6.5), new THREE.MeshStandardMaterial({ map: TX.woodTexture(), roughness: 0.8 }));
    door.position.set(0, 3.25, hallZ + hallD / 2 + 0.04);
    this.group.add(door);
    const doorArch = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.35, 8, 20, Math.PI), this.mat.darkStone);
    doorArch.position.set(0, 6.5, hallZ + hallD / 2 + 0.1);
    this.group.add(doorArch);
    // steps
    for (let s = 0; s < 3; s++) {
      this.stoneBox(0, 0, hallZ + hallD / 2 + 0.8 + s * 0.6, 9 - s * 1.2, 0.5 - s * 0.15, 1.2, false);
    }

    // buttresses
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        this.stoneBox(side * (hallW / 2 + 0.6), 0, hallZ + i * 4 + 2, 1.2, 10, 1.2);
      }
    }

    // towers
    this.tower(-28, -26, 4.6, 20, 11, 3);
    this.tower(28, -26, 4.6, 20, 11, 3);
    this.tower(-28, 40, 4.6, 18, 10, 3);
    this.tower(28, 40, 4.6, 18, 10, 3);
    this.tower(-6.8, 40, 2.9, 13, 6, 2);
    this.tower(6.8, 40, 2.9, 13, 6, 2);
    this.tower(-16.5, -4, 2.4, 24, 9, 4);
    this.tower(16.5, -4, 2.4, 24, 9, 4);
    this.tower(0, -31, 6.2, 38, 16, 6); // the great keep
    this.tower(-12, -30, 3.2, 28, 10, 4);
    this.tower(12, -30, 3.2, 28, 10, 4);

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
  }

  private oakTree(x: number, z: number, s: number): void {
    const y = heightAt(x, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * s, 0.4 * s, 4 * s, 8), this.mat.bark);
    trunk.position.set(x, y + 2 * s, z);
    trunk.castShadow = true;
    this.group.add(trunk);
    const leaf = new THREE.MeshStandardMaterial({ color: '#2f4a2a', roughness: 0.9, flatShading: true });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry((1.5 + this.rng()) * s, 0), leaf);
      b.position.set(x + (this.rng() - 0.5) * 2 * s, y + (4.2 + this.rng() * 1.4) * s, z + (this.rng() - 0.5) * 2 * s);
      b.castShadow = true;
      this.group.add(b);
    }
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
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 1, 6);
    trunkGeo.translate(0, 0.5, 0);
    const cone1 = new THREE.ConeGeometry(1, 1, 7);
    cone1.translate(0, 0.5, 0);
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
    // ring of mountain-side pines
    for (let i = 0; i < 140; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = WORLD_RADIUS - 2 + this.rng() * 30;
      spots.push([Math.cos(a) * r, Math.sin(a) * r, 1 + this.rng() * 0.8]);
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, this.mat.bark, spots.length);
    const layers = [
      new THREE.InstancedMesh(cone1, this.mat.pine, spots.length),
      new THREE.InstancedMesh(cone1, this.mat.pine2, spots.length),
      new THREE.InstancedMesh(cone1, this.mat.pine, spots.length),
    ];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    spots.forEach(([x, z, s], i) => {
      const y = heightAt(x, z) - 0.2;
      const h = 9 * s;
      q.setFromEuler(new THREE.Euler(0, this.rng() * 6.28, 0));
      p.set(x, y, z);
      sc.set(s * 1.2, h * 0.4, s * 1.2);
      m.compose(p, q, sc);
      trunks.setMatrixAt(i, m);
      for (let L = 0; L < 3; L++) {
        const w = (3.2 - L * 0.85) * s;
        p.set(x, y + h * (0.22 + L * 0.22), z);
        sc.set(w, h * (0.42 - L * 0.05), w);
        m.compose(p, q, sc);
        layers[L].setMatrixAt(i, m);
      }
      if (Math.hypot(x, z) < WORLD_RADIUS) this.addCircle({ x, z, r: 0.45 * s + 0.15, maxY: y + h });
    });
    for (const inst of [trunks, ...layers]) {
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
