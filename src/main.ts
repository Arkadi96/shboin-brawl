import './styles/main.css';
import { LEVELS } from './config/levels';
import { MagnetGame } from './game/MagnetGame';
import type { GameSnapshot } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const overlayRoot = document.getElementById('overlay-root');

if (!canvas || !overlayRoot) {
  throw new Error('Missing #game-canvas or #overlay-root');
}

let game: MagnetGame;

function renderOverlay(snap: GameSnapshot): void {
  if (!overlayRoot) return;

  if (snap.status === 'playing') {
    if (!snap.devMode) {
      overlayRoot.innerHTML = '';
      return;
    }
    overlayRoot.innerHTML = `
      <div id="dev-bar" class="dev-bar">
        ${LEVELS.map(
          (lvl, i) =>
            `<button class="dev-btn ${lvl.id === snap.levelId ? 'active' : ''}" data-dev-lvl="${i}">L${lvl.id}</button>`
        ).join('')}
        <button class="dev-btn" data-dev-action="reset">Reset</button>
      </div>
    `;
    overlayRoot.querySelectorAll<HTMLElement>('[data-dev-lvl]').forEach((el) => {
      el.addEventListener('click', () => {
        game.loadLevel(Number(el.dataset.devLvl));
      });
    });
    overlayRoot.querySelector('[data-dev-action="reset"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    return;
  }

  if (snap.status === 'paused') {
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h1>Paused</h1>
          <p>Level ${snap.levelId}: ${snap.levelName}</p>
          <div class="level-row">
            ${LEVELS.map(
              (lvl, i) =>
                `<button class="btn ${lvl.id === snap.levelId ? 'primary' : ''}" data-lvl="${i}">Lv.${lvl.id}</button>`
            ).join('')}
          </div>
          <div class="modal-actions">
            <button class="btn primary" data-action="resume">Resume</button>
            <button class="btn" data-action="dev">${snap.devMode ? '🛠️ Dev Mode: ON' : '🛠️ Dev Mode: OFF'}</button>
            <button class="btn" data-action="mute">${snap.muted ? '🔇 Sound: OFF' : '🔊 Sound: ON'}</button>
            <button class="btn warn" data-action="retry">Restart Level</button>
          </div>
        </div>
      </div>
    `;

    overlayRoot.querySelector('[data-action="resume"]')?.addEventListener('click', () => {
      game.setPaused(false);
    });
    overlayRoot.querySelector('[data-action="dev"]')?.addEventListener('click', () => {
      game.toggleDevMode();
    });
    overlayRoot.querySelector('[data-action="mute"]')?.addEventListener('click', () => {
      game.toggleMute();
    });
    overlayRoot.querySelector('[data-action="retry"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    overlayRoot.querySelectorAll<HTMLElement>('[data-lvl]').forEach((el) => {
      el.addEventListener('click', () => {
        game.loadLevel(Number(el.dataset.lvl));
      });
    });
    return;
  }

  if (snap.status === 'won') {
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h1>Level Complete!</h1>
          <p>${snap.levelName} cleared • Score: ${snap.score}</p>
          <div class="modal-actions">
            <button class="btn primary" data-action="next">Next Level</button>
            <button class="btn" data-action="replay">Replay</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      game.nextLevel();
    });
    overlayRoot.querySelector('[data-action="replay"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    return;
  }

  if (snap.status === 'lost') {
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h1>Slot Deadlock!</h1>
          <p>All active slots are full with no matching beads on the bottom row.</p>
          <div class="modal-actions">
            <button class="btn warn" data-action="retry">Retry</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="retry"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
  }
}

game = new MagnetGame(canvas, renderOverlay);
