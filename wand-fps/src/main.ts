import './styles.css';
import { loadModels } from './assets/Models';
import { Game } from './game/Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');

if (!canvas) {
  throw new Error('Missing #game-canvas element.');
}

// Blender models are optional: anything missing falls back to procedural meshes.
const loaded = await loadModels();
if (import.meta.env.DEV) console.info('[models]', loaded.join(', ') || 'none');

const game = new Game(canvas);
game.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    game.dispose();
  });
}
