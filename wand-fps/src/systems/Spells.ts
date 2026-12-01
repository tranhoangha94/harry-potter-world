import * as THREE from 'three';
import type { World } from '../world/World';
import type { Particles } from './Particles';

export type SpellId = 'stupefy' | 'incendio' | 'glacius' | 'bombarda' | 'curse' | 'bossCurse' | 'spit';
export type DamageKind = 'arcane' | 'fire' | 'ice' | 'blast' | 'dark' | 'light';

export interface SpellDef {
  id: SpellId;
  name: string;
  hint: string;
  color: THREE.Color;
  damage: number;
  speed: number;
  cooldown: number;
  mana: number;
  aoe: number;
  aoeDamage: number;
  kind: DamageKind;
  size: number;
  stun: number;
  slow: number;
  burn: number;
  knockback: number;
  gravity: number;
}

function def(d: Partial<SpellDef> & Pick<SpellDef, 'id' | 'name' | 'color'>): SpellDef {
  return {
    hint: '',
    damage: 10,
    speed: 40,
    cooldown: 0.5,
    mana: 0,
    aoe: 0,
    aoeDamage: 0,
    kind: 'arcane',
    size: 0.12,
    stun: 0,
    slow: 0,
    burn: 0,
    knockback: 0,
    gravity: 0,
    ...d,
  };
}

export const PLAYER_SPELLS: SpellDef[] = [
  def({
    id: 'stupefy',
    name: 'Stupefy',
    hint: 'Tia choáng — nhanh, không tốn mana',
    color: new THREE.Color(3.2, 0.35, 0.25),
    damage: 20,
    speed: 70,
    cooldown: 0.3,
    stun: 0.25,
    knockback: 2,
  }),
  def({
    id: 'incendio',
    name: 'Incendio',
    hint: 'Cầu lửa nổ lan, gây bỏng — Âm Binh sợ lửa',
    color: new THREE.Color(3.4, 1.4, 0.25),
    damage: 16,
    speed: 42,
    cooldown: 0.9,
    mana: 14,
    aoe: 3.6,
    aoeDamage: 18,
    kind: 'fire',
    size: 0.2,
    burn: 3,
  }),
  def({
    id: 'glacius',
    name: 'Glacius',
    hint: 'Băng giá — làm chậm mạnh, hiệu quả với Nhện',
    color: new THREE.Color(0.6, 2.2, 3.6),
    damage: 14,
    speed: 60,
    cooldown: 0.65,
    mana: 10,
    kind: 'ice',
    slow: 3,
    size: 0.15,
  }),
  def({
    id: 'bombarda',
    name: 'Bombarda',
    hint: 'Vụ nổ lớn hất văng đám đông',
    color: new THREE.Color(2.6, 1.6, 3.6),
    damage: 40,
    speed: 34,
    cooldown: 5,
    mana: 32,
    aoe: 6.5,
    aoeDamage: 60,
    kind: 'blast',
    size: 0.28,
    knockback: 12,
    stun: 0.6,
  }),
];

export const ENEMY_SPELLS: Record<'curse' | 'bossCurse' | 'spit', SpellDef> = {
  curse: def({
    id: 'curse',
    name: 'Lời nguyền',
    color: new THREE.Color(0.5, 3.2, 0.9),
    damage: 11,
    speed: 26,
    kind: 'dark',
    size: 0.2,
  }),
  bossCurse: def({
    id: 'bossCurse',
    name: 'Lời nguyền hắc ám',
    color: new THREE.Color(2.4, 0.5, 3.4),
    damage: 15,
    speed: 30,
    kind: 'dark',
    size: 0.28,
  }),
  spit: def({
    id: 'spit',
    name: 'Nọc độc',
    color: new THREE.Color(1.6, 2.6, 0.4),
    damage: 8,
    speed: 22,
    kind: 'dark',
    size: 0.14,
    gravity: -9,
  }),
};

/** Fixed-size pool of point lights so the shader light count never changes. */
export class LightPool {
  private readonly lights: Array<{ light: THREE.PointLight; life: number; max: number; peak: number }> = [];
  constructor(scene: THREE.Object3D, count = 6) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 14, 1.8);
      light.position.set(0, -100, 0);
      scene.add(light);
      this.lights.push({ light, life: 0, max: 1, peak: 0 });
    }
  }

  flash(pos: THREE.Vector3, color: THREE.Color, intensity: number, duration: number, range = 14): void {
    let best = this.lights[0];
    for (const l of this.lights) {
      if (l.life <= 0) {
        best = l;
        break;
      }
      if (l.life < best.life) best = l;
    }
    best.light.position.copy(pos);
    best.light.color.copy(color).multiplyScalar(1 / Math.max(color.r, color.g, color.b, 1));
    best.light.distance = range;
    best.peak = intensity;
    best.life = duration;
    best.max = duration;
    best.light.intensity = intensity;
  }

  update(dt: number): void {
    for (const l of this.lights) {
      if (l.life <= 0) continue;
      l.life -= dt;
      const t = Math.max(0, l.life / l.max);
      l.light.intensity = l.peak * t * t;
    }
  }
}

export interface Hittable {
  alive: boolean;
  invulnerable: boolean;
  hitCenter: THREE.Vector3;
  hitRadius: number;
}

const BEAM_UP = new THREE.Vector3(0, 1, 0);
const BEAM_RIGHT = new THREE.Vector3(1, 0, 0);

function beamMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: { uColor: { value: color } },
    vertexShader: /* glsl */ `
      attribute float aHot;
      varying vec2 vUv;
      varying float vHot;
      void main() {
        vUv = uv;
        vHot = aHot;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vHot;
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float edge = pow(max(0.0001, 1.0 - across), mix(1.35, 4.0, vHot));
        float tail = smoothstep(0.0, 0.04, vUv.x);
        float body = 0.85 + 0.35 * smoothstep(0.02, 0.7, vUv.x);
        float peak = max(uColor.r, max(uColor.g, uColor.b));
        vec3 hue = uColor / max(peak, 0.0001);
        vec3 col = hue * edge * body * (1.15 + vHot * 0.85);
        col += vec3(0.45) * edge * vHot * body;
        float a = edge * tail * mix(0.5, 1.0, vHot);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }`,
  });
}

export class Projectile {
  readonly mesh: THREE.Mesh;
  readonly pos = new THREE.Vector3();
  readonly prev = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  readonly origin = new THREE.Vector3();
  alive = false;
  life = 0;
  owner: 'player' | 'enemy' = 'player';
  damageMul = 1;
  reflected = false;
  sparkAcc = 0;
  private readonly positions = new Float32Array(8 * 3);
  private readonly posAttr: THREE.BufferAttribute;
  private readonly head = new THREE.Vector3();
  private readonly tail = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly toCam = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();

  constructor(readonly spell: SpellDef) {
    const uvs = new Float32Array(8 * 2);
    const hot = new Float32Array(8);
    const corners = [0, 0, 0, 1, 1, 0, 1, 1];
    for (let layer = 0; layer < 2; layer++) {
      for (let c = 0; c < 4; c++) {
        const i = layer * 4 + c;
        uvs[i * 2] = corners[c * 2];
        uvs[i * 2 + 1] = corners[c * 2 + 1];
        hot[i] = layer;
      }
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aHot', new THREE.BufferAttribute(hot, 1));
    geo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
    this.mesh = new THREE.Mesh(geo, beamMaterial(spell.color));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Camera-facing ray. The tail stays on the cast point until the bolt has left the wand. */
  layout(camera: THREE.Camera): void {
    const speed = this.vel.length();
    if (speed < 1e-4) {
      this.mesh.visible = false;
      return;
    }
    this.head.copy(this.pos);
    this.tangent.copy(this.vel).multiplyScalar(1 / speed);
    const length = Math.min(11, Math.max(5.5, this.spell.speed * 0.14));
    if (this.head.distanceTo(this.origin) <= length) this.tail.copy(this.origin);
    else this.tail.copy(this.head).addScaledVector(this.tangent, -length);

    this.tangent.subVectors(this.head, this.tail);
    const span = this.tangent.length();
    if (span < 0.04) {
      this.mesh.visible = false;
      return;
    }
    this.tangent.multiplyScalar(1 / span);
    this.mid.copy(this.head).add(this.tail).multiplyScalar(0.5);
    this.toCam.subVectors(camera.position, this.mid);
    this.side.crossVectors(this.tangent, this.toCam);
    if (this.side.lengthSq() < 1e-8) this.side.crossVectors(this.tangent, BEAM_UP);
    if (this.side.lengthSq() < 1e-8) this.side.crossVectors(this.tangent, BEAM_RIGHT);
    this.side.normalize();

    // Width grows with distance so the ray stays a thin streak on screen.
    // A fixed world width balloons into a fireball where it leaves the wand.
    const distTail = Math.max(0.35, camera.position.distanceTo(this.tail));
    const distHead = Math.max(0.35, camera.position.distanceTo(this.head));
    const bulk = Math.max(1, this.spell.size / 0.12);
    const wTail = distTail * 0.03 * bulk;
    const wHead = distHead * 0.036 * bulk;
    this.ribbon(0, wTail * 1.65, wHead * 1.65);
    this.ribbon(4, wTail * 0.7, wHead * 0.7);
    this.posAttr.needsUpdate = true;
    this.mesh.visible = true;
    this.mesh.updateMatrix();
  }

  private ribbon(offset: number, wTail: number, wHead: number): void {
    this.vert(offset, this.tail, -wTail);
    this.vert(offset + 1, this.tail, wTail);
    this.vert(offset + 2, this.head, -wHead);
    this.vert(offset + 3, this.head, wHead);
  }

  private vert(i: number, base: THREE.Vector3, w: number): void {
    const o = i * 3;
    this.positions[o] = base.x + this.side.x * w;
    this.positions[o + 1] = base.y + this.side.y * w;
    this.positions[o + 2] = base.z + this.side.z * w;
  }

  /** A point on the streak. `along` is 0 at the tail and 1 at the head. */
  wakePoint(along: number, across: number, lift: number, out: THREE.Vector3): void {
    out.lerpVectors(this.tail, this.head, along);
    this.side.crossVectors(this.tangent, BEAM_UP);
    if (this.side.lengthSq() < 1e-6) this.side.crossVectors(this.tangent, BEAM_RIGHT);
    this.side.normalize();
    this.toCam.crossVectors(this.side, this.tangent);
    out.addScaledVector(this.side, across);
    out.addScaledVector(this.toCam, lift);
  }
}

export interface ImpactInfo {
  spell: SpellDef;
  point: THREE.Vector3;
  owner: 'player' | 'enemy';
  damageMul: number;
  target: Hittable | null;
  dir: THREE.Vector3;
  hitPlayer: boolean;
  blocked: boolean;
}

export class ProjectileSystem {
  readonly list: Projectile[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly seg = new THREE.Vector3();
  private readonly sparkPos = new THREE.Vector3();
  private readonly sparkColor = new THREE.Color();
  private sparkState = 1;

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly world: World,
    private readonly particles: Particles,
  ) {}

  spawn(owner: 'player' | 'enemy', spell: SpellDef, origin: THREE.Vector3, dir: THREE.Vector3, damageMul = 1): Projectile {
    let p = this.list.find((q) => !q.alive && q.spell.id === spell.id);
    if (!p) {
      p = new Projectile(spell);
      this.list.push(p);
      this.scene.add(p.mesh);
    }
    p.alive = true;
    p.owner = owner;
    p.reflected = false;
    p.damageMul = damageMul;
    p.life = 3.5;
    p.sparkAcc = 0;
    p.pos.copy(origin);
    p.prev.copy(origin);
    p.origin.copy(origin);
    p.vel.copy(dir).normalize().multiplyScalar(spell.speed);
    p.mesh.visible = false;
    return p;
  }

  clear(): void {
    for (const p of this.list) {
      p.alive = false;
      p.mesh.visible = false;
    }
  }

  private segmentHitsSphere(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, r: number): boolean {
    this.seg.subVectors(b, a);
    const len2 = this.seg.lengthSq();
    let t = len2 > 0 ? this.tmp.subVectors(c, a).dot(this.seg) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    this.tmp.copy(a).addScaledVector(this.seg, t);
    return this.tmp.distanceToSquared(c) < r * r;
  }

  /**
   * Advance projectiles. Player shots test `enemies`; enemy shots test the
   * player sphere and shield. Returns impacts for the game to resolve.
   */
  update(
    dt: number,
    enemies: readonly Hittable[],
    player: { center: THREE.Vector3; radius: number; shield: { active: boolean; center: THREE.Vector3; radius: number; parry: boolean } },
    out: ImpactInfo[],
    onReflect: (p: Projectile) => void,
    camera: THREE.Camera,
    sparkle = true,
  ): void {
    for (const p of this.list) {
      if (!p.alive) continue;
      p.life -= dt;
      p.prev.copy(p.pos);
      p.vel.y += p.spell.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      let hit: Hittable | null = null;
      let done = false;
      if (p.owner === 'player') {
        for (const e of enemies) {
          if (!e.alive) continue;
          if (this.segmentHitsSphere(p.prev, p.pos, e.hitCenter, e.hitRadius + p.spell.size)) {
            hit = e;
            done = true;
            break;
          }
        }
      } else {
        const sh = player.shield;
        if (sh.active && this.segmentHitsSphere(p.prev, p.pos, sh.center, sh.radius)) {
          if (sh.parry) {
            // reflect straight back along the incoming path, now owned by the player
            p.owner = 'player';
            p.reflected = true;
            p.damageMul = 2.2;
            p.vel.multiplyScalar(-1.5);
            p.life = 2.5;
            p.pos.copy(p.prev);
            p.origin.copy(p.pos);
            onReflect(p);
            p.layout(camera);
            if (sparkle) this.sprinkle(p, dt, camera);
            continue;
          }
          out.push({ spell: p.spell, point: p.pos.clone(), owner: p.owner, damageMul: 0, target: null, dir: p.vel.clone().normalize(), hitPlayer: false, blocked: true });
          p.alive = false;
          p.mesh.visible = false;
          continue;
        }
        if (this.segmentHitsSphere(p.prev, p.pos, player.center, player.radius)) {
          out.push({
            spell: p.spell,
            point: p.pos.clone(),
            owner: 'enemy',
            damageMul: p.damageMul,
            target: null,
            dir: p.vel.clone().normalize(),
            hitPlayer: true,
            blocked: false,
          });
          p.alive = false;
          p.mesh.visible = false;
          continue;
        }
      }
      if (!done && (this.world.pointSolid(p.pos) || p.life <= 0)) done = true;
      if (done) {
        out.push({
          spell: p.spell,
          point: p.pos.clone(),
          owner: p.owner,
          damageMul: p.damageMul,
          target: hit,
          dir: p.vel.clone().normalize(),
          hitPlayer: false,
          blocked: false,
        });
        p.alive = false;
        p.mesh.visible = false;
      } else {
        p.layout(camera);
        if (sparkle && p.mesh.visible) this.sprinkle(p, dt, camera);
      }
    }
  }

  /** Star glints along the rear of the beam. They drift almost in place, then wink out. */
  private sprinkle(p: Projectile, dt: number, camera: THREE.Camera): void {
    p.sparkAcc += dt;
    if (p.sparkAcc < 0.014) return;
    const steps = Math.min(3, Math.floor(p.sparkAcc / 0.014));
    p.sparkAcc -= steps * 0.014;
    for (let s = 0; s < steps; s++) {
      const along = this.rand() * this.rand() * 0.78;
      p.wakePoint(along, (this.rand() - 0.5) * 0.28, (this.rand() - 0.5) * 0.28, this.sparkPos);
      if (camera.position.distanceToSquared(this.sparkPos) < 1.96) continue;
      const hot = this.rand() > 0.42;
      if (hot) this.sparkColor.set(2.6, 2.5, 2.35);
      else this.sparkColor.copy(p.spell.color);
      this.particles.emit(
        this.sparkPos.x,
        this.sparkPos.y,
        this.sparkPos.z,
        (this.rand() - 0.5) * 0.4,
        (this.rand() - 0.5) * 0.3,
        (this.rand() - 0.5) * 0.4,
        this.sparkColor,
        hot ? 0.11 : 0.16,
        0.28 + this.rand() * 0.28,
        0.5,
        0,
        -0.65,
        1,
        14 + this.rand() * 20,
        this.rand() * Math.PI * 2,
      );
    }
  }

  private rand(): number {
    this.sparkState = (Math.imul(this.sparkState, 1664525) + 1013904223) >>> 0;
    return this.sparkState / 4294967296;
  }
}
