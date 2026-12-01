import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { World } from '../world/World';

export const EYE_HEIGHT = 1.65;

export class PlayerController {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = Math.PI; // facing north (-Z)
  pitch = 0;
  onGround = true;
  hp = 100;
  maxHp = 100;
  mana = 100;
  maxMana = 100;
  level = 1;
  xp = 0;
  dmgMul = 1;
  sensitivity = 0.0022;
  sprinting = false;
  moving = false;
  bobPhase = 0;
  dashCooldown = 0;
  dashTime = 0;
  invuln = 0;
  slowFactor = 1;
  readonly dashDir = new THREE.Vector3();
  private readonly wish = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  stepEvent = false;
  landEvent = 0;
  dashEvent = false;

  spawn(x: number, z: number, yaw: number, world: World): void {
    this.pos.set(x, world.heightAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.onGround = true;
    this.dashTime = 0;
    this.invuln = Math.max(this.invuln, 1.2);
  }

  xpToNext(): number {
    return Math.round(80 * Math.pow(this.level, 1.35));
  }

  get center(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + 1.1, this.pos.z);
  }

  forward(target: THREE.Vector3): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return target.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  update(dt: number, input: Input, world: World, controllable: boolean): void {
    this.stepEvent = false;
    this.landEvent = 0;
    this.dashEvent = false;
    if (controllable) {
      this.yaw -= input.mouseDX * this.sensitivity;
      this.pitch -= input.mouseDY * this.sensitivity;
      // keyboard look fallback (also used by automated playtests)
      if (input.down('ArrowLeft')) this.yaw += dt * 2.2;
      if (input.down('ArrowRight')) this.yaw -= dt * 2.2;
      if (input.down('ArrowUp')) this.pitch += dt * 1.6;
      if (input.down('ArrowDown')) this.pitch -= dt * 1.6;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
    }

    this.fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(-this.fwd.z, 0, this.fwd.x);
    this.wish.set(0, 0, 0);
    if (controllable) {
      if (input.down('KeyW')) this.wish.add(this.fwd);
      if (input.down('KeyS')) this.wish.sub(this.fwd);
      if (input.down('KeyD')) this.wish.add(this.right);
      if (input.down('KeyA')) this.wish.sub(this.right);
    }
    if (this.wish.lengthSq() > 0) this.wish.normalize();
    this.moving = this.wish.lengthSq() > 0;
    this.sprinting = controllable && this.moving && input.down('ShiftLeft') && input.down('KeyW');

    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (controllable && (input.wasPressed('KeyQ') || input.wasPressed('ControlLeft')) && this.dashCooldown <= 0) {
      this.dashDir.copy(this.moving ? this.wish : this.fwd);
      this.dashTime = 0.2;
      this.dashCooldown = 1.1;
      this.invuln = Math.max(this.invuln, 0.3);
      this.dashEvent = true;
    }

    const speed = (this.sprinting ? 9.2 : 5.8) * this.slowFactor;
    const accel = this.onGround ? 14 : 3.5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (this.wish.x * speed - this.vel.x) * k;
    this.vel.z += (this.wish.z * speed - this.vel.z) * k;
    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.vel.x = this.dashDir.x * 22;
      this.vel.z = this.dashDir.z * 22;
    }

    if (controllable && input.wasPressed('Space') && this.onGround) {
      this.vel.y = 7;
      this.onGround = false;
    }
    this.vel.y -= 22 * dt;

    const oldX = this.pos.x;
    const oldZ = this.pos.z;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    world.resolve(this.pos, 0.45);
    if (!world.isWalkable(this.pos.x, this.pos.z)) {
      this.pos.x = oldX;
      this.pos.z = oldZ;
    }
    const ground = world.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= ground) {
      if (!this.onGround && this.vel.y < -9) this.landEvent = -this.vel.y;
      this.pos.y = ground;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.pos.y > ground + 0.25) {
      this.onGround = false;
    } else if (this.vel.y <= 0) {
      // stick to slopes when walking downhill
      this.pos.y = ground;
      this.onGround = true;
    }

    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hSpeed > 1) {
      const prev = this.bobPhase;
      this.bobPhase += dt * hSpeed * 1.35;
      if (Math.floor(prev / Math.PI) !== Math.floor(this.bobPhase / Math.PI)) this.stepEvent = true;
    }
  }

  regen(dt: number, shielding: boolean): void {
    if (!shielding) this.mana = Math.min(this.maxMana, this.mana + dt * 9);
  }
}
