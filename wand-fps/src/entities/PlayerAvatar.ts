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
  private readonly armBinds: ArmBind[] = [];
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
      this.bindArms(model.root);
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

  /** Title-screen idle, facing whatever yaw the caller set. */
  pose(time: number): void {
    this.head.rotation.y = Math.sin(time * 0.4) * 0.12;
    this.head.rotation.x = 0;
    this.armR.rotation.x = 0.35;
    this.armL.rotation.x = 0.15 + Math.sin(time * 0.8) * 0.04;
    this.legL.rotation.x = 0;
    this.legR.rotation.x = 0;
    this.body.position.y = Math.sin(time * 1.3) * 0.015;
    this.shield.visible = false;
    this.swingArms(Math.sin(time * 1.6) * 0.08, 0);
    if (this.figure) {
      this.figure.position.y = Math.sin(time * 1.3) * 0.015;
      this.figure.rotation.x = 0;
      this.figure.rotation.z = 0;
    }
  }

  update(player: PlayerController, dt: number, speed: number, shielding: boolean, cast: number): void {
    this.group.position.copy(player.pos);
    this.group.rotation.y = player.yaw;
    const gait = player.onGround ? Math.min(1, speed / 3.2) : 0;
    const swing = Math.sin(player.bobPhase * 2);
    this.legL.rotation.x = swing * 0.7 * gait;
    this.legR.rotation.x = -swing * 0.7 * gait;
    this.armL.rotation.x = -swing * 0.45 * gait + 0.1;
    const aim = 0.45 + cast * 0.7;
    this.armR.rotation.x = aim + (shielding ? 0.3 : 0);
    this.body.position.y = player.onGround ? Math.abs(swing) * 0.03 * gait : 0;
    this.body.rotation.x = player.onGround ? 0.04 * gait : 0.12;
    this.head.rotation.y = Math.sin(player.bobPhase) * 0.05 * gait;
    this.head.rotation.x = -player.pitch * 0.25;
    this.shield.visible = shielding;
    const stride = swing * 0.62 * gait + Math.sin(player.bobPhase * 0.35) * 0.05;
    this.swingArms(stride, cast + (shielding ? 0.25 : 0));
    if (this.figure) {
      this.figure.position.y = player.onGround ? Math.abs(swing) * 0.045 * gait : 0;
      this.figure.rotation.x = player.onGround ? -0.08 * gait : 0.1;
      this.figure.rotation.z = swing * 0.05 * gait;
    }
    void dt;
  }

  /**
   * The imported figure is one solid mesh in an A-pose, with no arm bones.
   * Vertices out past the shoulders are the arms: drop them to the sides, then
   * swing them opposite each other while walking.
   */
  private bindArms(root: THREE.Object3D): void {
    const box = new THREE.Box3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry = mesh.geometry.clone();
      const attr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      box.setFromBufferAttribute(attr);
      if (Math.max(Math.abs(box.min.x), box.max.x) < 0.45) return;
      const base = new Float32Array(attr.array);
      const side = new Uint8Array(attr.count);
      const weight = new Float32Array(attr.count);
      for (let i = 0; i < attr.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        const ax = Math.abs(x);
        if (y < 0.82 || ax < 0.16) continue;
        const t = Math.min(1, (ax - 0.16) / 0.2);
        weight[i] = t * t * (3 - 2 * t);
        side[i] = x < 0 ? 1 : 2;
      }
      this.armBinds.push({ attr, base, side, weight });
    });
  }

  private swingArms(stride: number, cast: number): void {
    if (this.armBinds.length === 0) return;
    for (const bind of this.armBinds) {
      const { attr, base, side, weight } = bind;
      for (let i = 0; i < side.length; i++) {
        const s = side[i];
        const w = weight[i];
        const o = i * 3;
        if (!s || w === 0) {
          attr.setXYZ(i, base[o], base[o + 1], base[o + 2]);
          continue;
        }
        const left = s === 1;
        const swing = (left ? stride : -stride + 0.15 + cast * 1.05) * w;
        const p = bendArm(base[o], base[o + 1], base[o + 2], left, (left ? 0.95 : -0.95) * w, swing);
        attr.setXYZ(i, p.x, p.y, p.z);
      }
      attr.needsUpdate = true;
    }
    const tip = bendArm(0.5, 0.95, -0.14, false, -0.95, -stride + 0.15 + cast * 1.05);
    this.tip.position.set(tip.x, tip.y - 0.12, tip.z - 0.22);
  }
}

type ArmBind = {
  attr: THREE.BufferAttribute;
  base: Float32Array;
  side: Uint8Array;
  weight: Float32Array;
};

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
