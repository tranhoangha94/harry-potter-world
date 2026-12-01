import * as THREE from 'three';
import { instantiate } from '../assets/Models';
import type { PlayerController } from './PlayerController';

/**
 * The player, seen in third person and on the title screen.
 * Public school-wizard silhouette only: thin build, jet-black hair that sticks up,
 * round wire glasses, green eyes, dark robe. The face is original. There is no
 * lightning scar — the forehead is bare skin.
 * The mesh faces local −Z, which is the game's forward when rotation.y is the player yaw.
 */
export class PlayerAvatar {
  readonly group = new THREE.Group();
  readonly tip = new THREE.Object3D();
  private figure: THREE.Object3D | null = null;
  private readonly limbBinds: LimbBind[] = [];
  private idleT = 0;
  private landT = 0;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly shield: THREE.Mesh;

  constructor() {
    const robe = new THREE.MeshStandardMaterial({ color: '#1a1822', roughness: 0.86 });
    const lining = new THREE.MeshStandardMaterial({ color: '#6e2430', roughness: 0.8 });
    const shirt = new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: '#e7c3a4', roughness: 0.58 });
    const hair = new THREE.MeshStandardMaterial({ color: '#0b0b10', roughness: 0.72 });
    const eye = new THREE.MeshStandardMaterial({ color: '#1f6b3a', emissive: '#143d22', emissiveIntensity: 0.4, roughness: 0.3 });
    const wire = new THREE.MeshStandardMaterial({ color: '#d5d8e0', roughness: 0.25, metalness: 0.85 });
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4228', roughness: 0.55 });
    const shoe = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.7 });

    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.92, 12, 1, true), robe);
    skirt.position.y = 0.46;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.42, 10), robe);
    chest.position.y = 1.05;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 6, 14), lining);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.26;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.02), lining);
    tie.position.set(0, 1.16, -0.12);
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.02), shirt);
    shirtFront.position.set(0, 1.22, -0.13);
    this.body.add(skirt, chest, collar, tie, shirtFront);

    this.legL.position.set(-0.09, 0.84, 0);
    this.legR.position.set(0.09, 0.84, 0);
    for (const leg of [this.legL, this.legR]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.42, 7), robe);
      thigh.position.y = -0.21;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.4, 7), new THREE.MeshStandardMaterial({ color: '#2a2a32', roughness: 0.8 }));
      shin.position.y = -0.58;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.16), shoe);
      foot.position.set(0, -0.8, -0.03);
      leg.add(thigh, shin, foot);
    }

    const sleeve = () => {
      const g = new THREE.Group();
      const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.48, 7), robe);
      cloth.position.y = -0.24;
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 7), shirt);
      cuff.position.y = -0.46;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
      hand.position.y = -0.52;
      g.add(cloth, cuff, hand);
      return g;
    };
    this.armL.add(sleeve());
    this.armR.add(sleeve());
    this.armL.position.set(-0.2, 1.22, 0);
    this.armR.position.set(0.2, 1.22, 0);
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.32, 6), wood);
    wand.rotation.x = Math.PI / 2;
    wand.position.set(0, -0.52, -0.16);
    this.tip.position.set(0, -0.52, -0.34);
    this.armR.add(wand, this.tip);
    this.body.add(this.armL, this.armR);

    this.head.position.y = 1.46;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin);
    skull.scale.set(0.92, 1.08, 0.9);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 6), skin);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, -0.01, -0.12);
    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.012), hair);
    const browR = browL.clone();
    browL.position.set(-0.04, 0.035, -0.115);
    browR.position.set(0.04, 0.035, -0.115);
    browL.rotation.z = 0.15;
    browR.rotation.z = -0.15;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), eye);
    const eyeR = eyeL.clone();
    eyeL.position.set(-0.042, 0.012, -0.112);
    eyeR.position.set(0.042, 0.012, -0.112);
    const lensGeo = new THREE.TorusGeometry(0.032, 0.0035, 6, 16);
    const lensL = new THREE.Mesh(lensGeo, wire);
    const lensR = new THREE.Mesh(lensGeo, wire);
    lensL.position.set(-0.042, 0.01, -0.125);
    lensR.position.set(0.042, 0.01, -0.125);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.006, 0.006), wire);
    bridge.position.set(0, 0.012, -0.124);
    const templeL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.09), wire);
    const templeR = templeL.clone();
    templeL.position.set(-0.072, 0.012, -0.07);
    templeR.position.set(0.072, 0.012, -0.07);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.008), new THREE.MeshStandardMaterial({ color: '#a86b62', roughness: 0.6 }));
    mouth.position.set(0, -0.055, -0.112);
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), skin);
    const earR = earL.clone();
    earL.position.set(-0.12, -0.01, 0);
    earR.position.set(0.12, -0.01, 0);
    earL.scale.x = 0.5;
    earR.scale.x = 0.5;

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    cap.position.y = 0.04;
    this.head.add(skull, nose, browL, browR, eyeL, eyeR, lensL, lensR, bridge, templeL, templeR, mouth, earL, earR, cap);
    // Untidy black hair: tufts up and over the brow. The skin under them stays unmarked.
    const tufts: Array<[number, number, number, number, number]> = [
      [0, 0.16, -0.02, -0.4, 0],
      [-0.06, 0.15, 0.02, -0.2, 0.4],
      [0.07, 0.15, 0.01, -0.25, -0.5],
      [0.02, 0.17, 0.06, 0.2, 0.2],
      [-0.04, 0.12, -0.08, -0.9, 0.1],
      [0.05, 0.11, -0.09, -0.85, -0.2],
      [0, 0.1, -0.1, -1.05, 0],
    ];
    for (const [x, y, z, rx, rz] of tufts) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 5), hair);
      tuft.position.set(x, y, z);
      tuft.rotation.set(rx, 0, rz);
      this.head.add(tuft);
    }
    this.body.add(this.head);

    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 18, 12),
      new THREE.MeshBasicMaterial({ color: '#9cc8ff', transparent: true, opacity: 0.18, depthWrite: false }),
    );
    this.shield.position.y = 0.9;
    this.shield.visible = false;

    const model = instantiate('player');
    if (model) {
      this.figure = model.root;
      this.group.add(model.root);
      this.bindLimbs(model.root);
      model.root.add(this.tip);
    } else this.group.add(this.body, this.legL, this.legR);
    this.group.add(this.shield);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    this.shield.castShadow = false;
    this.group.visible = false;
  }

  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.tip.getWorldPosition(out);
  }

  /** Title-screen idle. A slow breath only — the idle stays quiet. */
  pose(time: number): void {
    this.head.rotation.y = Math.sin(time * 0.4) * 0.08;
    this.head.rotation.x = 0;
    this.shield.visible = false;
    this.applyLocomotion(0, 0, 0, 0, false, false, 0, time);
  }

  update(player: PlayerController, dt: number, speed: number, shielding: boolean, cast: number): void {
    this.group.position.copy(player.pos);
    this.group.rotation.y = player.yaw;
    this.shield.visible = shielding;
    this.head.rotation.y = Math.sin(player.bobPhase) * 0.04 * Math.min(1, speed / 4);
    this.head.rotation.x = -player.pitch * 0.25;
    this.idleT += dt;
    if (player.landEvent > 8) this.landT = 0.42;
    else if (player.landEvent > 0) this.landT = Math.max(this.landT, 0.24);
    this.landT = Math.max(0, this.landT - dt);
    const moving = player.onGround ? Math.min(1, speed / 4.2) : 0;
    const run = player.onGround ? Math.min(1, Math.max(0, (speed - 6.2) / 3)) : 0;
    this.applyLocomotion(player.bobPhase, moving, run, cast, shielding, !player.onGround, player.vel.y, this.idleT);
  }

  /**
   * In-place cycle. The player controller is the root motion.
   * The figure has no bones, so sleeves and trouser legs are bent around the joints.
   * Walk (24 frames at 30fps): contact, down, passing, up, then the other foot.
   * One full bobPhase turn is those two steps. Arms lag the legs by a couple of frames.
   */
  private bindLimbs(root: THREE.Object3D): void {
    const box = new THREE.Box3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone();
      const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      box.setFromBufferAttribute(attr);
      const reach = Math.max(Math.abs(box.min.x), box.max.x);
      const armMesh = reach > 0.45 && box.max.y > 1 && box.min.y > 0.7;
      if (!armMesh && box.min.y > 0.95) return;
      const base = new Float32Array(attr.array);
      const side = new Uint8Array(attr.count);
      const weight = new Float32Array(attr.count);
      let used = false;
      for (let i = 0; i < attr.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        if (armMesh) {
          const ax = Math.abs(x);
          if (y < 0.82 || ax < 0.16) continue;
          const t = Math.min(1, (ax - 0.16) / 0.2);
          weight[i] = t * t * (3 - 2 * t);
          side[i] = x < 0 ? 1 : 2;
          used = true;
        } else if (y < 0.94 && Math.abs(x) > 0.03) {
          const down = Math.min(1, (0.94 - y) / 0.32);
          const s = down * down * (3 - 2 * down);
          weight[i] = s * Math.min(1, Math.abs(x) / 0.08);
          side[i] = x < 0 ? 1 : 2;
          if (weight[i] > 0) used = true;
        }
      }
      if (used) this.limbBinds.push({ attr, base, side, weight, kind: armMesh ? 'arm' : 'leg' });
    });
  }

  private applyLocomotion(
    phase: number,
    moving: number,
    run: number,
    cast: number,
    shielding: boolean,
    airborne: boolean,
    vy: number,
    time: number,
  ): void {
    const stride = Math.cos(phase);
    const lagged = Math.cos(phase - 0.55);
    const legAmp = (0.7 + run * 0.4) * moving;
    const armAmp = (0.55 + run * 0.45) * moving;
    let rightLeg = stride * legAmp;
    let leftLeg = -stride * legAmp;
    let rightArm = -lagged * armAmp;
    let leftArm = lagged * armAmp;
    let raiseL = 0;
    let raiseR = 0;
    let pitch = airborne ? 0 : -0.08 * moving - 0.2 * run;
    let roll = airborne || moving < 0.08 ? Math.sin(time * 0.7) * 0.012 : Math.sin(phase) * 0.05 * moving;
    let hip = airborne ? 0 : moving < 0.08 ? Math.sin(time * 1.5) * 0.012 : -Math.sin(phase * 2) * 0.07 * (1 - run * 0.7) * moving + run * 0.03;

    if (airborne && vy < -2) {
      rightLeg = leftLeg = -0.5;
      rightArm = leftArm = -0.2;
      raiseL = raiseR = 0.55;
      pitch = 0.48;
      roll = Math.sin(time * 11) * 0.12;
      hip = 0;
    } else if (airborne) {
      rightLeg = leftLeg = 0.65;
      rightArm = leftArm = -0.6;
      raiseL = raiseR = 0.35;
      pitch = -0.22;
      hip = 0.02;
    } else if (moving < 0.08) {
      const breathe = Math.sin(time * 1.5);
      rightArm = 0.05 * breathe;
      leftArm = -0.04 * breathe;
      rightLeg = leftLeg = 0;
    }

    if (!airborne && this.landT > 0) {
      const k = this.landT / 0.42;
      hip -= 0.18 * k;
      pitch = 0.5 * k;
      rightArm = 0.6 * k;
      leftArm = 0.45 * k;
      rightLeg = leftLeg = 0.3 * k;
      raiseL = raiseR = 0.25 * k;
      roll = 0;
    }

    const flick = wandFlourish(cast);
    rightArm += flick.swing + (cast < 0.05 && !airborne ? Math.sin(time * 2.4) * 0.12 : 0);
    raiseR = Math.max(raiseR, flick.raise);
    if (shielding) {
      leftArm = 0.7;
      raiseL = Math.max(raiseL, 0.6);
      pitch = Math.min(pitch, -0.05);
    }

    this.legL.rotation.x = leftLeg;
    this.legR.rotation.x = rightLeg;
    this.armL.rotation.x = leftArm * 0.8;
    this.armR.rotation.x = 0.15 + rightArm;
    this.body.position.y = hip;
    this.body.rotation.x = pitch;

    for (const bind of this.limbBinds) {
      const { attr, base, side, weight, kind } = bind;
      for (let i = 0; i < side.length; i++) {
        const s = side[i];
        const w = weight[i];
        const o = i * 3;
        if (!s || w === 0) {
          attr.setXYZ(i, base[o], base[o + 1], base[o + 2]);
          continue;
        }
        const left = s === 1;
        const swing = (kind === 'arm' ? (left ? leftArm : rightArm) : left ? leftLeg : rightLeg) * w;
        const raise = left ? raiseL : raiseR;
        const p = kind === 'arm'
          ? bendArm(base[o], base[o + 1], base[o + 2], left, (left ? 0.95 : -0.95) * w * (1 - raise), swing)
          : bendLeg(base[o], base[o + 1], base[o + 2], left, swing);
        attr.setXYZ(i, p.x, p.y, p.z);
      }
      attr.needsUpdate = true;
    }
    const tip = bendArm(0.5, 0.95, -0.14, false, -0.95 * (1 - raiseR), rightArm);
    this.tip.position.set(tip.x, tip.y - 0.12, tip.z - 0.22);

    if (!this.figure) return;
    this.figure.position.y = hip;
    this.figure.rotation.x = pitch;
    this.figure.rotation.y = -flick.swing * 0.22;
    this.figure.rotation.z = roll;
  }
}

type LimbBind = {
  attr: THREE.BufferAttribute;
  base: Float32Array;
  side: Uint8Array;
  weight: Float32Array;
  kind: 'arm' | 'leg';
};

/** Cock the wand back, then snap it forward. `cast` falls from 1 to 0. */
function wandFlourish(cast: number): { swing: number; raise: number } {
  if (cast <= 0) return { swing: 0, raise: 0 };
  if (cast > 0.72) {
    const t = (cast - 0.72) / 0.28;
    return { swing: -0.7 * t, raise: 0.3 * t };
  }
  const thrust = Math.sin(((0.72 - cast) / 0.72) * Math.PI);
  return { swing: 1.35 * thrust, raise: 0.75 * thrust };
}

/** Drop an A-pose arm to the side (Z), then swing it forward and back (X). */
function bendArm(x: number, y: number, z: number, left: boolean, drop: number, swing: number): { x: number; y: number; z: number } {
  const px = left ? -0.2 : 0.2;
  const py = 1.28;
  let dx = x - px;
  let dy = y - py;
  const dz = z;
  const cd = Math.cos(drop);
  const sd = Math.sin(drop);
  const x1 = dx * cd - dy * sd;
  const y1 = dx * sd + dy * cd;
  const cs = Math.cos(swing);
  const ss = Math.sin(swing);
  return { x: x1 + px, y: y1 * cs - dz * ss + py, z: y1 * ss + dz * cs };
}

/** Swing a trouser leg around the hip. Positive swing reaches forward (−Z). */
function bendLeg(x: number, y: number, z: number, left: boolean, swing: number): { x: number; y: number; z: number } {
  const py = 0.9;
  const dy = y - py;
  const cs = Math.cos(swing);
  const ss = Math.sin(swing);
  const out = (left ? -1 : 1) * Math.abs(swing) * 0.05;
  return { x: x + out, y: dy * cs - z * ss + py, z: dy * ss + z * cs };
}
