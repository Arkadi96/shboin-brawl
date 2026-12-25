import './styles/main.css';
import { GameEngine } from './game/GameEngine';
import { ProfileStore } from './game/ProfileStore';
import { Lab3DEngine } from './lab3d/Lab3DEngine';
import { HUD } from './ui/HUD';
import { MenuOverlay } from './ui/MenuOverlay';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud');
const menuRoot = document.getElementById('menu-root');
const lab3dRoot = document.getElementById('lab3d-root');

if (!canvas || !hudRoot || !menuRoot || !lab3dRoot) {
  throw new Error('Missing #game-canvas, #hud, #menu-root, or #lab3d-root element');
}

const profileStore = new ProfileStore();

let hud: HUD | null = null;
let menu: MenuOverlay | null = null;
let lab3d: Lab3DEngine | null = null;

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
  onLaunch3DLab: () => {
    engine.setPaused(true);
    hud?.setVisible(false);
    lab3d?.destroy();
    lab3d = new Lab3DEngine(lab3dRoot, () => {
      lab3d = null;
      menu?.show('MENU');
    });
  },
  onScreenChange: (screen) => {
    if (screen !== 'GAME') {
      engine.setPaused(true);
      hud?.setVisible(false);
    }
  },
});
