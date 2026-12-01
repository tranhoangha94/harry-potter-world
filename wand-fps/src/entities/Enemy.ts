import * as THREE from 'three';
import { instantiate, type ModelName } from '../assets/Models';
import { glowTexture, runeTexture } from '../world/textures';
import type { DamageKind, Hittable } from '../systems/Spells';

export type EnemyType = 'inferi' | 'spider' | 'wizard' | 'wraith' | 'boss' | 'obelisk';

export interface EnemyStats {
  name: string;
  hp: number;
  speed: number;
  radius: number;
  height: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  aggro: number;
  xp: number;
  ranged: boolean;
  flying: boolean;
  weak: Partial<Record<DamageKind, number>>;
}

export const ENEMY_STATS: Record<EnemyType, EnemyStats> = {
  inferi: {
    name: 'Âm Binh',
    hp: 55,
    speed: 2.9,
    radius: 0.45,
    height: 1.75,
    damage: 12,
    attackRange: 1.7,
    attackCooldown: 1.3,
    aggro: 24,
    xp: 18,
    ranged: false,
    flying: false,
    weak: { fire: 2, light: 1.5 },
  },
  spider: {
    name: 'Nhện Khổng Lồ',
    hp: 42,
    speed: 7.2,
    radius: 0.8,
    height: 1.0,
    damage: 9,
    attackRange: 1.9,
    attackCooldown: 1.0,
    aggro: 28,
    xp: 16,
    ranged: false,
    flying: false,
    weak: { ice: 1.6, fire: 1.3 },
  },
  wizard: {
    name: 'Tín Đồ Hội Tro Tàn',
    hp: 75,
    speed: 4.2,
    radius: 0.45,
    height: 1.85,
    damage: 11,
    attackRange: 26,
    attackCooldown: 2.2,
    aggro: 34,
    xp: 30,
    ranged: true,
    flying: false,
    weak: { blast: 1.3 },
  },
  wraith: {
    name: 'Giám Ngục',
    hp: 95,
    speed: 3.4,
    radius: 0.6,
    height: 2.4,
    damage: 7,
    attackRange: 5,
    attackCooldown: 0.25,
    aggro: 30,
    xp: 40,
    ranged: false,
    flying: true,
    weak: { light: 3, fire: 1.4 },
  },
  boss: {
    name: 'Mordrake — Kẻ Gọi Hồn',
    hp: 1100,
    speed: 4,
    radius: 0.7,
    height: 2.3,
    damage: 15,
    attackRange: 40,
    attackCooldown: 2.0,
    aggro: 60,
    xp: 400,
    ranged: true,
    flying: true,
    weak: {},
  },
  obelisk: {
    name: 'Cột Đá Hắc Ám',
    hp: 240,
    speed: 0,
    radius: 1.3,
    height: 6,
    damage: 0,
    attackRange: 0,
    attackCooldown: 99,
    aggro: 0,
    xp: 60,
    ranged: false,
    flying: false,
    weak: { blast: 1.6 },
  },
};

export type EnemyState = 'idle' | 'chase' | 'windup' | 'recover' | 'leap' | 'dead';

interface Rig {
  body?: THREE.Object3D;
  head?: THREE.Object3D;
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  legs?: THREE.Object3D[];
  wandTip?: THREE.Object3D;
  glow?: THREE.Sprite;
  shards?: THREE.Object3D[];
  shield?: THREE.Mesh;
}

const FROST = new THREE.Color(0.2, 0.5, 0.9);
const BURN = new THREE.Color(0.9, 0.3, 0.05);
const WHITE = new THREE.Color(1, 1, 1);

function std(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts });
}

function glowSprite(color: THREE.Color, scale: number): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  s.scale.setScalar(scale);
  return s;
}

function limb(mat: THREE.Material, len: number, r0: number, r1: number): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 7), mat);
  m.position.y = -len / 2;
  m.castShadow = true;
  g.add(m);
  return g;
}

function buildInferi(mats: THREE.MeshStandardMaterial[]): { group: THREE.Group; rig: Rig } {
  const skin = std('#8c958a', { roughness: 0.9 });
  const rag = std('#2e2620', { roughness: 1 });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3) });
  mats.push(skin, rag);
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.0;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.62, 8), skin);
  torso.position.y = 0.3;
  const ribs = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.2, 0.3, 8, 1, true), rag);
  ribs.position.y = 0.06;
  const loin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.45, 8, 1, true), rag);
  loin.position.y = -0.05;
  const head = new THREE.Group();
  head.position.y = 0.72;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin);
  skull.scale.set(0.9, 1.1, 1);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.12), skin);
  jaw.position.set(0, -0.12, -0.04);
  const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), eye);
  e1.position.set(-0.055, 0.02, -0.13);
  const e2 = e1.clone();
  e2.position.x = 0.055;
  head.add(skull, jaw, e1, e2);
  const armL = limb(skin, 0.7, 0.05, 0.035);
  armL.position.set(-0.27, 0.55, 0);
  const armR = limb(skin, 0.7, 0.05, 0.035);
  armR.position.set(0.27, 0.55, 0);
  body.add(torso, ribs, loin, head, armL, armR);
  body.rotation.x = -0.35;
  const legL = limb(skin, 1.0, 0.07, 0.045);
  legL.position.set(-0.11, 1.0, 0);
  const legR = limb(skin, 1.0, 0.07, 0.045);
  legR.position.set(0.11, 1.0, 0);
  g.add(body, legL, legR);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { group: g, rig: { body, head, armL, armR, legL, legR } };
}

function buildWizard(mats: THREE.MeshStandardMaterial[], boss: boolean): { group: THREE.Group; rig: Rig } {
  const robe = std(boss ? '#2a0c14' : '#111114', { roughness: 0.9 });
  const trim = std(boss ? '#8a6a2a' : '#2b4d2f', { roughness: 0.5, metalness: 0.4 });
  const mask = std('#c9c9cf', { roughness: 0.25, metalness: 0.95 });
  const skin = std('#c7b0a0');
  const wood = std('#2a1a10');
  mats.push(robe, trim, mask, skin);
  const g = new THREE.Group();
  const body = new THREE.Group();
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.25, 12, 1, true), robe);
  skirt.position.y = 0.62;
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.6, 10), robe);
  chest.position.y = 1.3;
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.03, 6, 14), trim);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 1.05;
  const head = new THREE.Group();
  head.position.y = 1.72;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 10, 1, true), robe);
  hood.position.y = 0.08;
  const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), robe);
  hoodBack.position.set(0, -0.02, 0.04);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mask);
  face.rotation.x = -Math.PI / 2;
  face.position.set(0, -0.04, -0.08);
  head.add(hood, hoodBack, face);
  if (boss) {
    for (let i = 0; i < 7; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.32, 5), std('#e8e0cc', { roughness: 0.6 }));
      const a = (i / 7) * Math.PI - Math.PI / 2 + Math.PI / 2;
      spike.position.set(Math.cos(a) * 0.18, 0.3, Math.sin(a) * 0.1 + 0.02);
      spike.rotation.z = (i - 3) * -0.15;
      head.add(spike);
    }
  }
  const armL = limb(robe, 0.65, 0.07, 0.09);
  armL.position.set(-0.3, 1.55, 0);
  const armR = limb(robe, 0.65, 0.07, 0.09);
  armR.position.set(0.3, 1.55, 0);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), skin);
  handR.position.y = -0.68;
  armR.add(handR);
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, boss ? 0.9 : 0.36, 6), boss ? std('#ddd6c4') : wood);
  wand.position.set(0, -0.72, boss ? -0.4 : -0.16);
  wand.rotation.x = Math.PI / 2;
  armR.add(wand);
  const wandTip = new THREE.Object3D();
  wandTip.position.set(0, -0.72, boss ? -0.86 : -0.35);
  armR.add(wandTip);
  const glow = glowSprite(boss ? new THREE.Color(2.4, 0.6, 3.4) : new THREE.Color(0.5, 3, 0.9), 0.0001);
  wandTip.add(glow);
  body.add(skirt, chest, belt, head, armL, armR);
  g.add(body);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  if (boss) g.scale.setScalar(1.25);
  return { group: g, rig: { body, head, armL, armR, wandTip, glow } };
}

function buildSpider(mats: THREE.MeshStandardMaterial[]): { group: THREE.Group; rig: Rig } {
  const chitin = std('#1c1714', { roughness: 0.45, metalness: 0.2 });
  const hair = std('#3a2c22', { roughness: 1 });
  mats.push(chitin, hair);
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.75;
  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), hair);
  abdomen.scale.set(1, 0.8, 1.25);
  abdomen.position.z = 0.75;
  const marking = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), std('#6a1010', { emissive: '#3a0505' }));
  marking.position.set(0, 0.45, 0.8);
  marking.scale.set(1, 0.3, 1.4);
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), chitin);
  thorax.scale.set(1, 0.75, 1.1);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), chitin);
  head.position.z = -0.45;
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.2) });
  for (let i = 0; i < 6; i++) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 4), eyeMat);
    e.position.set((i % 3 - 1) * 0.08, 0.08 + Math.floor(i / 3) * 0.06, -0.62);
    body.add(e);
  }
  for (const s of [-1, 1]) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2, 5), std('#d8d0b8'));
    fang.position.set(s * 0.07, -0.12, -0.6);
    fang.rotation.x = Math.PI;
    body.add(fang);
  }
  body.add(abdomen, marking, thorax, head);
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const k = i % 4;
    const hip = new THREE.Group();
    hip.position.set(side * 0.3, 0, -0.2 + k * 0.16);
    hip.rotation.y = side * (0.3 + (k - 1.5) * 0.45) + (side < 0 ? Math.PI : 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.85, 5), hair);
    upper.rotation.z = -Math.PI / 2 + 0.7;
    upper.position.set(0.32, 0.27, 0);
    const knee = new THREE.Group();
    knee.position.set(0.62, 0.54, 0);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.01, 1.25, 5), chitin);
    lower.rotation.z = 0.5;
    lower.position.set(0.3, -0.55, 0);
    knee.add(lower);
    hip.add(upper, knee);
    body.add(hip);
    legs.push(hip);
  }
  g.add(body);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { group: g, rig: { body, legs } };
}

function buildWraith(mats: THREE.MeshStandardMaterial[]): { group: THREE.Group; rig: Rig } {
  const cloth = std('#0a0a0e', { roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.94 });
  const bone = std('#5b5a56');
  mats.push(cloth, bone);
  const g = new THREE.Group();
  const body = new THREE.Group();
  const cloakGeo = new THREE.ConeGeometry(0.75, 2.4, 14, 6, true);
  const pos = cloakGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < -0.8) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      pos.setY(i, y - Math.abs(Math.sin(a * 5)) * 0.45);
      pos.setX(i, pos.getX(i) * 1.15);
      pos.setZ(i, pos.getZ(i) * 1.15);
    }
  }
  cloakGeo.computeVertexNormals();
  const cloak = new THREE.Mesh(cloakGeo, cloth);
  cloak.position.y = 1.2;
  const head = new THREE.Group();
  head.position.y = 2.25;
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.75), cloth);
  hood.rotation.x = -0.4;
  const voidFace = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), new THREE.MeshBasicMaterial({ color: '#000000' }));
  voidFace.position.set(0, -0.05, -0.24);
  voidFace.rotation.y = Math.PI;
  head.add(hood, voidFace);
  const armL = limb(cloth, 0.9, 0.12, 0.06);
  armL.position.set(-0.35, 1.9, -0.05);
  const armR = limb(cloth, 0.9, 0.12, 0.06);
  armR.position.set(0.35, 1.9, -0.05);
  for (const arm of [armL, armR]) {
    const hand = new THREE.Group();
    hand.position.y = -0.95;
    for (let f = 0; f < 4; f++) {
      const fg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.006, 0.22, 4), bone);
      fg.position.set((f - 1.5) * 0.03, -0.1, 0);
      fg.rotation.x = 0.3;
      hand.add(fg);
    }
    arm.add(hand);
  }
  body.add(cloak, head, armL, armR);
  g.add(body);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { group: g, rig: { body, head, armL, armR } };
}

function buildObelisk(mats: THREE.MeshStandardMaterial[]): { group: THREE.Group; rig: Rig } {
  const rock = std('#121414', { roughness: 0.3, metalness: 0.6, emissive: '#0c5a2a', emissiveIntensity: 0.6, flatShading: true });
  mats.push(rock);
  const g = new THREE.Group();
  const body = new THREE.Group();
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.05, 5.4, 5), rock);
  pillar.position.y = 2.7;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 5), rock);
  cap.position.y = 6;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3.4, 1.2) }));
  core.position.y = 4.4;
  core.position.z = -0.0;
  body.add(pillar, cap, core);
  const shards: THREE.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), rock);
    s.scale.y = 2;
    s.userData.a = (i / 5) * Math.PI * 2;
    body.add(s);
    shards.push(s);
  }
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshBasicMaterial({
      map: runeTexture(),
      color: new THREE.Color(0.3, 2, 0.8),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  g.add(body, ring);
  const glow = glowSprite(new THREE.Color(0.4, 2.6, 1), 4.5);
  glow.position.y = 4.4;
  g.add(glow);
  pillar.castShadow = true;
  cap.castShadow = true;
  return { group: g, rig: { body, shards, glow } };
}

/** Blender GLB version of a character, if that model loaded; otherwise null. */
function buildFromModel(type: EnemyType, mats: THREE.MeshStandardMaterial[]): { group: THREE.Group; rig: Rig } | null {
  if (type === 'obelisk') return null;
  const inst = instantiate(type as ModelName);
  if (!inst) return null;
  const g = new THREE.Group();
  g.add(inst.root);
  mats.push(...inst.mats);
  const p = (n: string) => inst.parts.get(n);
  const rig: Rig = { body: p('body'), head: p('head'), armL: p('armL'), armR: p('armR'), legL: p('legL'), legR: p('legR') };
  if (type === 'spider') {
    rig.legs = [];
    for (let i = 0; i < 8; i++) {
      const l = p(`leg${i}`);
      if (l) rig.legs.push(l);
    }
  }
  if (rig.body) rig.body.userData.baseY = rig.body.position.y;
  if (type === 'inferi' && rig.body) rig.body.rotation.x = -0.35;
  if (type === 'wizard' || type === 'boss') {
    const tipMesh = p('wandTip');
    const wandTip = new THREE.Object3D();
    (tipMesh ?? rig.armR ?? g).add(wandTip);
    const glow = glowSprite(type === 'boss' ? new THREE.Color(2.4, 0.6, 3.4) : new THREE.Color(0.5, 3, 0.9), 0.0001);
    wandTip.add(glow);
    rig.wandTip = wandTip;
    rig.glow = glow;
  }
  return { group: g, rig };
}

export class Enemy implements Hittable {
  readonly group: THREE.Group;
  stats: EnemyStats;
  readonly mats: THREE.MeshStandardMaterial[] = [];
  readonly rig: Rig;
  readonly hitCenter = new THREE.Vector3();
  hitRadius: number;
  alive = true;
  invulnerable = false;
  hp: number;
  maxHp: number;
  state: EnemyState = 'idle';
  stateT = 0;
  attackT = 0;
  stunT = 0;
  slowT = 0;
  burnT = 0;
  burnDps = 0;
  flashT = 0;
  deathT = 0;
  animT = 0;
  aggroed = false;
  strafe = 1;
  strafeT = 0;
  hoverPhase = 0;
  lastHitT = 99;
  readonly vel = new THREE.Vector3();
  readonly knock = new THREE.Vector3();
  readonly home = new THREE.Vector3();
  readonly leapDir = new THREE.Vector3();
  tag = '';
  zone = '';
  /** boss bookkeeping */
  phase = 0;
  novaT = 6;
  teleportT = 12;
  removed = false;
  private readonly baseEmissive: THREE.Color[] = [];

  /** Copy stats so a chapter boss can wear this body without changing every enemy of the type. */
  retitle(name: string, hp: number, xp: number): void {
    this.stats = { ...this.stats, name, hp, xp };
    this.maxHp = hp;
    this.hp = hp;
  }

  constructor(readonly type: EnemyType, x: number, y: number, z: number, rng: () => number) {
    this.stats = { ...ENEMY_STATS[type] };
    this.hp = this.maxHp = this.stats.hp;
    this.hitRadius = type === 'spider' ? 0.75 : type === 'obelisk' ? 1.2 : type === 'boss' ? 0.9 : type === 'wraith' ? 0.7 : 0.5;
    let built: { group: THREE.Group; rig: Rig };
    const fromModel = buildFromModel(type, this.mats);
    if (fromModel) built = fromModel;
    else switch (type) {
      case 'inferi':
        built = buildInferi(this.mats);
        break;
      case 'spider':
        built = buildSpider(this.mats);
        break;
      case 'wraith':
        built = buildWraith(this.mats);
        break;
      case 'obelisk':
        built = buildObelisk(this.mats);
        break;
      case 'boss':
        built = buildWizard(this.mats, true);
        break;
      default:
        built = buildWizard(this.mats, false);
    }
    this.group = built.group;
    this.rig = built.rig;
    for (const m of this.mats) this.baseEmissive.push(m.emissive.clone());
    this.group.position.set(x, y, z);
    this.home.set(x, y, z);
    this.attackT = 1 + rng() * 1.5;
    this.strafe = rng() < 0.5 ? -1 : 1;
    this.hoverPhase = rng() * 10;
    if (type === 'boss') {
      const shield = new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 24, 16),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(1.2, 0.3, 1.8),
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      shield.position.y = 1.4;
      shield.visible = false;
      this.group.add(shield);
      this.rig.shield = shield;
    }
    this.updateHitCenter();
  }

  /** Rest height of the body node: from the GLB when present, else the procedural constant. */
  private baseY(fallback: number): number {
    const b = this.rig.body?.userData.baseY;
    return typeof b === 'number' ? b : fallback;
  }

  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  updateHitCenter(): void {
    const h = this.type === 'obelisk' ? 3 : this.type === 'spider' ? 0.75 : this.stats.height * (this.type === 'boss' ? 0.75 : 0.6);
    this.hitCenter.set(this.pos.x, this.pos.y + h, this.pos.z);
    if (this.type === 'boss') this.hitCenter.y = this.pos.y + 1.9;
  }

  setShield(on: boolean): void {
    this.invulnerable = on;
    if (this.rig.shield) this.rig.shield.visible = on;
  }

  /** Returns actual damage dealt (after weakness). */
  takeDamage(amount: number, kind: DamageKind): number {
    if (!this.alive || this.invulnerable) return 0;
    const mul = this.stats.weak[kind] ?? 1;
    const dealt = amount * mul;
    this.hp -= dealt;
    this.flashT = 0.12;
    this.aggroed = true;
    this.lastHitT = 0;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.state = 'dead';
      this.deathT = 0;
    }
    return dealt;
  }

  applyFlash(dt: number): void {
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT / 0.12;
    const frost = this.slowT > 0 ? 0.35 : 0;
    const burn = this.burnT > 0 ? 0.3 + Math.sin(this.animT * 20) * 0.1 : 0;
    this.mats.forEach((m, i) => {
      m.emissive.copy(this.baseEmissive[i]);
      if (frost) m.emissive.lerp(FROST, frost);
      if (burn) m.emissive.lerp(BURN, burn);
      if (f > 0) m.emissive.lerp(WHITE, f);
    });
  }

  /** Procedural animation: walk cycles, windups, hover, death. */
  animate(dt: number, moveSpeed: number): void {
    this.animT += dt;
    const r = this.rig;
    const t = this.animT;
    if (this.state === 'dead') {
      this.deathT += dt;
      const d = Math.min(1, this.deathT / 0.8);
      if (this.type === 'spider') {
        if (r.body) r.body.rotation.z = d * Math.PI;
        if (r.body) r.body.position.y = this.baseY(0.75) - d * 0.3;
      } else if (this.type === 'obelisk') {
        if (r.body) {
          r.body.scale.y = Math.max(0.02, 1 - d);
          r.body.rotation.y += dt * 6;
        }
        if (r.glow) r.glow.scale.setScalar(4.5 * (1 + d * 2) * (1 - d));
      } else if (this.type === 'wraith') {
        this.group.position.y += dt * 1.5;
        this.group.scale.setScalar(Math.max(0.01, 1 - d));
      } else {
        this.group.rotation.x = -d * Math.PI * 0.48;
      }
      if (this.deathT > 1.6 && this.type !== 'obelisk') {
        this.group.position.y -= dt * 0.8;
      }
      return;
    }
    const gait = Math.min(1, moveSpeed / Math.max(0.1, this.stats.speed));
    if (this.type === 'inferi') {
      const s = Math.sin(t * 6 * (0.5 + gait));
      if (r.legL) r.legL.rotation.x = s * 0.6 * gait;
      if (r.legR) r.legR.rotation.x = -s * 0.6 * gait;
      const reach = this.state === 'windup' ? 2.6 : 1.3;
      if (r.armL) r.armL.rotation.x = reach + Math.sin(t * 3) * 0.15;
      if (r.armR) r.armR.rotation.x = reach + Math.cos(t * 3.2) * 0.15;
      if (r.head) r.head.rotation.z = Math.sin(t * 1.3) * 0.25;
      if (r.body) r.body.rotation.y = s * 0.12;
    } else if (this.type === 'spider') {
      r.legs?.forEach((leg, i) => {
        const ph = i % 2 === 0 ? 0 : Math.PI;
        leg.rotation.x = Math.sin(t * 16 * gait + ph + i) * 0.35 * gait;
        leg.rotation.z = Math.cos(t * 16 * gait + ph) * 0.12 * gait;
      });
      if (r.body) r.body.position.y = this.baseY(0.75) + Math.abs(Math.sin(t * 16)) * 0.04 * gait;
    } else if (this.type === 'wizard' || this.type === 'boss') {
      if (r.armR) r.armR.rotation.x = this.state === 'windup' ? 1.5 : 0.4 + Math.sin(t * 2) * 0.05;
      if (r.armL) r.armL.rotation.x = Math.sin(t * 4 * gait) * 0.3 * gait;
      if (r.body) r.body.position.y = this.baseY(0) + Math.sin(t * 2.2) * 0.03 + (this.type === 'boss' ? 0.6 + Math.sin(t * 1.4) * 0.25 : 0);
      if (r.glow) {
        const charge = this.state === 'windup' ? Math.min(1, this.stateT / 0.6) : 0;
        r.glow.scale.setScalar(0.0001 + charge * (this.type === 'boss' ? 1.6 : 0.9));
      }
    } else if (this.type === 'wraith') {
      if (r.body) {
        r.body.position.y = this.baseY(0) + 0.6 + Math.sin(t * 1.8 + this.hoverPhase) * 0.25;
        r.body.rotation.z = Math.sin(t * 1.2) * 0.06;
      }
      if (r.armL) r.armL.rotation.x = 1.1 + Math.sin(t * 2.4) * 0.3;
      if (r.armR) r.armR.rotation.x = 1.1 + Math.cos(t * 2.1) * 0.3;
    } else if (this.type === 'obelisk') {
      r.shards?.forEach((s, i) => {
        const a = (s.userData.a as number) + t * 0.8;
        s.position.set(Math.cos(a) * 2, 3 + Math.sin(t * 2 + i) * 0.6, Math.sin(a) * 2);
        s.rotation.y = a;
      });
      if (r.glow) r.glow.scale.setScalar(4 + Math.sin(t * 3) * 0.6);
    }
  }
}
