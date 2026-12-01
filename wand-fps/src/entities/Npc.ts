import * as THREE from 'three';
import { instantiate } from '../assets/Models';
import { glowTexture, parchmentTexture } from '../world/textures';

/** Giáo sư Aurelia Vance — quest giver in the courtyard. The GLB is the real model; this block is only the fallback. */
export class Npc {
  readonly group = new THREE.Group();
  readonly name = 'Giáo sư Aurelia Vance';
  private head: THREE.Object3D = new THREE.Group();
  private armR: THREE.Object3D = new THREE.Group();
  private t = 0;

  constructor(x: number, z: number, faceYaw: number) {
    const robe = new THREE.MeshStandardMaterial({ color: '#3c206c', roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: '#e0b85a', roughness: 0.35, metalness: 0.8 });
    const skin = new THREE.MeshStandardMaterial({ color: '#e6c2a2', roughness: 0.6 });
    const hair = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.75 });
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.45, 14, 1, true), robe);
    skirt.position.y = 0.72;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.58, 12), robe);
    chest.position.y = 1.42;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14), trim);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.7;
    this.head.position.y = 1.88;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), skin);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 8), hair);
    beard.position.set(0, -0.22, -0.06);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.y = 0.02;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.02, 20), robe);
    brim.position.y = 0.14;
    const hatGeo = new THREE.ConeGeometry(0.16, 0.7, 14, 3);
    const hp = hatGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i);
      if (y > 0.12) hp.setZ(i, hp.getZ(i) + (y - 0.12) * 0.4);
    }
    hatGeo.computeVertexNormals();
    const hat = new THREE.Mesh(hatGeo, robe);
    hat.position.y = 0.5;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), trim);
    band.position.y = 0.18;
    const glasses = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 4, 8, Math.PI), trim);
    glasses.rotation.z = Math.PI;
    glasses.position.set(-0.05, -0.01, -0.13);
    const glasses2 = glasses.clone();
    glasses2.position.x = 0.05;
    this.head.add(face, beard, hairCap, brim, hat, band, glasses, glasses2);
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
    // pos.y is the ground. The page lies on the grass, with a gold column so it reads from a distance.
    const stain = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 18),
      new THREE.MeshBasicMaterial({ color: '#1a1208', transparent: true, opacity: 0.55, depthWrite: false }),
    );
    stain.rotation.x = -Math.PI / 2;
    stain.position.y = 0.03;
    const letter = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.5),
      new THREE.MeshStandardMaterial({
        map: parchmentTexture(),
        roughness: 0.85,
        emissive: '#e8c27a',
        emissiveIntensity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    letter.rotation.x = -1.05;
    letter.position.y = 0.16;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.32, 8, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffcf70', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 4.1;
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(2.4, 1.9, 0.7), blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.position.y = 1.3;
    glow.scale.setScalar(2.2);
    this.group.add(stain, letter, beam, glow);
    this.group.position.set(pos.x, pos.y, pos.z);
  }
  update(dt: number): void {
    this.t += dt;
    this.group.rotation.y += dt * 0.6;
    this.group.children[1].position.y = 0.16 + Math.sin(this.t * 2) * 0.06;
  }
}
