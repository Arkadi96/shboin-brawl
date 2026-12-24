import './styles/main.css';
import { GameEngine } from './game/GameEngine';
import { ProfileStore } from './game/ProfileStore';
import { HUD } from './ui/HUD';
import { MenuOverlay } from './ui/MenuOverlay';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud');
const menuRoot = document.getElementById('menu-root');

if (!canvas || !hudRoot || !menuRoot) {
  throw new Error('Missing #game-canvas, #hud, or #menu-root element');
}

const profileStore = new ProfileStore();

let hud: HUD | null = null;
let menu: MenuOverlay | null = null;

const engine = new GameEngine(canvas, profileStore, (state) => {
  hud?.update(state);
});

hud = new HUD(hudRoot, engine, () => {
  engine.setPaused(true);
  hud?.setVisible(false);
  menu?.show('MENU');
});

hud.setVisible(false);

menu = new MenuOverlay(menuRoot, profileStore, {
  onPlay: (botId, mapId) => {
    hud?.setVisible(true);
    engine.initMatch(false, botId, mapId);
  },
  onScreenChange: (screen) => {
    if (screen !== 'GAME') {
      engine.setPaused(true);
      hud?.setVisible(false);
    }
  },
});
