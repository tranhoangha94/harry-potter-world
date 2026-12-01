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
    document.fonts?.ready.then(() => this.draw());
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
    // Yaw 0 faces north (up). CSS rotate is clockwise, and turning right
    // decreases yaw, so the arrow uses the opposite sign.
    this.you.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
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
    const s = SIZE / (WORLD_RADIUS * 2);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#efe2c4';
    ctx.fillRect(0, 0, SIZE, SIZE);

    const valley = () => {
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE / 2, WORLD_RADIUS * s - 10, 0, Math.PI * 2);
    };
    valley();
    ctx.fillStyle = '#d9c48a';
    ctx.fill();
    ctx.save();
    valley();
    ctx.clip();

    const disk = (x: number, z: number, r: number, fill: string, stroke: string) => {
      const p = project(x, z);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * s, r * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };

    disk(FOREST.x, FOREST.z, FOREST.r, '#1f7a3a', '#0d3d1c');
    disk(CLEARING.x, CLEARING.z, CLEARING.r, '#e7d48a', '#1f7a3a');
    disk(FOREST_EDGE.x, FOREST_EDGE.z, FOREST_EDGE.r * 0.72, '#c6a24a', '#6a4a16');
    disk(LAKE.x, LAKE.z, LAKE.r, '#1d7ec4', '#083050');
    disk(NORTH_LOCH.x, NORTH_LOCH.z, NORTH_LOCH.r, '#1a6ea8', '#083050');
    disk(GRAVEYARD.x, GRAVEYARD.z, GRAVEYARD.r, '#6e6878', '#2a2630');

    const gate = project(0, CASTLE_RECT.maxZ);
    const woods = project(FOREST.x, FOREST.z - FOREST.r + 8);
    ctx.strokeStyle = '#f6ecd2';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gate.x, gate.y);
    ctx.lineTo(woods.x, woods.y);
    ctx.stroke();

    const a = project(CASTLE_RECT.minX, CASTLE_RECT.minZ);
    const b = project(CASTLE_RECT.maxX, CASTLE_RECT.maxZ);
    ctx.fillStyle = '#5c564c';
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeStyle = '#14110e';
    ctx.lineWidth = 6;
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fillStyle = '#14110e';
    const merlon = 8;
    for (let x = a.x; x < b.x - 2; x += merlon * 2) ctx.fillRect(x, a.y - 5, merlon, 6);
    for (const [x, y] of [
      [a.x, a.y],
      [b.x, a.y],
      [a.x, b.y],
      [b.x, b.y],
    ] as Array<[number, number]>) {
      ctx.fillRect(x - 7, y - 7, 14, 14);
    }

    ctx.strokeStyle = '#8a5a28';
    ctx.lineWidth = 4;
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

    ctx.fillStyle = '#2a1248';
    for (const o of OBELISK_SITES) {
      const p = project(o.x, o.z);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 9);
      ctx.lineTo(p.x + 5, p.y);
      ctx.lineTo(p.x, p.y + 9);
      ctx.lineTo(p.x - 5, p.y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    valley();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#3a2814';
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#6b4a28';
    ctx.strokeRect(6, 6, SIZE - 12, SIZE - 12);

    const tag = (text: string, x: number, z: number, ink: string) => {
      const p = project(x, z);
      ctx.font = '700 22px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 18;
      const h = 30;
      roundRect(ctx, p.x - w / 2, p.y - h / 2, w, h, 7);
      ctx.fillStyle = 'rgba(255, 250, 236, 0.94)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.fillText(text, p.x, p.y + 1);
    };

    tag('Lâu đài', 0, 2, '#14110e');
    tag('Rừng', FOREST.x, FOREST.z - 16, '#0d3d1c');
    tag('Hồ', LAKE.x, LAKE.z, '#083050');
    tag('Hồ bắc', NORTH_LOCH.x, NORTH_LOCH.z, '#083050');
    tag('Nghĩa địa', GRAVEYARD.x, GRAVEYARD.z, '#2a2630');
    tag('Cổng', 0, 62, '#6a4a16');

    ctx.font = '700 18px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3a2814';
    ctx.fillText('BẮC', SIZE / 2, 36);
    ctx.beginPath();
    ctx.moveTo(SIZE / 2, 46);
    ctx.lineTo(SIZE / 2 - 6, 58);
    ctx.lineTo(SIZE / 2 + 6, 58);
    ctx.closePath();
    ctx.fill();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function project(x: number, z: number): { x: number; y: number } {
  return {
    x: ((x + WORLD_RADIUS) / (WORLD_RADIUS * 2)) * SIZE,
    y: ((z + WORLD_RADIUS) / (WORLD_RADIUS * 2)) * SIZE,
  };
}
