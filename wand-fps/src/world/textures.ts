import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';

type Draw = (ctx: CanvasRenderingContext2D, size: number, rng: () => number) => void;

function makeTexture(size: number, seed: number, draw: Draw, repeat = true): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  draw(ctx, size, createSeededRandom(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 8;
  return tex;
}

function speckle(ctx: CanvasRenderingContext2D, size: number, rng: () => number, count: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    const v = rng() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rng()})`;
    const s = 1 + rng() * 2;
    ctx.fillRect(rng() * size, rng() * size, s, s);
  }
}

const cache = new Map<string, THREE.Texture>();
function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit) return hit as T;
  const t = make();
  cache.set(key, t);
  return t;
}

/** Castle ashlar blocks: staggered rows, per-block tone, mortar, weathering. */
export function stoneTexture(): THREE.CanvasTexture {
  return cached('stone', () =>
    makeTexture(512, 11, (ctx, size, rng) => {
      ctx.fillStyle = '#3d3a36';
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : 0.5;
        const cols = 4;
        const cw = size / cols;
        for (let c = -1; c <= cols; c++) {
          const x = (c + offset) * cw;
          const tone = 92 + Math.floor(rng() * 38);
          const warm = Math.floor(rng() * 10);
          ctx.fillStyle = `rgb(${tone + warm},${tone + warm - 3},${tone - 6})`;
          ctx.fillRect(x + 3, r * rh + 3, cw - 6, rh - 6);
          // bevel light/dark edges
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + 3, r * rh + 3, cw - 6, 3);
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(x + 3, r * rh + rh - 6, cw - 6, 3);
          // cracks / chips
          if (rng() < 0.35) {
            ctx.strokeStyle = 'rgba(30,28,26,0.5)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            let px = x + 10 + rng() * (cw - 20);
            let py = r * rh + 6;
            ctx.moveTo(px, py);
            for (let k = 0; k < 4; k++) {
              px += (rng() - 0.5) * 18;
              py += rh / 5;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        }
      }
      speckle(ctx, size, rng, 6000, 0.12);
      // damp streaks from top
      for (let i = 0; i < 18; i++) {
        const gx = rng() * size;
        const grad = ctx.createLinearGradient(gx, 0, gx, size * (0.3 + rng() * 0.5));
        grad.addColorStop(0, 'rgba(20,30,20,0.25)');
        grad.addColorStop(1, 'rgba(20,30,20,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(gx, 0, 6 + rng() * 14, size);
      }
    }),
  );
}

export function cobbleTexture(): THREE.CanvasTexture {
  return cached('cobble', () =>
    makeTexture(512, 23, (ctx, size, rng) => {
      ctx.fillStyle = '#2b2925';
      ctx.fillRect(0, 0, size, size);
      const n = 14;
      const cell = size / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const cx = (x + 0.5 + (rng() - 0.5) * 0.25) * cell;
          const cy = (y + 0.5 + (rng() - 0.5) * 0.25) * cell;
          const tone = 70 + Math.floor(rng() * 40);
          ctx.fillStyle = `rgb(${tone},${tone - 2},${tone - 6})`;
          ctx.beginPath();
          ctx.ellipse(cx, cy, cell * 0.44, cell * 0.4, rng() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.beginPath();
          ctx.ellipse(cx - 3, cy - 3, cell * 0.28, cell * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      speckle(ctx, size, rng, 4000, 0.15);
    }),
  );
}

export function grassTexture(): THREE.CanvasTexture {
  return cached('grass', () =>
    makeTexture(512, 37, (ctx, size, rng) => {
      ctx.fillStyle = '#7d8a6a';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 9000; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const l = 4 + rng() * 9;
        const g = 100 + Math.floor(rng() * 80);
        ctx.strokeStyle = `rgba(${g - 30},${g},${g - 50},${0.35 + rng() * 0.4})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 4, y - l);
        ctx.stroke();
      }
      speckle(ctx, size, rng, 3000, 0.1);
    }),
  );
}

export function roofTexture(): THREE.CanvasTexture {
  return cached('roof', () =>
    makeTexture(256, 41, (ctx, size, rng) => {
      ctx.fillStyle = '#1b1f28';
      ctx.fillRect(0, 0, size, size);
      const rows = 12;
      const rh = size / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * 0.5;
        for (let c = -1; c < 9; c++) {
          const tone = 46 + Math.floor(rng() * 22);
          ctx.fillStyle = `rgb(${tone - 6},${tone},${tone + 14})`;
          const x = (c + off) * (size / 8);
          ctx.beginPath();
          ctx.moveTo(x + 1, r * rh);
          ctx.lineTo(x + size / 8 - 1, r * rh);
          ctx.lineTo(x + size / 8 - 1, r * rh + rh * 0.75);
          ctx.quadraticCurveTo(x + size / 16, r * rh + rh * 1.15, x + 1, r * rh + rh * 0.75);
          ctx.closePath();
          ctx.fill();
        }
      }
    }),
  );
}

export function barkTexture(): THREE.CanvasTexture {
  return cached('bark', () =>
    makeTexture(256, 53, (ctx, size, rng) => {
      ctx.fillStyle = '#3a2c22';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 140; i++) {
        const x = rng() * size;
        ctx.strokeStyle = `rgba(${rng() > 0.5 ? '20,14,10' : '90,72,58'},${0.3 + rng() * 0.4})`;
        ctx.lineWidth = 1 + rng() * 3;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        let px = x;
        for (let y = 0; y <= size; y += 16) {
          px += (rng() - 0.5) * 5;
          ctx.lineTo(px, y);
        }
        ctx.stroke();
      }
    }),
  );
}

export function woodTexture(): THREE.CanvasTexture {
  return cached('wood', () =>
    makeTexture(256, 59, (ctx, size, rng) => {
      ctx.fillStyle = '#5a3a24';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 60; i++) {
        const y = rng() * size;
        ctx.strokeStyle = `rgba(${rng() > 0.5 ? '30,18,10' : '120,82,52'},${0.2 + rng() * 0.3})`;
        ctx.lineWidth = 1 + rng() * 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.3, y + (rng() - 0.5) * 10, size * 0.7, y + (rng() - 0.5) * 10, size, y);
        ctx.stroke();
      }
    }),
  );
}

/** Soft radial glow used for flames, moon halo, spell cores. */
export function glowTexture(): THREE.CanvasTexture {
  return cached('glow', () =>
    makeTexture(
      128,
      1,
      (ctx, size) => {
        const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
        g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      },
      false,
    ),
  );
}

/** Rune circle for ritual sites and obelisk bases. */
export function runeTexture(): THREE.CanvasTexture {
  return cached('rune', () =>
    makeTexture(
      512,
      71,
      (ctx, size, rng) => {
        ctx.clearRect(0, 0, size, size);
        ctx.translate(size / 2, size / 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 6;
        for (const r of [0.47, 0.4, 0.22]) {
          ctx.beginPath();
          ctx.arc(0, 0, size * r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.lineWidth = 3;
        // inscribed heptagram
        const pts = 7;
        ctx.beginPath();
        for (let i = 0; i <= pts; i++) {
          const a = ((i * 3) % pts) / pts * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(a) * size * 0.4;
          const y = Math.sin(a) * size * 0.4;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        // glyph band
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 28; i++) {
          ctx.save();
          ctx.rotate((i / 28) * Math.PI * 2);
          ctx.translate(0, -size * 0.435);
          ctx.beginPath();
          const strokes = 2 + Math.floor(rng() * 3);
          for (let s = 0; s < strokes; s++) {
            ctx.moveTo((rng() - 0.5) * 14, (rng() - 0.5) * 12);
            ctx.lineTo((rng() - 0.5) * 14, (rng() - 0.5) * 12);
          }
          ctx.stroke();
          ctx.restore();
        }
      },
      false,
    ),
  );
}

export function bannerTexture(main: string, accent: string): THREE.CanvasTexture {
  return cached(`banner-${main}-${accent}`, () =>
    makeTexture(
      128,
      3,
      (ctx, size) => {
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, size, size * 2);
        ctx.fillStyle = accent;
        ctx.fillRect(size * 0.12, 0, size * 0.08, size);
        ctx.fillRect(size * 0.8, 0, size * 0.08, size);
        // shield emblem
        ctx.beginPath();
        ctx.moveTo(size * 0.3, size * 0.25);
        ctx.lineTo(size * 0.7, size * 0.25);
        ctx.lineTo(size * 0.7, size * 0.5);
        ctx.quadraticCurveTo(size * 0.5, size * 0.75, size * 0.3, size * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = main;
        ctx.beginPath();
        ctx.arc(size * 0.5, size * 0.42, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
        // swallowtail
        ctx.clearRect(size * 0.35, size * 0.88, size * 0.3, size * 0.12);
        ctx.beginPath();
        ctx.moveTo(size * 0.35, size * 0.88);
        ctx.lineTo(size * 0.5, size);
        ctx.lineTo(size * 0.65, size * 0.88);
        ctx.fillStyle = main;
        ctx.fill();
      },
      false,
    ),
  );
}

export function parchmentTexture(): THREE.CanvasTexture {
  return cached('parchment', () =>
    makeTexture(
      128,
      5,
      (ctx, size, rng) => {
        ctx.fillStyle = '#e6d2a4';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(60,40,20,0.55)';
        for (let y = 20; y < size - 10; y += 10) {
          ctx.beginPath();
          ctx.moveTo(14, y);
          ctx.lineTo(size - 14 - rng() * 30, y);
          ctx.stroke();
        }
        ctx.fillStyle = '#7a1a1a';
        ctx.beginPath();
        ctx.arc(size * 0.75, size * 0.8, 10, 0, Math.PI * 2);
        ctx.fill();
      },
      false,
    ),
  );
}
