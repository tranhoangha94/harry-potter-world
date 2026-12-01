import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Hogwarts, assembled from the CC-BY Sketchfab models in public/models/hogwarts.
 * Bounds are the glTF world bounds (Y up). Each piece is scaled so its longest
 * horizontal side is `span` metres, then stood on y = 0.
 *
 * Authors: Jzax (school), slavazimmin (grounds), zack_graham (hall, corridor),
 * Nathaniel Onandia (express), keshavckm1 (hogwarts), Ju Designer (hogwarts 3d),
 * Shahriar Shahrabi (summer school).
 */
type Piece = {
  file: string;
  min: [number, number, number];
  size: [number, number, number];
  span: number;
  at: [number, number];
  rotY?: number;
};

const PIECES: Piece[] = [
  // Night grounds, wider than the plateau so the crag has a school site under the towers.
  {
    file: 'hogwarts_grounds_night.glb',
    min: [-3488, -1072, -2576],
    size: [10416, 3392, 10240],
    span: 110,
    at: [0, 3],
  },
  // Main castle shell. Already close to real metres; this fills the plateau.
  {
    file: 'hogwarts_school_-_no_terrain.glb',
    min: [-4.53, 2.39, -15.3],
    size: [24.6, 12.95, 33.14],
    span: 48,
    at: [0, -2],
  },
  // North range, the denser 3D castle.
  {
    file: 'hogwarts_3d.glb',
    min: [-1.37, 1.76, -1.73],
    size: [3.16, 2.44, 3.03],
    span: 16,
    at: [-16, -18],
  },
  // East range.
  {
    file: 'hogwarts.glb',
    min: [-5.39, -0.29, -4.42],
    size: [11.89, 3.18, 9.05],
    span: 24,
    at: [16, 6],
  },
  // South court, the summer school, just inside the gate.
  {
    file: 'magic_school_summer.glb',
    min: [-1.5, -0.11, -1.6],
    size: [3.07, 1.86, 3.07],
    span: 18,
    at: [0, 22],
  },
  // Great hall, north interior.
  {
    file: 'hogwarts_grand_hall.glb',
    min: [-5532.46, -508, -4956.18],
    size: [12573, 6858, 9779],
    span: 32,
    at: [0, -16],
  },
  // Corridor along the west side.
  {
    file: 'hogwarts_corridor.glb',
    min: [-941.17, -495.74, -3168.9],
    size: [1819.07, 1270, 5842],
    span: 24,
    at: [-12, 2],
  },
  // Locomotive on the causeway, east of the south road.
  {
    file: 'hogwarts_express_-_locomotive.glb',
    min: [-293.21, -8.71, -1784.94],
    size: [586.43, 885.45, 4196.04],
    span: 18,
    at: [16, 58],
    rotY: Math.PI / 2,
  },
];

function stand(root: THREE.Object3D, piece: Piece): THREE.Group {
  const span = Math.max(piece.size[0], piece.size[2]);
  const scale = piece.span / span;
  const cx = piece.min[0] + piece.size[0] / 2;
  const cz = piece.min[2] + piece.size[2] / 2;
  root.scale.setScalar(scale);
  root.position.set(-cx * scale, -piece.min[1] * scale, -cz * scale);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
  });
  const placed = new THREE.Group();
  placed.name = piece.file;
  placed.position.set(piece.at[0], 0, piece.at[1]);
  if (piece.rotY) placed.rotation.y = piece.rotY;
  placed.add(root);
  return placed;
}

/** Load every Hogwarts source and stand it on the plateau. Missing files are skipped. */
export async function loadHogwarts(parent: THREE.Object3D): Promise<string[]> {
  const loader = new GLTFLoader();
  const base = `${import.meta.env.BASE_URL}models/hogwarts/`;
  const site = new THREE.Group();
  site.name = 'hogwarts';
  const loaded: string[] = [];
  await Promise.all(
    PIECES.map(async (piece) => {
      try {
        const gltf = await loader.loadAsync(base + piece.file);
        site.add(stand(gltf.scene, piece));
        loaded.push(piece.file);
      } catch (err) {
        console.warn('[hogwarts] skip', piece.file, err);
      }
    }),
  );
  parent.add(site);
  return loaded;
}
