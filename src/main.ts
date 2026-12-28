import './styles/main.css';
import { LEVELS } from './config/levels';
import { MagnetGame } from './game/MagnetGame';
import type { GameSnapshot, LevelConfig, LevelDifficulty } from './game/types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const overlayRoot = document.getElementById('overlay-root');

if (!canvas || !overlayRoot) {
  throw new Error('Missing #game-canvas or #overlay-root');
}

type Screen = 'menu' | 'map' | 'settings' | 'game';

interface PersistedState {
  completedLevels: number[];
  volume: number;
  muted: boolean;
  devMode: boolean;
}

const STORAGE_KEY = 'magnet_sweep_state_v1';

const DIFF_META: Record<
  LevelDifficulty,
  { icon: string; label: string; badge: string; cls: string }
> = {
  easy: { icon: '🟢', label: 'Easy', badge: '🟢 EASY', cls: 'diff-easy' },
  medium: { icon: '🟡', label: 'Medium', badge: '🟡 MEDIUM', cls: 'diff-medium' },
  hard: { icon: '🔥', label: 'Hard', badge: '🔥 HARD LEVEL', cls: 'diff-hard' },
  expert: { icon: '💀', label: 'Boss', badge: '💀 BOSS LEVEL', cls: 'diff-expert' },
};

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        completedLevels: Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [],
        volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.8,
        muted: Boolean(parsed.muted),
        devMode: Boolean(parsed.devMode),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { completedLevels: [], volume: 0.8, muted: false, devMode: false };
}

function saveState(st: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {
    // Ignore storage errors
  }
}

const persisted = loadState();
let screen: Screen = 'menu';
let returnScreen: Screen = 'menu';
let previewLevel: LevelConfig | null = null;
let latestSnap: GameSnapshot | null = null;
let game: MagnetGame;

function isLevelUnlocked(levelId: number): boolean {
  if (levelId === 1 || persisted.devMode) return true;
  return persisted.completedLevels.includes(levelId - 1);
}

function getNextPlayableLevelId(): number {
  for (const lvl of LEVELS) {
    if (!persisted.completedLevels.includes(lvl.id)) return lvl.id;
  }
  return LEVELS[LEVELS.length - 1].id;
}

function render(): void {
  if (!overlayRoot || !latestSnap) return;

  if (screen === 'menu') {
    const nextId = getNextPlayableLevelId();
    overlayRoot.innerHTML = `
      <div class="screen-overlay">
        <div class="menu-card">
          <div class="menu-emblem">🧲</div>
          <h1 class="menu-title">MAGNET SWEEP</h1>
          <p class="menu-sub">Strategic Color-Pulling Puzzle</p>
          <div class="progress-pill">
            ⭐ ${persisted.completedLevels.length} / ${LEVELS.length} Levels Completed
          </div>
          <div class="modal-actions">
            <button class="btn primary" data-nav="map">▶ PLAY (Level ${nextId})</button>
            <button class="btn" data-nav="settings">⚙️ SETTINGS</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-nav="map"]')?.addEventListener('click', () => {
      screen = 'map';
      previewLevel = null;
      render();
    });
    overlayRoot.querySelector('[data-nav="settings"]')?.addEventListener('click', () => {
      returnScreen = 'menu';
      screen = 'settings';
      render();
    });
    return;
  }

  if (screen === 'map') {
    const nextId = getNextPlayableLevelId();
    // S-curve horizontal percentages (0..100) for winding map
    const xOffsets = [50, 74, 52, 26, 48, 74, 54, 26, 50, 50];
    const stepY = 92;
    const topPad = 46;
    const totalH = topPad + (LEVELS.length - 1) * stepY + 64;

    const svgLines = LEVELS.slice(0, -1)
      .map((_, idx) => {
        const x1 = xOffsets[idx] * 3.2;
        const y1 = topPad + idx * stepY;
        const x2 = xOffsets[idx + 1] * 3.2;
        const y2 = topPad + (idx + 1) * stepY;
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const unlocked = isLevelUnlocked(LEVELS[idx + 1].id);
        return `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${
          unlocked ? '#60A5FA' : 'rgba(148,163,184,0.28)'
        }" stroke-width="5" stroke-dasharray="8 7" stroke-linecap="round" />`;
      })
      .join('');

    const nodesHtml = LEVELS.map((lvl, idx) => {
      const unlocked = isLevelUnlocked(lvl.id);
      const completed = persisted.completedLevels.includes(lvl.id);
      const isCurrent = lvl.id === nextId && !completed;
      const dm = DIFF_META[lvl.difficulty];
      const topPx = topPad + idx * stepY;
      const leftPct = xOffsets[idx];
      return `
        <button
          class="map-node ${dm.cls} ${unlocked ? 'unlocked' : 'locked'} ${completed ? 'completed' : ''} ${isCurrent ? 'current' : ''}"
          style="left:${leftPct}%; top:${topPx}px;"
          data-map-lvl="${idx}"
          ${unlocked ? '' : 'disabled'}
        >
          <span class="node-diff">${dm.icon}</span>
          <span class="node-num">${unlocked ? lvl.id : '🔒'}</span>
          <span class="node-label">${lvl.name}${completed ? ' ✓' : ''}</span>
        </button>
      `;
    }).join('');

    const previewHtml = previewLevel
      ? (() => {
          const dm = DIFF_META[previewLevel.difficulty];
          return `
            <div class="modal-backdrop" data-close-preview="1">
              <div class="modal-card preview-card">
                <div class="diff-pill ${dm.cls}">${dm.badge}</div>
                <h1>Level ${previewLevel.id}: ${previewLevel.name}</h1>
                <p class="preview-specs">
                  ${previewLevel.cols}×${previewLevel.rows} Grid • ${previewLevel.colorCount} Colors<br/>
                  ${previewLevel.slotCount} Active Slot${previewLevel.slotCount > 1 ? 's' : ''} • ${previewLevel.garageCols}×2 Garage
                </p>
                <div class="modal-actions">
                  <button class="btn primary" data-start-lvl="${previewLevel.id - 1}">▶ START LEVEL</button>
                  <button class="btn" data-close-preview="1">Cancel</button>
                </div>
              </div>
            </div>
          `;
        })()
      : '';

    overlayRoot.innerHTML = `
      <div class="screen-overlay map-screen">
        <div class="map-header">
          <button class="icon-btn" data-nav="menu">← Menu</button>
          <span class="map-title">LEVEL MAP</span>
          <button class="icon-btn" data-nav="settings">⚙️</button>
        </div>
        <div class="map-scroll">
          <div class="map-path-wrap" style="height:${totalH}px;">
            <svg class="map-svg" viewBox="0 0 320 ${totalH}" preserveAspectRatio="none">
              ${svgLines}
            </svg>
            ${nodesHtml}
          </div>
        </div>
        ${previewHtml}
      </div>
    `;

    overlayRoot.querySelector('[data-nav="menu"]')?.addEventListener('click', () => {
      screen = 'menu';
      render();
    });
    overlayRoot.querySelector('[data-nav="settings"]')?.addEventListener('click', () => {
      returnScreen = 'map';
      screen = 'settings';
      render();
    });
    overlayRoot.querySelectorAll<HTMLElement>('[data-map-lvl]').forEach((el) => {
      el.addEventListener('click', () => {
        previewLevel = LEVELS[Number(el.dataset.mapLvl)] ?? null;
        render();
      });
    });
    overlayRoot.querySelectorAll<HTMLElement>('[data-close-preview]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target === el || el.tagName === 'BUTTON') {
          previewLevel = null;
          render();
        }
      });
    });
    overlayRoot.querySelector('[data-start-lvl]')?.addEventListener('click', (e) => {
      const idx = Number((e.currentTarget as HTMLElement).dataset.startLvl);
      previewLevel = null;
      screen = 'game';
      game.loadLevel(idx);
    });
    return;
  }

  if (screen === 'settings') {
    const volPct = Math.round(persisted.volume * 100);
    overlayRoot.innerHTML = `
      <div class="screen-overlay">
        <div class="modal-card settings-card">
          <div class="settings-header">
            <button class="icon-btn" data-settings-back="1">← Back</button>
            <h1 class="settings-title">SETTINGS</h1>
            <span style="width:52px;"></span>
          </div>

          <div class="settings-section">
            <div class="section-label">🔊 Audio</div>
            <div class="volume-row">
              <span>Volume</span>
              <input type="range" min="0" max="100" value="${volPct}" data-vol-slider="1" />
              <span class="vol-val">${volPct}%</span>
            </div>
            <div class="settings-btn-row">
              <button class="btn" data-action="mute">${persisted.muted ? '🔇 Muted' : '🔊 Sound: ON'}</button>
              <button class="btn" data-action="test-sfx">🎵 Test</button>
            </div>
          </div>

          <div class="settings-section">
            <div class="section-label">🛠️ Developer & Testing (Temporary)</div>
            <div class="modal-actions">
              <button class="btn ${persisted.devMode ? 'primary' : ''}" data-action="dev">
                Developer Mode: ${persisted.devMode ? 'ON (All Unlocked)' : 'OFF'}
              </button>
              <button class="btn warn" data-action="reset-progress">🗑️ Reset Level Progress</button>
            </div>
          </div>
        </div>
      </div>
    `;

    overlayRoot.querySelector('[data-settings-back]')?.addEventListener('click', () => {
      screen = returnScreen;
      if (screen === 'game') {
        game.setPaused(true);
      }
      render();
    });
    overlayRoot
      .querySelector<HTMLInputElement>('[data-vol-slider]')
      ?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        persisted.volume = val;
        saveState(persisted);
        game.setVolume(val);
        const label = overlayRoot.querySelector('.vol-val');
        if (label) label.textContent = `${Math.round(val * 100)}%`;
      });
    overlayRoot.querySelector('[data-action="mute"]')?.addEventListener('click', () => {
      persisted.muted = !persisted.muted;
      saveState(persisted);
      game.setMuted(persisted.muted);
      render();
    });
    overlayRoot.querySelector('[data-action="test-sfx"]')?.addEventListener('click', () => {
      game.sound.unlock();
      game.sound.playClink(3);
    });
    overlayRoot.querySelector('[data-action="dev"]')?.addEventListener('click', () => {
      persisted.devMode = !persisted.devMode;
      saveState(persisted);
      game.setDevMode(persisted.devMode);
      render();
    });
    overlayRoot.querySelector('[data-action="reset-progress"]')?.addEventListener('click', () => {
      persisted.completedLevels = [];
      saveState(persisted);
      render();
    });
    return;
  }

  // Screen === 'game'
  const snap = latestSnap;
  const dm = DIFF_META[snap.difficulty];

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
          <div class="diff-pill ${dm.cls}">${dm.badge}</div>
          <h1>Paused</h1>
          <p>Level ${snap.levelId}/${snap.totalLevels}: ${snap.levelName}</p>
          ${
            snap.devMode
              ? `<div class="level-row">
                  <button class="btn" data-action="prev-lvl">◀</button>
                  <select class="level-select" data-action="select-lvl">
                    ${LEVELS.map(
                      (lvl, i) =>
                        `<option value="${i}" ${lvl.id === snap.levelId ? 'selected' : ''}>Lv.${lvl.id} — ${lvl.name}</option>`
                    ).join('')}
                  </select>
                  <button class="btn" data-action="next-lvl">▶</button>
                </div>`
              : ''
          }
          <div class="modal-actions">
            <button class="btn primary" data-action="resume">▶ Resume</button>
            <button class="btn" data-action="map">🗺️ Level Map</button>
            <button class="btn" data-action="settings">⚙️ Settings</button>
            <button class="btn warn" data-action="retry">↻ Restart Level</button>
          </div>
        </div>
      </div>
    `;

    overlayRoot.querySelector('[data-action="resume"]')?.addEventListener('click', () => {
      game.setPaused(false);
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      render();
    });
    overlayRoot.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      returnScreen = 'game';
      screen = 'settings';
      render();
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
    const hasNext = snap.levelId < snap.totalLevels;
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="diff-pill ${dm.cls}">${dm.badge}</div>
          <h1>Level Complete!</h1>
          <p>${snap.levelName} cleared • Score: ${snap.score}</p>
          <div class="modal-actions">
            ${hasNext ? '<button class="btn primary" data-action="next">Next Level ▶</button>' : ''}
            <button class="btn" data-action="map">🗺️ Level Map</button>
            <button class="btn" data-action="replay">↻ Replay</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      game.nextLevel();
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      game.setPaused(true);
      render();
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
          <div class="diff-pill ${dm.cls}">${dm.badge}</div>
          <h1>Slot Deadlock!</h1>
          <p>All active slots are full with no matching beads exposed.</p>
          <div class="modal-actions">
            <button class="btn warn" data-action="retry">↻ Retry</button>
            <button class="btn" data-action="map">🗺️ Level Map</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="retry"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      game.setPaused(true);
      render();
    });
  }
}

game = new MagnetGame(canvas, (snap) => {
  latestSnap = snap;
  if (snap.status === 'won' && !persisted.completedLevels.includes(snap.levelId)) {
    persisted.completedLevels.push(snap.levelId);
    saveState(persisted);
  }
  render();
});

// Sync persisted settings & pause while starting on Main Menu
game.setVolume(persisted.volume);
game.setMuted(persisted.muted);
game.setDevMode(persisted.devMode);
game.setPaused(true);
