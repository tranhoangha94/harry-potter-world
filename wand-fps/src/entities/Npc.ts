import * as THREE from 'three';
import { instantiate } from '../assets/Models';
import { glowTexture, parchmentTexture } from '../world/textures';

/** Professor Aurelia Vance — quest giver in the courtyard. */
export class Npc {
  readonly group = new THREE.Group();
  readonly name = 'Giáo sư Aurelia Vance';
  private head: THREE.Object3D = new THREE.Group();
  private armR: THREE.Object3D = new THREE.Group();
  private t = 0;

  constructor(x: number, z: number, faceYaw: number) {
    const robe = new THREE.MeshStandardMaterial({ color: '#2d1d4a', roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: '#c9a548', roughness: 0.4, metalness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: '#d9b49a', roughness: 0.6 });
    const hair = new THREE.MeshStandardMaterial({ color: '#b8b6b4', roughness: 0.8 });
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 14, 1, true), robe);
    skirt.position.y = 0.65;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.27, 0.55, 12), robe);
    chest.position.y = 1.3;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14), trim);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.56;
    this.head.position.y = 1.75;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skin);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), hair);
    bun.position.set(0, 0.04, 0.13);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.y = 0.01;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 20), robe);
    brim.position.y = 0.12;
    const hatGeo = new THREE.ConeGeometry(0.17, 0.62, 14, 3);
    const hp = hatGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i);
      if (y > 0.1) hp.setZ(i, hp.getZ(i) + (y - 0.1) * 0.35); // bent tip
    }
    hatGeo.computeVertexNormals();
    const hat = new THREE.Mesh(hatGeo, robe);
    hat.position.y = 0.43;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14), trim);
    band.position.y = 0.16;
    const glasses = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 4, 10), trim);
    glasses.position.set(-0.05, 0.01, -0.13);
    const glasses2 = glasses.clone();
    glasses2.position.x = 0.05;
    this.head.add(face, bun, hairCap, brim, hat, band, glasses, glasses2);
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.65, 8), robe);
    armL.position.set(-0.28, 1.25, 0);
    armL.rotation.z = 0.15;
    this.armR.position.set(0.28, 1.55, 0);
    const armRM = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.65, 8), robe);
    armRM.position.y = -0.3;
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: '#5a1a1a' }));
    book.position.set(0, -0.62, -0.08);
    this.armR.add(armRM, book);
    const model = instantiate('professor');
    if (model) {
      // Blender model replaces the procedural body; animation drives its named parts.
      this.group.add(model.root);
      this.head = model.parts.get('head') ?? this.head;
      this.armR = model.parts.get('armR') ?? this.armR;
    } else {
      this.group.add(skirt, chest, collar, this.head, armL, this.armR);
    }
    this.group.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    // soft rim light marker so the quest giver reads at distance
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(1.4, 1.2, 0.6), blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    halo.position.y = 2.85;
    halo.scale.setScalar(0.5);
    this.group.add(halo);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = faceYaw;
  }

  update(dt: number, playerPos: THREE.Vector3): void {
    this.t += dt;
    this.head.rotation.y = Math.sin(this.t * 0.6) * 0.2;
    this.armR.rotation.x = 0.5 + Math.sin(this.t * 1.1) * 0.05;
    // turn to face the player when nearby
    const dx = playerPos.x - this.group.position.x;
    const dz = playerPos.z - this.group.position.z;
    if (dx * dx + dz * dz < 64) {
      const target = Math.atan2(-dx, -dz);
      let diff = target - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(1, dt * 3);
    }
  }
}

/** Floating, glowing quest item. */
export class QuestItem {
  readonly group = new THREE.Group();
  active = true;
  private t = 0;
  constructor(readonly id: string, readonly label: string, pos: THREE.Vector3) {
    const letter = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.32),
      new THREE.MeshStandardMaterial({ map: parchmentTexture(), side: THREE.DoubleSide, emissive: '#3a2a10', emissiveIntensity: 0.6 }),
    );
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(2.2, 1.8, 0.8), blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.scale.setScalar(1.4);
    this.group.add(letter, glow);
    this.group.position.copy(pos);
    this.group.position.y += 1.1;
  }
  update(dt: number): void {
    this.t += dt;
    this.group.rotation.y += dt * 1.5;
    this.group.children[0].position.y = Math.sin(this.t * 2) * 0.12;
  }
}
