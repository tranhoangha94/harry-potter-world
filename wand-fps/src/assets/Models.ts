import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Blender-authored GLB models (public/models). Each character file keeps its
 * rig parts as named nodes (body, head, armL, armR, legL, legR, leg0..leg7)
 * with origins at the joints, so the game's procedural animation drives them.
 * Missing files are fine: callers fall back to the procedural meshes.
 */
export type ModelName = 'inferi' | 'spider' | 'wizard' | 'boss' | 'wraith' | 'professor' | 'wand' | 'player';

const FILES: Record<ModelName, string> = {
  inferi: 'inferi.glb',
  spider: 'spider.glb',
  wizard: 'wizard.glb',
  boss: 'boss.glb',
  wraith: 'wraith.glb',
  professor: 'professor.glb',
  wand: 'wand.glb',
  player: 'player.glb',
};

const cache = new Map<ModelName, THREE.Object3D>();

export async function loadModels(): Promise<string[]> {
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}models/`;
  const loaded: string[] = [];
  await Promise.all(
    (Object.keys(FILES) as ModelName[]).map(async (name) => {
      try {
        const head = await fetch(base + FILES[name], { method: 'HEAD' });
        const type = head.headers.get('content-type') ?? '';
        if (!head.ok || type.includes('text/html')) return;
        const gltf = await loader.loadAsync(base + FILES[name]);
        cache.set(name, gltf.scene);
        loaded.push(name);
      } catch {
        // keep procedural fallback
      }
    }),
  );
  return loaded;
}

export function hasModel(name: ModelName): boolean {
  return cache.has(name);
}

/** Strip Blender's ".001" suffixes. */
export function baseName(n: string): string {
  return n.replace(/\.\d+$/, '');
}

/**
 * Deep-clone a model with per-instance materials (needed for hit flashes).
 * Returns the root plus a name → node map and the cloned standard materials.
 */
export function instantiate(name: ModelName): { root: THREE.Object3D; parts: Map<string, THREE.Object3D>; mats: THREE.MeshStandardMaterial[] } | null {
  const src = cache.get(name);
  if (!src) return null;
  const root = src.clone(true);
  const parts = new Map<string, THREE.Object3D>();
  const mats: THREE.MeshStandardMaterial[] = [];
  const matMap = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    const key = baseName(o.name);
    if (key && !parts.has(key)) parts.set(key, o);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const swap = (m: THREE.Material): THREE.Material => {
      let c = matMap.get(m);
      if (!c) {
        c = m.clone();
        matMap.set(m, c);
        if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) mats.push(c as THREE.MeshStandardMaterial);
      }
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  return { root, parts, mats };
}
