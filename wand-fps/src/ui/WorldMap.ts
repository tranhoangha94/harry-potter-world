import {
  CASTLE_RECT,
  CLEARING,
  FOREST,
  FOREST_EDGE,
  GRAVEYARD,
  LAKE,
  NORTH_LOCH,
  OBELISK_SITES,
  PATHS,
  WORLD_RADIUS,
} from '../world/terrain';

const SIZE = 560;

/** Parchment of the valley. North is up. M expands it. */
export class WorldMap {
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly you: HTMLElement;
  private readonly goal: HTMLElement;
  private open = false;

  constructor() {
    const root = document.querySelector<HTMLElement>('#world-map');
    const canvas = document.querySelector<HTMLCanvasElement>('#map-canvas');
    const you = document.querySelector<HTMLElement>('#map-you');
    const goal = document.querySelector<HTMLElement>('#map-goal');
    if (!root || !canvas || !you || !goal) throw new Error('Missing world map');
    this.root = root;
    this.canvas = canvas;
    this.you = you;
    this.goal = goal;
    this.draw();
  }

  get isOpen(): boolean {
    return this.open;
  }

  setMode(mode: 'title' | 'mini' | 'hidden'): void {
    this.open = false;
    this.root.classList.remove('map-title', 'map-mini', 'map-open', 'hidden');
    if (mode === 'hidden') this.root.classList.add('hidden');
    else this.root.classList.add(mode === 'title' ? 'map-title' : 'map-mini');
    if (mode === 'title') this.goal.classList.add('hidden');
  }

  setOpen(open: boolean): void {
    this.open = open;
    this.root.classList.toggle('map-open', open);
  }

  setPlayer(x: number, z: number, yaw: number): void {
    const p = project(x, z);
    this.you.style.left = `${(p.x / SIZE) * 100}%`;
    this.you.style.top = `${(p.y / SIZE) * 100}%`;
    this.you.style.transform = `translate(-50%, -50%) rotate(${yaw}rad)`;
  }

  /** Gold pin for the current objective. Pass null to hide it. */
  setGoal(x: number | null, z = 0): void {
    if (x == null) {
      this.goal.classList.add('hidden');
      return;
    }
    const p = project(x, z);
    this.goal.classList.remove('hidden');
    this.goal.style.left = `${(p.x / SIZE) * 100}%`;
    this.goal.style.top = `${(p.y / SIZE) * 100}%`;
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#e6d3ae';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, SIZE - 8, SIZE - 8);

    const blob = (x: number, z: number, r: number, fill: string) => {
      const p = project(x, z);
      ctx.beginPath();
      ctx.fillStyle = fill;
      ctx.ellipse(p.x, p.y, (r / (WORLD_RADIUS * 2)) * SIZE, (r / (WORLD_RADIUS * 2)) * SIZE, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    blob(LAKE.x, LAKE.z, LAKE.r, '#7ea4b8');
    blob(NORTH_LOCH.x, NORTH_LOCH.z, NORTH_LOCH.r, '#6d8ea3');
    blob(FOREST.x, FOREST.z, FOREST.r, '#7d9a62');
    blob(FOREST_EDGE.x, FOREST_EDGE.z, FOREST_EDGE.r, '#c4a15a');
    blob(GRAVEYARD.x, GRAVEYARD.z, GRAVEYARD.r, '#8d8a78');
    blob(CLEARING.x, CLEARING.z, CLEARING.r, '#d7c48a');

    const rect = project(CASTLE_RECT.minX, CASTLE_RECT.minZ);
    const rect2 = project(CASTLE_RECT.maxX, CASTLE_RECT.maxZ);
    ctx.fillStyle = '#c8b49a';
    ctx.fillRect(rect.x, rect.y, rect2.x - rect.x, rect2.y - rect.y);
    ctx.strokeStyle = '#4e463c';
    ctx.lineWidth = 2;
    ctx.strokeRect(rect.x, rect.y, rect2.x - rect.x, rect2.y - rect.y);

    ctx.strokeStyle = '#8a6240';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const path of PATHS) {
      ctx.beginPath();
      path.forEach(([x, z], i) => {
        const p = project(x, z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }

    ctx.fillStyle = '#3a2a55';
    for (const o of OBELISK_SITES) {
      const p = project(o.x, o.z);
      ctx.fillRect(p.x - 3, p.y - 7, 6, 14);
    }

    const label = (text: string, x: number, z: number) => {
      const p = project(x, z);
      ctx.font = '600 18px "Cormorant Garamond", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(230, 211, 174, 0.9)';
      ctx.strokeText(text, p.x, p.y);
      ctx.fillStyle = '#3d2914';
      ctx.fillText(text, p.x, p.y);
    };

    label('Lâu đài · 7', 0, 4);
    label('Bìa rừng · 1', -28, 78);
    label('Rừng · 2–3', 24, 128);
    label('Hồ · 4', LAKE.x, LAKE.z);
    label('Nghĩa địa · 5', GRAVEYARD.x, GRAVEYARD.z - 6);
    label('Vực', NORTH_LOCH.x, NORTH_LOCH.z);
    ctx.font = '600 16px "Be Vietnam Pro", sans-serif';
    ctx.fillStyle = '#5c3b1e';
    ctx.fillText('BẮC', SIZE / 2, 28);
  }
}

function project(x: number, z: number): { x: number; y: number } {
  return {
    x: ((x + WORLD_RADIUS) / (WORLD_RADIUS * 2)) * SIZE,
    y: ((z + WORLD_RADIUS) / (WORLD_RADIUS * 2)) * SIZE,
  };
}
