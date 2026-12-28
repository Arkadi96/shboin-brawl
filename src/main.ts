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
    const curIdx = snap.levelId - 1;
    overlayRoot.innerHTML = `
      <div id="dev-bar" class="dev-bar">
        <button class="dev-btn" data-dev-action="prev">◀</button>
        <select class="dev-select" data-dev-action="select">
          ${LEVELS.map(
            (lvl, i) =>
              `<option value="${i}" ${lvl.id === snap.levelId ? 'selected' : ''}>L${lvl.id}: ${lvl.name}</option>`
          ).join('')}
        </select>
        <button class="dev-btn" data-dev-action="next">▶</button>
        <button class="dev-btn" data-dev-action="reset">Reset</button>
      </div>
    `;
    overlayRoot.querySelector('[data-dev-action="prev"]')?.addEventListener('click', () => {
      game.loadLevel(curIdx - 1);
    });
    overlayRoot.querySelector('[data-dev-action="next"]')?.addEventListener('click', () => {
      game.loadLevel(curIdx + 1);
    });
    overlayRoot
      .querySelector<HTMLSelectElement>('[data-dev-action="select"]')
      ?.addEventListener('change', (e) => {
        game.loadLevel(Number((e.target as HTMLSelectElement).value));
      });
    overlayRoot.querySelector('[data-dev-action="reset"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    return;
  }

  if (snap.status === 'paused') {
    const curIdx = snap.levelId - 1;
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h1>Paused</h1>
          <p>Level ${snap.levelId}/${snap.totalLevels}: ${snap.levelName}${snap.featureTag ? ` • ${snap.featureTag}` : ''}</p>
          <div class="level-row">
            <button class="btn" data-action="prev-lvl">◀</button>
            <select class="level-select" data-action="select-lvl">
              ${LEVELS.map(
                (lvl, i) =>
                  `<option value="${i}" ${lvl.id === snap.levelId ? 'selected' : ''}>Lv.${lvl.id} — ${lvl.name}</option>`
              ).join('')}
            </select>
            <button class="btn" data-action="next-lvl">▶</button>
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
    overlayRoot.querySelector('[data-action="prev-lvl"]')?.addEventListener('click', () => {
      game.loadLevel(curIdx - 1);
    });
    overlayRoot.querySelector('[data-action="next-lvl"]')?.addEventListener('click', () => {
      game.loadLevel(curIdx + 1);
    });
    overlayRoot
      .querySelector<HTMLSelectElement>('[data-action="select-lvl"]')
      ?.addEventListener('change', (e) => {
        game.loadLevel(Number((e.target as HTMLSelectElement).value));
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
