/**
 * Analytic terrain so gameplay (ground snapping, projectile hits) and the mesh
 * agree exactly. World units are metres; -Z is north (castle), +Z south (forest).
 */

export const WORLD_RADIUS = 150;
export const WATER_LEVEL = -0.9;

export const CASTLE_RECT = { minX: -30, maxX: 30, minZ: -36, maxZ: 42 };
export const LAKE = { x: 100, z: 5, r: 44 };
export const GRAVEYARD = { x: -95, z: 15, r: 28, h: 1.2 };
export const FOREST = { x: 8, z: 110, r: 58 };
export const CLEARING = { x: 0, z: 104, r: 13 };

export const OBELISK_SITES = [
  { x: 58, z: 88, name: 'Cột đá phía Đông' },
  { x: -62, z: -58, name: 'Cột đá Tây Bắc' },
  { x: -48, z: 82, name: 'Cột đá Tây Nam' },
];

/** Dirt-road polylines (also used to keep trees off the paths). */
export const PATHS: Array<Array<[number, number]>> = [
  [
    [0, 40],
    [0, 70],
    [2, 92],
  ],
  [
    [0, 62],
    [-30, 66],
    [-58, 50],
    [-80, 28],
    [-92, 18],
  ],
  [
    [6, 96],
    [32, 92],
    [56, 88],
  ],
  [
    [-30, 66],
    [-48, 80],
  ],
  [
    [-88, 0],
    [-78, -30],
    [-62, -56],
  ],
  [
    [28, 10],
    [50, 6],
    [62, 4],
  ],
];

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function rectDistance(x: number, z: number, r: { minX: number; maxX: number; minZ: number; maxZ: number }): number {
  const dx = Math.max(r.minX - x, 0, x - r.maxX);
  const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
  return Math.hypot(dx, dz);
}

export function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz)));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function distToPaths(x: number, z: number): number {
  let best = Infinity;
  for (const path of PATHS) {
    for (let i = 0; i < path.length - 1; i++) {
      const d = distToSegment(x, z, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

function rawHeight(x: number, z: number): number {
  return (
    Math.sin(x * 0.035) * Math.cos(z * 0.03) * 2.4 +
    Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.014 + 0.4) * 4.5 +
    Math.sin((x + z) * 0.07) * 0.6 +
    Math.cos(x * 0.13 - z * 0.09) * 0.25
  );
}

export function heightAt(x: number, z: number): number {
  let h = rawHeight(x, z);

  // Castle plateau is exactly y = 0.
  const castleBlend = smoothstep(0, 18, rectDistance(x, z, CASTLE_RECT));
  h *= castleBlend;

  // Graveyard terrace.
  const gd = Math.hypot(x - GRAVEYARD.x, z - GRAVEYARD.z);
  const gBlend = smoothstep(GRAVEYARD.r - 2, GRAVEYARD.r + 14, gd);
  h = h * gBlend + GRAVEYARD.h * (1 - gBlend);

  // Obelisk pads.
  for (const o of OBELISK_SITES) {
    const d = Math.hypot(x - o.x, z - o.z);
    const b = smoothstep(5, 16, d);
    h = h * b + rawHeight(o.x, o.z) * (1 - b);
  }

  // Lake basin.
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  h -= (1 - smoothstep(LAKE.r - 18, LAKE.r + 4, ld)) * 7;

  // Rim mountains.
  const r = Math.hypot(x, z);
  h += smoothstep(WORLD_RADIUS - 25, WORLD_RADIUS + 50, r) * 55 * (0.7 + 0.3 * Math.sin(Math.atan2(z, x) * 7));

  // Slight road cut.
  const pd = distToPaths(x, z);
  if (pd < 4 && castleBlend > 0) h -= (1 - pd / 4) * 0.15;
  return h;
}

/** Can a ground creature stand here? Blocks deep water. */
export function isWalkable(x: number, z: number): boolean {
  return heightAt(x, z) > WATER_LEVEL - 0.25 && Math.hypot(x, z) < WORLD_RADIUS - 4;
}
