import * as THREE from 'three';
import { instantiate } from '../assets/Models';
import { glowTexture, woodTexture } from '../world/textures';

/**
 * First-person viewmodel: robed forearm, hand and a carved wand. Parented to
 * the camera. Exposes the wand tip for spell origin and handles cast recoil,
 * sway, bob, charge glow and the Protego bubble.
 */
export class WandView {
  readonly root = new THREE.Group();
  readonly tip = new THREE.Object3D();
  private readonly pivot = new THREE.Group();
  private readonly glow: THREE.Sprite;
  private readonly glowColor = new THREE.Color(3, 0.4, 0.3);
  private recoil = 0;
  private swayX = 0;
  private swayY = 0;
  private shieldBlend = 0;
  readonly shield: THREE.Mesh;
  private readonly shieldMat: THREE.ShaderMaterial;

  constructor() {
    const robe = new THREE.MeshStandardMaterial({ color: '#15151c', roughness: 0.85 });
    const cuff = new THREE.MeshStandardMaterial({ color: '#7a1515', roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: '#d8a888', roughness: 0.6 });
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), color: '#a07050', roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 0.5 });
    const silver = new THREE.MeshStandardMaterial({ color: '#c8c8d0', roughness: 0.25, metalness: 0.9 });

    // forearm sleeve
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.5, 10), robe);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, -0.02, 0.28);
    const cuffRing = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.05, 10), cuff);
    cuffRing.rotation.x = Math.PI / 2;
    cuffRing.position.set(0, -0.02, 0.04);
    // hand: palm + curled fingers + thumb
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.1), skin);
    palm.position.set(0, 0, -0.03);
    const fingers = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 3, 6), skin);
      f.rotation.z = Math.PI / 2;
      f.position.set(0.005, 0.03 - i * 0.0, -0.065 + i * 0.022);
      f.position.x = 0.0;
      f.position.y = 0.025;
      f.position.z = -0.075 + i * 0.024;
      fingers.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.035, 3, 6), skin);
    thumb.position.set(-0.045, 0.02, -0.06);
    thumb.rotation.set(0.4, 0, 0.9);

    // wand: handle with rings, tapered shaft
    const wand = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.13, 8), dark);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.0;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), silver);
    pommel.position.z = 0.07;
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.004, 6, 12), silver);
    ring1.position.z = -0.065;
    const ring2 = ring1.clone();
    ring2.position.z = 0.035;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.012, 0.34, 8), wood);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -0.235;
    // knots along the shaft
    for (let i = 0; i < 3; i++) {
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.011 - i * 0.002, 6, 4), wood);
      knot.position.set(0.004 * (i % 2 ? 1 : -1), 0, -0.1 - i * 0.09);
      knot.scale.set(1, 0.8, 1.5);
      wand.add(knot);
    }
    wand.add(handle, pommel, ring1, ring2, shaft);
    wand.position.set(0, 0.025, -0.03);
    this.tip.position.set(0, 0.025, -0.44);

    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: this.glowColor,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        transparent: true,
      }),
    );
    this.glow.scale.setScalar(0.06);
    this.glow.position.copy(this.tip.position);

    const model = instantiate('wand');
    if (model) {
      // Blender viewmodel: grip at origin, wand along -Z, sleeve toward the camera.
      model.root.position.set(0, 0.02, -0.03);
      model.root.rotation.set(0, 0, -0.18);
      this.pivot.add(model.root);
      const tipNode = model.parts.get('wandTip');
      if (tipNode) {
        model.root.updateMatrixWorld(true);
        this.pivot.updateMatrixWorld(true);
        const p = tipNode.getWorldPosition(new THREE.Vector3());
        this.pivot.worldToLocal(p);
        this.tip.position.copy(p);
      }
      this.glow.position.copy(this.tip.position);
      this.pivot.add(this.tip, this.glow);
    } else {
      this.pivot.add(sleeve, cuffRing, palm, fingers, thumb, wand, this.tip, this.glow);
    }
    this.pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.renderOrder = 10;
      }
    });
    this.root.add(this.pivot);
    this.root.position.set(0.2, -0.2, -0.32);
    this.root.rotation.set(0.12, 0.08, 0);

    // Protego bubble, also parented to the camera
    this.shieldMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main(){
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uAlpha; uniform float uFlash;
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main(){
          float rim = pow(1.0 - abs(dot(vN, vV)), 2.2);
          float hex = abs(sin(vUv.x*60.0 + uTime*1.5) * sin(vUv.y*40.0 - uTime));
          float lines = smoothstep(0.92, 1.0, hex);
          vec3 c = vec3(0.55, 0.8, 1.6) * (rim*1.6 + lines*0.35 + 0.08) + vec3(1.5,1.6,2.0)*uFlash*rim;
          gl_FragColor = vec4(c * uAlpha, uAlpha * (rim + 0.1));
        }`,
    });
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1.1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), this.shieldMat);
    this.shield.rotation.x = -Math.PI / 2;
    this.shield.position.set(0, -0.1, -0.35);
    this.shield.visible = false;
    this.shield.renderOrder = 11;
  }

  attach(camera: THREE.Camera): void {
    camera.add(this.root);
    camera.add(this.shield);
  }

  setSpellColor(c: THREE.Color): void {
    this.glowColor.copy(c);
    (this.glow.material as THREE.SpriteMaterial).color.copy(c).multiplyScalar(0.45);
  }

  cast(): void {
    this.recoil = 1;
  }

  flashShield(): void {
    this.shieldMat.uniforms.uFlash.value = 1;
  }

  tipWorld(target: THREE.Vector3): THREE.Vector3 {
    return this.tip.getWorldPosition(target);
  }

  update(dt: number, time: number, mouseDX: number, mouseDY: number, bobPhase: number, speed: number, shielding: boolean, charge: number): void {
    this.recoil = Math.max(0, this.recoil - dt * 2.8);
    this.swayX += (-mouseDX * 0.0006 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (mouseDY * 0.0006 - this.swayY) * Math.min(1, dt * 10);
    const bob = Math.min(speed / 6, 1.4);
    const r = this.recoil;
    const cock = r > 0.72 ? (r - 0.72) / 0.28 : 0;
    const snap = r > 0 && r <= 0.72 ? Math.sin(((0.72 - r) / 0.72) * Math.PI) : 0;
    const wave = r > 0.02 ? 0 : Math.sin(time * 2.4) * 0.05;
    this.shieldBlend += ((shielding ? 1 : 0) - this.shieldBlend) * Math.min(1, dt * 12);
    this.pivot.position.set(
      this.swayX + Math.sin(bobPhase) * 0.012 * bob - this.shieldBlend * 0.12 + snap * 0.02,
      this.swayY + Math.abs(Math.cos(bobPhase)) * 0.012 * bob + Math.sin(time * 1.6) * 0.003 + this.shieldBlend * 0.05 + snap * 0.03,
      -cock * 0.05 + snap * 0.09,
    );
    this.pivot.rotation.set(
      -cock * 0.55 + snap * 0.95 + this.shieldBlend * 0.5,
      snap * 0.45 + this.shieldBlend * 0.4,
      this.swayX * 2 - this.shieldBlend * 0.3 + wave + snap * 0.35,
    );
    const pulse = 0.012 + Math.sin(time * 6) * 0.002 + charge * 0.008;
    this.glow.scale.setScalar(pulse);

    this.shield.visible = this.shieldBlend > 0.02;
    this.shieldMat.uniforms.uTime.value = time;
    this.shieldMat.uniforms.uAlpha.value = this.shieldBlend * 0.9;
    this.shieldMat.uniforms.uFlash.value = Math.max(0, this.shieldMat.uniforms.uFlash.value - dt * 4);
    this.shield.scale.setScalar(0.85 + this.shieldBlend * 0.15);
  }
}
