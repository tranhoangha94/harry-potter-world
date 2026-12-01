import * as THREE from 'three';
import type { World } from '../world/World';
import { glowTexture } from '../world/textures';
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

export class Projectile {
  readonly mesh: THREE.Group;
  readonly pos = new THREE.Vector3();
  readonly prev = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  alive = false;
  life = 0;
  owner: 'player' | 'enemy' = 'player';
  damageMul = 1;
  reflected = false;
  private trailAcc = 0;

  constructor(readonly spell: SpellDef) {
    this.mesh = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(spell.size, 10, 8),
      new THREE.MeshBasicMaterial({ color: spell.color.clone().multiplyScalar(1.4), toneMapped: false }),
    );
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: spell.color,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    halo.scale.setScalar(spell.size * 9);
    this.mesh.add(core, halo);
    this.mesh.visible = false;
  }

  emitTrail(particles: Particles, dt: number, rng: () => number): void {
    this.trailAcc += dt * (this.spell.size > 0.18 ? 140 : 90);
    const n = Math.floor(this.trailAcc);
    this.trailAcc -= n;
    const c = this.spell.color;
    for (let k = 0; k < n; k++) {
      const t = k / Math.max(1, n);
      const x = this.prev.x + (this.pos.x - this.prev.x) * t;
      const y = this.prev.y + (this.pos.y - this.prev.y) * t;
      const z = this.prev.z + (this.pos.z - this.prev.z) * t;
      const j = this.spell.size * 1.2;
      particles.emit(
        x + (rng() - 0.5) * j,
        y + (rng() - 0.5) * j,
        z + (rng() - 0.5) * j,
        (rng() - 0.5) * 0.8,
        (rng() - 0.5) * 0.8 + (this.spell.kind === 'fire' ? 1.2 : 0),
        (rng() - 0.5) * 0.8,
        c,
        this.spell.size * 2.6,
        0.28 + rng() * 0.2,
        3,
      );
    }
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

  constructor(
    private readonly scene: THREE.Object3D,
    private readonly particles: Particles,
    private readonly world: World,
    private readonly rng: () => number,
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
    p.pos.copy(origin);
    p.prev.copy(origin);
    p.vel.copy(dir).normalize().multiplyScalar(spell.speed);
    p.mesh.position.copy(origin);
    p.mesh.visible = true;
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
  ): void {
    for (const p of this.list) {
      if (!p.alive) continue;
      p.life -= dt;
      p.prev.copy(p.pos);
      p.vel.y += p.spell.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.emitTrail(this.particles, dt, this.rng);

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
            onReflect(p);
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
      }
    }
  }
}
