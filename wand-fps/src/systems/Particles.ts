import * as THREE from 'three';

/**
 * One pooled, additive GPU point cloud for every spell trail, impact, ember,
 * death dissolve and aura. Colours may exceed 1.0 to feed bloom.
 */
export class Particles {
  readonly points: THREE.Points;
  private readonly max: number;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly drag: Float32Array;
  private readonly grav: Float32Array;
  private readonly size0: Float32Array;
  private readonly grow: Float32Array;
  private readonly shape: Float32Array;
  private readonly twinkle: Float32Array;
  private readonly phase: Float32Array;
  private next = 0;
  private time = 0;
  private readonly geo: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;

  constructor(max = 6000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.shape = new Float32Array(max);
    this.twinkle = new Float32Array(max);
    this.phase = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pShape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pTwinkle', new THREE.BufferAttribute(this.twinkle, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pPhase', new THREE.BufferAttribute(this.phase, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 400 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 pColor;
        attribute float pSize;
        attribute float pAlpha;
        attribute float pTwinkle;
        attribute float pPhase;
        attribute float pShape;
        uniform float uScale;
        uniform float uTime;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vShape;
        void main() {
          vColor = pColor;
          vShape = pShape;
          float blink = pTwinkle > 0.0 ? 0.28 + 0.72 * abs(sin(uTime * pTwinkle + pPhase)) : 1.0;
          vAlpha = pAlpha * blink;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = pSize * mix(1.0, blink, step(0.5, pShape)) * uScale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
          if (pAlpha <= 0.0) gl_PointSize = 0.0;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vShape;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q) * 2.0;
          float soft = pow(max(1.0 - d, 0.0), 1.6);
          float armX = pow(max(0.0001, 1.0 - abs(q.x) * 8.0), 1.35) * smoothstep(0.5, 0.02, abs(q.y));
          float armY = pow(max(0.0001, 1.0 - abs(q.y) * 8.0), 1.35) * smoothstep(0.5, 0.02, abs(q.x));
          float core = pow(max(0.0001, 1.0 - d), 2.4);
          float star = clamp(max(core, max(armX, armY)), 0.0, 1.0);
          float a = mix(soft, star, step(0.5, vShape)) * vAlpha;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vColor * a, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setViewportHeight(px: number): void {
    this.material.uniforms.uScale.value = px * 0.9;
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    size: number,
    life: number,
    drag = 1.5,
    gravity = 0,
    grow = 0,
    shape = 0,
    twinkle = 0,
    phase = 0,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;
    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;
    this.col[i3] = color.r;
    this.col[i3 + 1] = color.g;
    this.col[i3 + 2] = color.b;
    this.size0[i] = size;
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.alpha[i] = 1;
    this.drag[i] = drag;
    this.grav[i] = gravity;
    this.grow[i] = grow;
    this.shape[i] = shape;
    this.twinkle[i] = twinkle;
    this.phase[i] = phase;
  }

  /** Spherical burst. */
  burst(
    p: THREE.Vector3,
    color: THREE.Color,
    count: number,
    speed: number,
    size: number,
    life: number,
    rng: () => number,
    gravity = 0,
    drag = 2.5,
  ): void {
    for (let k = 0; k < count; k++) {
      const u = rng() * 2 - 1;
      const t = rng() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.3 + rng() * 0.7);
      this.emit(
        p.x,
        p.y,
        p.z,
        Math.cos(t) * r * s,
        u * s,
        Math.sin(t) * r * s,
        color,
        size * (0.6 + rng() * 0.8),
        life * (0.6 + rng() * 0.6),
        drag,
        gravity,
      );
    }
  }

  /** Flat ring shockwave on XZ. */
  ring(p: THREE.Vector3, color: THREE.Color, count: number, speed: number, size: number, life: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      this.emit(p.x, p.y, p.z, Math.cos(a) * speed, 0.3, Math.sin(a) * speed, color, size, life, 1.2, 0);
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.material.uniforms.uTime.value = this.time;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d + this.grav[i] * dt;
      this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, t * 2.2);
      this.size[i] = this.size0[i] * (this.grow[i] !== 0 ? 1 + (1 - t) * this.grow[i] : 0.35 + 0.65 * t);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pShape as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pTwinkle as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.pPhase as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.alpha.fill(0);
  }
}
