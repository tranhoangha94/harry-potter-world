import * as THREE from 'three';
import { Enemy, type EnemyType } from '../entities/Enemy';
import type { World } from '../world/World';
import { inSchool } from '../world/terrain';
import type { Particles } from './Particles';
import { ENEMY_SPELLS, type ProjectileSystem } from './Spells';

export interface AiContext {
  dt: number;
  time: number;
  playerPos: THREE.Vector3;
  playerVel: THREE.Vector3;
  world: World;
  projectiles: ProjectileSystem;
  particles: Particles;
  rng: () => number;
  onMelee: (e: Enemy, dmg: number) => void;
  onDrain: (e: Enemy, amount: number) => void;
  onCast: (e: Enemy) => void;
  onSummon: (boss: Enemy, phase: number) => void;
  onTeleport: (boss: Enemy) => void;
}

const TMP = new THREE.Vector3();
const DIR = new THREE.Vector3();
const AIM = new THREE.Vector3();
const C_DARK = new THREE.Color(0.25, 1.6, 0.6);
const C_WRAITH = new THREE.Color(0.35, 0.4, 0.55);
const C_BOSS = new THREE.Color(1.6, 0.4, 2.4);
const C_BURN = new THREE.Color(2.6, 0.9, 0.15);
const C_FROST = new THREE.Color(0.7, 1.6, 2.6);

export class EnemyManager {
  readonly list: Enemy[] = [];
  readonly died: Enemy[] = [];
  private readonly handled = new WeakSet<Enemy>();

  constructor(private readonly scene: THREE.Object3D, private readonly world: World, private readonly rng: () => number) {}

  spawn(type: EnemyType, x: number, z: number, tag = '', aggro = false): Enemy {
    const y = this.world.heightAt(x, z);
    const e = new Enemy(type, x, y, z, this.rng);
    e.tag = tag;
    e.aggroed = aggro;
    this.list.push(e);
    this.scene.add(e.group);
    return e;
  }

  count(tag: string): number {
    let n = 0;
    for (const e of this.list) if (e.alive && e.tag === tag) n++;
    return n;
  }

  removeWhere(pred: (e: Enemy) => boolean): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (pred(e)) {
        this.scene.remove(e.group);
        this.list.splice(i, 1);
      }
    }
  }

  clear(): void {
    this.removeWhere(() => true);
  }

  boss(): Enemy | undefined {
    return this.list.find((e) => e.type === 'boss' && e.alive);
  }

  update(ctx: AiContext): void {
    this.died.length = 0;
    const { dt } = ctx;
    for (const e of this.list) {
      if (!e.alive) {
        if (!this.handled.has(e)) {
          this.handled.add(e);
          this.died.push(e);
        }
        e.animate(dt, 0);
        e.applyFlash(dt);
        continue;
      }
      this.think(e, ctx);
    }
    // separation
    for (let i = 0; i < this.list.length; i++) {
      const a = this.list[i];
      if (!a.alive || a.type === 'obelisk') continue;
      for (let j = i + 1; j < this.list.length; j++) {
        const b = this.list[j];
        if (!b.alive || b.type === 'obelisk') continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const rr = a.stats.radius + b.stats.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (rr - d) * 0.5;
          a.pos.x -= (dx / d) * push;
          a.pos.z -= (dz / d) * push;
          b.pos.x += (dx / d) * push;
          b.pos.z += (dz / d) * push;
        }
      }
    }
    // retire corpses
    this.removeWhere((e) => !e.alive && e.deathT > 3.2);
  }

  private face(e: Enemy, tx: number, tz: number, dt: number, rate = 8): void {
    const target = Math.atan2(-(tx - e.pos.x), -(tz - e.pos.z));
    let diff = target - e.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    e.group.rotation.y += diff * Math.min(1, dt * rate);
  }

  private move(e: Enemy, dx: number, dz: number, speed: number, ctx: AiContext): number {
    const len = Math.hypot(dx, dz);
    let vx = 0;
    let vz = 0;
    if (len > 1e-4) {
      vx = (dx / len) * speed;
      vz = (dz / len) * speed;
    }
    const k = 1 - Math.exp(-8 * ctx.dt);
    e.vel.x += (vx - e.vel.x) * k;
    e.vel.z += (vz - e.vel.z) * k;
    const ox = e.pos.x;
    const oz = e.pos.z;
    e.pos.x += (e.vel.x + e.knock.x) * ctx.dt;
    e.pos.z += (e.vel.z + e.knock.z) * ctx.dt;
    e.knock.multiplyScalar(Math.exp(-6 * ctx.dt));
    if (e.type !== 'boss') this.world.resolve(e.pos, e.stats.radius);
    if (!e.stats.flying && !this.world.isWalkable(e.pos.x, e.pos.z)) {
      e.pos.x = ox;
      e.pos.z = oz;
    }
    // The dead cannot cross the school gate until the last chapter opens it.
    if (e.type === 'inferi' && !this.world.schoolOpen && inSchool(e.pos.x, e.pos.z)) {
      e.pos.x = ox;
      e.pos.z = oz;
      e.vel.x = 0;
      e.vel.z = 0;
    }
    const ground = this.world.heightAt(e.pos.x, e.pos.z);
    if (e.stats.flying) {
      e.pos.y += (ground + (e.type === 'boss' ? 0.4 : 0.3) - e.pos.y) * Math.min(1, ctx.dt * 4);
    } else if (e.state !== 'leap') {
      e.pos.y = ground;
    }
    return Math.hypot(e.vel.x, e.vel.z);
  }

  private setState(e: Enemy, s: Enemy['state']): void {
    e.state = s;
    e.stateT = 0;
  }

  private think(e: Enemy, ctx: AiContext): void {
    const { dt, playerPos } = ctx;
    e.stateT += dt;
    e.lastHitT += dt;
    e.attackT -= dt;
    e.slowT = Math.max(0, e.slowT - dt);
    // damage over time
    if (e.burnT > 0) {
      e.burnT -= dt;
      e.takeDamage(e.burnDps * dt, 'fire');
      if (ctx.rng() < dt * 30) {
        ctx.particles.emit(
          e.hitCenter.x + (ctx.rng() - 0.5) * 0.6,
          e.hitCenter.y + (ctx.rng() - 0.5) * 0.8,
          e.hitCenter.z + (ctx.rng() - 0.5) * 0.6,
          0,
          2 + ctx.rng() * 1.5,
          0,
          C_BURN,
          0.28,
          0.5,
          1,
        );
      }
      if (!e.alive) return;
    }
    if (e.slowT > 0 && ctx.rng() < dt * 12) {
      ctx.particles.emit(e.hitCenter.x, e.hitCenter.y, e.hitCenter.z, (ctx.rng() - 0.5), 0.4, (ctx.rng() - 0.5), C_FROST, 0.2, 0.6, 2, -1);
    }

    const dx = playerPos.x - e.pos.x;
    const dz = playerPos.z - e.pos.z;
    const d = Math.hypot(dx, dz);
    if (!e.aggroed && d < e.stats.aggro) e.aggroed = true;
    if (e.aggroed && e.tag === '' && d > e.stats.aggro * 2.6) e.aggroed = false;

    const slow = e.slowT > 0 ? 0.4 : 1;
    let speed = 0;

    if (e.stunT > 0) {
      e.stunT -= dt;
      speed = this.move(e, 0, 0, 0, ctx);
      e.animate(dt, 0);
      e.applyFlash(dt);
      e.updateHitCenter();
      return;
    }

    switch (e.type) {
      case 'inferi':
        speed = this.thinkMelee(e, ctx, dx, dz, d, slow, 0.6);
        break;
      case 'spider':
        speed = this.thinkSpider(e, ctx, dx, dz, d, slow);
        break;
      case 'wizard':
        speed = this.thinkCaster(e, ctx, dx, dz, d, slow);
        break;
      case 'wraith':
        speed = this.thinkWraith(e, ctx, dx, dz, d, slow);
        break;
      case 'boss':
        speed = this.thinkBoss(e, ctx, dx, dz, d, slow);
        break;
      case 'obelisk':
        if (ctx.rng() < dt * 25) {
          const a = ctx.rng() * Math.PI * 2;
          ctx.particles.emit(
            e.pos.x + Math.cos(a) * 1.4,
            e.pos.y + 0.3,
            e.pos.z + Math.sin(a) * 1.4,
            -Math.cos(a) * 0.4,
            2.5 + ctx.rng() * 2,
            -Math.sin(a) * 0.4,
            C_DARK,
            0.35,
            1.4,
            0.5,
          );
        }
        break;
    }
    e.animate(dt, speed);
    e.applyFlash(dt);
    e.updateHitCenter();
  }

  private idleWander(e: Enemy, ctx: AiContext, slow: number): number {
    const hx = e.home.x - e.pos.x;
    const hz = e.home.z - e.pos.z;
    const hd = Math.hypot(hx, hz);
    if (hd > 3) {
      this.face(e, e.home.x, e.home.z, ctx.dt, 3);
      return this.move(e, hx, hz, e.stats.speed * 0.4 * slow, ctx);
    }
    return this.move(e, 0, 0, 0, ctx);
  }

  private thinkMelee(e: Enemy, ctx: AiContext, dx: number, dz: number, d: number, slow: number, windup: number): number {
    if (!e.aggroed) return this.idleWander(e, ctx, slow);
    this.face(e, ctx.playerPos.x, ctx.playerPos.z, ctx.dt);
    if (e.state === 'windup') {
      if (e.stateT >= windup) {
        if (d < e.stats.attackRange + 0.7) ctx.onMelee(e, e.stats.damage);
        this.setState(e, 'recover');
        e.attackT = e.stats.attackCooldown;
      }
      return this.move(e, 0, 0, 0, ctx);
    }
    if (e.state === 'recover') {
      if (e.stateT > 0.5) this.setState(e, 'chase');
      return this.move(e, 0, 0, 0, ctx);
    }
    e.state = 'chase';
    if (d < e.stats.attackRange && e.attackT <= 0) {
      this.setState(e, 'windup');
      return this.move(e, 0, 0, 0, ctx);
    }
    if (d < e.stats.attackRange * 0.8) return this.move(e, 0, 0, 0, ctx);
    return this.move(e, dx, dz, e.stats.speed * slow, ctx);
  }

  private thinkSpider(e: Enemy, ctx: AiContext, dx: number, dz: number, d: number, slow: number): number {
    if (!e.aggroed) return this.idleWander(e, ctx, slow);
    this.face(e, ctx.playerPos.x, ctx.playerPos.z, ctx.dt, 12);
    if (e.state === 'leap') {
      const t = e.stateT / 0.5;
      e.pos.x += e.leapDir.x * 14 * ctx.dt;
      e.pos.z += e.leapDir.z * 14 * ctx.dt;
      this.world.resolve(e.pos, e.stats.radius);
      e.pos.y = this.world.heightAt(e.pos.x, e.pos.z) + Math.sin(Math.min(1, t) * Math.PI) * 1.6;
      if (e.attackT <= 0 && d < 1.9) {
        ctx.onMelee(e, e.stats.damage + 4);
        e.attackT = e.stats.attackCooldown;
      }
      if (t >= 1) {
        e.pos.y = this.world.heightAt(e.pos.x, e.pos.z);
        this.setState(e, 'recover');
      }
      return 14;
    }
    if (e.state === 'recover') {
      // skitter sideways after an attack
      const sx = -dz * e.strafe;
      const sz = dx * e.strafe;
      if (e.stateT > 0.7) {
        this.setState(e, 'chase');
        e.strafe *= -1;
      }
      return this.move(e, sx, sz, e.stats.speed * 0.6 * slow, ctx);
    }
    if (e.state === 'windup') {
      if (e.stateT > 0.3) {
        if (d < e.stats.attackRange + 0.5) ctx.onMelee(e, e.stats.damage);
        e.attackT = e.stats.attackCooldown;
        this.setState(e, 'recover');
      }
      return this.move(e, 0, 0, 0, ctx);
    }
    e.state = 'chase';
    if (d < 7.5 && d > 3.2 && e.attackT <= 0 && slow === 1) {
      e.leapDir.set(dx / d, 0, dz / d);
      this.setState(e, 'leap');
      e.attackT = 0;
      return 0;
    }
    if (d < e.stats.attackRange && e.attackT <= 0) {
      this.setState(e, 'windup');
      return 0;
    }
    // zig-zag approach
    const wig = Math.sin(e.animT * 3 + e.hoverPhase) * 0.6;
    return this.move(e, dx - dz * wig, dz + dx * wig, e.stats.speed * slow, ctx);
  }

  private castAt(e: Enemy, ctx: AiContext, spellKey: 'curse' | 'bossCurse', spread: number, count: number, lead = 0.6): void {
    const tip = TMP;
    if (e.rig.wandTip) e.rig.wandTip.getWorldPosition(tip);
    else tip.copy(e.hitCenter);
    const spell = ENEMY_SPELLS[spellKey];
    AIM.set(ctx.playerPos.x, ctx.playerPos.y + 1.2, ctx.playerPos.z);
    const travel = tip.distanceTo(AIM) / spell.speed;
    AIM.addScaledVector(ctx.playerVel, travel * lead);
    for (let i = 0; i < count; i++) {
      DIR.subVectors(AIM, tip).normalize();
      const off = count === 1 ? (ctx.rng() - 0.5) * spread : (i - (count - 1) / 2) * spread;
      DIR.applyAxisAngle(THREE.Object3D.DEFAULT_UP, off);
      DIR.y += (ctx.rng() - 0.5) * 0.03;
      ctx.projectiles.spawn('enemy', spell, tip, DIR);
    }
    ctx.onCast(e);
  }

  private hasLos(e: Enemy, ctx: AiContext): boolean {
    TMP.set(e.pos.x, e.pos.y + 1.6, e.pos.z);
    AIM.set(ctx.playerPos.x - TMP.x, ctx.playerPos.y + 1.5 - TMP.y, ctx.playerPos.z - TMP.z);
    const dist = AIM.length();
    AIM.normalize();
    return ctx.world.raycast(TMP, AIM, dist) >= dist - 0.6;
  }

  private thinkCaster(e: Enemy, ctx: AiContext, dx: number, dz: number, d: number, slow: number): number {
    if (!e.aggroed) return this.idleWander(e, ctx, slow);
    this.face(e, ctx.playerPos.x, ctx.playerPos.z, ctx.dt, 10);
    if (e.state === 'windup') {
      if (e.stateT >= 0.65) {
        this.castAt(e, ctx, 'curse', 0.05, 1);
        e.attackT = e.stats.attackCooldown * (0.75 + ctx.rng() * 0.6);
        this.setState(e, 'chase');
      }
      return this.move(e, 0, 0, 0, ctx);
    }
    e.strafeT -= ctx.dt;
    if (e.strafeT <= 0) {
      e.strafe *= -1;
      e.strafeT = 1.2 + ctx.rng() * 2;
    }
    const los = d < e.stats.attackRange ? this.hasLos(e, ctx) : false;
    let mx = -dz * e.strafe * 0.8;
    let mz = dx * e.strafe * 0.8;
    if (d > 17 || !los) {
      mx += dx * 1.5;
      mz += dz * 1.5;
    } else if (d < 9) {
      mx -= dx * 1.2;
      mz -= dz * 1.2;
    }
    if (los && e.attackT <= 0) {
      this.setState(e, 'windup');
      return 0;
    }
    return this.move(e, mx, mz, e.stats.speed * slow, ctx);
  }

  private thinkWraith(e: Enemy, ctx: AiContext, dx: number, dz: number, d: number, slow: number): number {
    if (ctx.rng() < ctx.dt * 20) {
      ctx.particles.emit(
        e.pos.x + (ctx.rng() - 0.5),
        e.pos.y + 0.6 + ctx.rng() * 1.5,
        e.pos.z + (ctx.rng() - 0.5),
        0,
        -0.3,
        0,
        C_WRAITH,
        0.7,
        1.2,
        1,
      );
    }
    if (!e.aggroed) return this.idleWander(e, ctx, slow);
    this.face(e, ctx.playerPos.x, ctx.playerPos.z, ctx.dt, 4);
    if (d < e.stats.attackRange) ctx.onDrain(e, e.stats.damage * ctx.dt);
    if (d < 2.2) return this.move(e, 0, 0, 0, ctx);
    return this.move(e, dx, dz, e.stats.speed * slow, ctx);
  }

  private thinkBoss(e: Enemy, ctx: AiContext, dx: number, dz: number, d: number, slow: number): number {
    if (!e.aggroed) return this.move(e, 0, 0, 0, ctx);
    this.face(e, ctx.playerPos.x, ctx.playerPos.z, ctx.dt, 6);
    const frac = e.hp / e.maxHp;
    const wantPhase = frac < 0.34 ? 2 : frac < 0.67 ? 1 : 0;
    if (wantPhase > e.phase) {
      e.phase = wantPhase;
      e.setShield(true);
      ctx.onSummon(e, e.phase);
    }
    if (e.invulnerable && this.count('bossMinion') === 0) e.setShield(false);

    if (ctx.rng() < ctx.dt * 30) {
      ctx.particles.emit(
        e.pos.x + (ctx.rng() - 0.5) * 1.2,
        e.pos.y + ctx.rng() * 2.6,
        e.pos.z + (ctx.rng() - 0.5) * 1.2,
        0,
        0.8,
        0,
        C_BOSS,
        0.4,
        0.9,
        1,
      );
    }

    e.teleportT -= ctx.dt;
    if (e.teleportT <= 0 && e.state !== 'windup') {
      e.teleportT = 9 + ctx.rng() * 5;
      ctx.particles.burst(e.hitCenter, C_BOSS, 60, 9, 0.5, 0.7, ctx.rng);
      const a = ctx.rng() * Math.PI * 2;
      const alt = ctx.world.altarPos;
      e.pos.x = alt.x + Math.cos(a) * (7 + ctx.rng() * 6);
      e.pos.z = alt.z + Math.sin(a) * (7 + ctx.rng() * 6);
      e.pos.y = ctx.world.heightAt(e.pos.x, e.pos.z) + 0.4;
      e.updateHitCenter();
      ctx.particles.burst(e.hitCenter, C_BOSS, 60, 9, 0.5, 0.7, ctx.rng);
      ctx.onTeleport(e);
    }

    e.novaT -= ctx.dt;
    if (e.novaT <= 0 && e.state !== 'windup') {
      e.novaT = e.phase >= 1 ? 7 : 10;
      const n = e.phase >= 2 ? 16 : 12;
      const spell = ENEMY_SPELLS.bossCurse;
      TMP.set(e.pos.x, e.pos.y + 1.6, e.pos.z);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ctx.time;
        DIR.set(Math.cos(a), -0.02, Math.sin(a));
        ctx.projectiles.spawn('enemy', spell, TMP, DIR);
      }
      ctx.particles.ring(TMP, C_BOSS, 48, 10, 0.6, 0.6);
      ctx.onCast(e);
    }

    if (e.state === 'windup') {
      if (e.stateT >= 0.7) {
        this.castAt(e, ctx, 'bossCurse', 0.13, e.phase >= 1 ? 5 : 3, 0.4);
        e.attackT = e.stats.attackCooldown * (e.phase >= 2 ? 0.7 : 1);
        this.setState(e, 'chase');
      }
      return this.move(e, 0, 0, 0, ctx);
    }
    if (e.attackT <= 0 && d < e.stats.attackRange) {
      this.setState(e, 'windup');
      return 0;
    }
    // circle the altar, keep mid range
    const alt = ctx.world.altarPos;
    const ax = e.pos.x - alt.x;
    const az = e.pos.z - alt.z;
    let mx = -az * e.strafe;
    let mz = ax * e.strafe;
    const ar = Math.hypot(ax, az);
    if (ar > 13) {
      mx -= ax;
      mz -= az;
    }
    if (d < 7) {
      mx -= dx;
      mz -= dz;
    }
    return this.move(e, mx, mz, e.stats.speed * slow, ctx);
  }
}
