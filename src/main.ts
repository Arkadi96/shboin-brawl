import './styles/main.css';
import { GameEngine } from './game/GameEngine';
import { HUD } from './ui/HUD';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud');

if (!canvas || !hudRoot) {
  throw new Error('Missing #game-canvas or #hud element');
}

let hud: HUD | null = null;

const engine = new GameEngine(canvas, (state) => {
  hud?.update(state);
});

hud = new HUD(hudRoot, engine);
