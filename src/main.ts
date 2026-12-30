import './styles/main.css';
import { LEVELS } from './config/levels';
import { MagnetGame } from './game/MagnetGame';
import type { GameSnapshot, LevelConfig, LevelDifficulty } from './game/types';
import { clearAllSavedCustomLevels, loadSavedCustomLevels, mountLevelEditor } from './ui/LevelEditor';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const overlayRoot = document.getElementById('overlay-root');

if (!canvas || !overlayRoot) {
  throw new Error('Missing #game-canvas or #overlay-root');
}

type Screen = 'menu' | 'map' | 'settings' | 'game' | 'editor';

interface PersistedState {
  completedLevels: number[];
  coins: number;
  starsByLevel: Record<number, number>;
  volume: number;
  muted: boolean;
  haptics: boolean;
  devMode: boolean;
  seenTutorials: string[];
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
        coins: typeof parsed.coins === 'number' ? parsed.coins : 0,
        starsByLevel:
          parsed.starsByLevel && typeof parsed.starsByLevel === 'object' ? parsed.starsByLevel : {},
        volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.8,
        muted: Boolean(parsed.muted),
        haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : true,
        devMode: Boolean(parsed.devMode),
        seenTutorials: Array.isArray(parsed.seenTutorials) ? parsed.seenTutorials : [],
      };
    }
  } catch {
    // Ignore storage errors
  }
  return {
    completedLevels: [],
    coins: 0,
    starsByLevel: {},
    volume: 0.8,
    muted: false,
    haptics: true,
    devMode: false,
    seenTutorials: [],
  };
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
let savedMapScrollTop: number | null = null;
let latestSnap: GameSnapshot | null = null;
let lastModalKey = '';
let dismissedTutorialKey = '';
let toastTimer = 0;
let game: MagnetGame;

function showToast(msg: string): void {
  if (!overlayRoot) return;
  window.clearTimeout(toastTimer);
  let el = overlayRoot.querySelector<HTMLElement>('.ui-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'ui-toast';
    overlayRoot.appendChild(el);
  }
  el.textContent = msg;
  toastTimer = window.setTimeout(() => {
    overlayRoot.querySelector('.ui-toast')?.remove();
  }, 2000);
}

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

function getEarnedStars(): number {
  return LEVELS.reduce((sum, lvl) => {
    if (persisted.starsByLevel[lvl.id]) return sum + persisted.starsByLevel[lvl.id];
    return persisted.completedLevels.includes(lvl.id) ? sum + 3 : sum;
  }, 0);
}

// Global tactile click sound & haptic feedback for 2.5D UI elements
overlayRoot.addEventListener('pointerdown', (e) => {
  const target = e.target as HTMLElement | null;
  if (!target) return;
  const interactive = target.closest(
    '.btn, .icon-btn, .modal-close-btn, .toggle-switch, .map-node.unlocked, .ed-swatch, .ed-tool-btn, .ed-step-btn, .ed-queue-toggle, .ed-refresh-btn, .ed-q-btn, .ed-q-color'
  );
  if (interactive) {
    game.sound.unlock();
    game.sound.playClick();
    if (persisted.haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(10);
    }
  }
});

function render(): void {
  if (!overlayRoot || !latestSnap) return;

  const modalKey =
    screen === 'settings'
      ? 'settings'
      : screen === 'map' && previewLevel
      ? `preview-${previewLevel.id}`
      : screen === 'game' && latestSnap.status !== 'playing'
      ? `game-${latestSnap.status}`
      : '';
  const popCls = modalKey && modalKey !== lastModalKey ? 'pop-in' : '';
  lastModalKey = modalKey;

  if (screen === 'menu') {
    const nextId = getNextPlayableLevelId();
    const earnedStars = getEarnedStars();
    const maxStars = LEVELS.length * 3;
    overlayRoot.innerHTML = `
      <div class="screen-overlay menu-screen">
        <div class="menu-top-bar">
          <div class="map-stats">
            <span class="hud-stat-pill">⭐ ${earnedStars}/${maxStars}</span>
            <span class="hud-stat-pill">🪙 ${persisted.coins}</span>
          </div>
          <button class="icon-btn icon-round" data-nav="settings" aria-label="Settings">⚙️</button>
        </div>

        <div class="menu-hero">
          <div class="menu-logo-wrap">
            <div class="menu-emblem">🧲</div>
            <div class="menu-beads-row">
              <span class="mini-bead b-red"></span>
              <span class="mini-bead b-yellow"></span>
              <span class="mini-bead b-teal"></span>
              <span class="mini-bead b-purple"></span>
            </div>
            <h1 class="menu-title">MAGNET SWEEP</h1>
            <p class="menu-sub">Tactile 2.5D Color Puzzle</p>
          </div>

          <button class="btn primary btn-hero" data-action="quick-play">
            ▶ PLAY <span class="hero-sub">LEVEL ${nextId}</span>
          </button>

          <div class="secondary-row">
            <button class="btn" data-nav="map">🗺️ LEVELS</button>
            <button class="btn gold" data-toast="🛍️ Shop coming soon!">🛍️ SHOP</button>
            <button class="btn" data-toast="🚫 No Ads coming soon!">🚫 NO ADS</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="quick-play"]')?.addEventListener('click', () => {
      screen = 'game';
      game.loadLevel(nextId - 1);
      render();
    });
    overlayRoot.querySelector('[data-nav="map"]')?.addEventListener('click', () => {
      screen = 'map';
      previewLevel = null;
      savedMapScrollTop = null;
      render();
    });
    overlayRoot.querySelector('[data-nav="settings"]')?.addEventListener('click', () => {
      returnScreen = 'menu';
      screen = 'settings';
      render();
    });
    overlayRoot.querySelectorAll<HTMLElement>('[data-toast]').forEach((el) => {
      el.addEventListener('click', () => showToast(el.dataset.toast || ''));
    });
    return;
  }

  if (screen === 'map') {
    const nextId = getNextPlayableLevelId();
    const xOffsets = [
      50, 72, 52, 26, 48, 74, 54, 28, 50, 50,
      72, 50, 26, 48, 74, 52, 26, 48, 70, 50,
    ];
    const stepY = 112;
    const topPad = 140;
    const bottomPad = 110;
    const totalH = topPad + (LEVELS.length - 1) * stepY + bottomPad;
    const bottomBaseY = totalH - bottomPad;

    const getLevelY = (idx: number) => bottomBaseY - idx * stepY;

    const earnedStars = getEarnedStars();
    const maxStars = LEVELS.length * 3;

    const svgLines = LEVELS.slice(0, -1)
      .map((_, idx) => {
        const x1 = xOffsets[idx] * 3.2;
        const y1 = getLevelY(idx);
        const x2 = xOffsets[idx + 1] * 3.2;
        const y2 = getLevelY(idx + 1);
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const nextUnlocked = isLevelUnlocked(LEVELS[idx + 1].id);
        const segCompleted = persisted.completedLevels.includes(LEVELS[idx].id);
        const strokeColor = segCompleted
          ? '#FACC15'
          : nextUnlocked
          ? '#38BDF8'
          : 'rgba(148, 163, 184, 0.24)';
        return `
          <path d="M ${x1} ${y1 + 5} Q ${cx} ${cy + 5} ${x2} ${y2 + 5}" fill="none" stroke="rgba(8, 15, 24, 0.45)" stroke-width="9" stroke-dasharray="10 9" stroke-linecap="round" />
          <path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${strokeColor}" stroke-width="7" stroke-dasharray="10 9" stroke-linecap="round" />
        `;
      })
      .join('');

    const nodesHtml = LEVELS.map((lvl, idx) => {
      const unlocked = isLevelUnlocked(lvl.id);
      const completed = persisted.completedLevels.includes(lvl.id);
      const isCurrent = lvl.id === nextId && (!completed || lvl.id === LEVELS[LEVELS.length - 1].id);
      const dm = DIFF_META[lvl.difficulty];
      const topPx = getLevelY(idx);
      const leftPct = xOffsets[idx];
      const stars = persisted.starsByLevel[lvl.id] ?? (completed ? 3 : 0);

      const topBadge = isCurrent
        ? `<span class="current-pin">▼ PLAY</span>`
        : lvl.difficulty === 'expert'
        ? `<span class="node-crown">👑</span>`
        : lvl.difficulty === 'hard'
        ? `<span class="node-diff">${dm.icon}</span>`
        : !unlocked
        ? `<span class="node-lock">🔒</span>`
        : '';

      const bottomDeco = completed
        ? `<span class="node-stars">${'★'.repeat(stars)}</span>`
        : lvl.difficulty === 'hard' && unlocked
        ? `<span class="node-hard-tag">HARD</span>`
        : '';

      return `
        <button
          class="map-node ${dm.cls} ${unlocked ? 'unlocked' : 'locked'} ${completed ? 'completed' : ''} ${isCurrent ? 'current' : ''}"
          style="left:${leftPct}%; top:${topPx}px;"
          data-map-lvl="${idx}"
          ${unlocked ? '' : 'disabled'}
        >
          ${topBadge}
          <span class="node-num">${lvl.id}</span>
          ${bottomDeco}
          <span class="node-label">${lvl.name}</span>
        </button>
      `;
    }).join('');

    const ch1BannerY = getLevelY(Math.min(9, LEVELS.length - 1)) - 76;
    const bossBannerY = getLevelY(LEVELS.length - 1) - 78;
    const startBannerY = getLevelY(0) + 64;

    const previewHtml = previewLevel
      ? (() => {
          const dm = DIFF_META[previewLevel.difficulty];
          const featHtml = previewLevel.featureTag
            ? `<div class="feature-pill">${previewLevel.featureTag}</div>`
            : '';
          return `
            <div class="modal-backdrop" data-close-preview="1">
              <div class="modal-card ${popCls} preview-card">
                <button class="modal-close-btn" data-close-preview="1" aria-label="Close">✕</button>
                <div class="modal-ribbon">LEVEL ${previewLevel.id}</div>
                <div class="modal-well">
                  <div class="diff-pill ${dm.cls}">${dm.badge}</div>
                  ${featHtml}
                  <h2 class="preview-name">${previewLevel.name}</h2>
                  <p class="preview-specs">
                    ${previewLevel.cols}×${previewLevel.rows} Grid • ${previewLevel.colorCount} Colors<br/>
                    ${previewLevel.slotCount} Active Slot${previewLevel.slotCount > 1 ? 's' : ''} • ${previewLevel.garageCols}×2 Garage
                  </p>
                </div>
                <div class="modal-actions">
                  <button class="btn primary" data-start-lvl="${previewLevel.id - 1}">▶ START LEVEL</button>
                </div>
              </div>
            </div>
          `;
        })()
      : '';

    overlayRoot.innerHTML = `
      <div class="screen-overlay map-screen">
        <div class="map-parallax-bg" style="height:${totalH}px;">
          <div class="parallax-cloud c1"></div>
          <div class="parallax-cloud c2"></div>
          <div class="parallax-cloud c3"></div>
          <div class="parallax-gear g1">⚙</div>
          <div class="parallax-gear g2">⚙</div>
        </div>
        <div class="map-header">
          <button class="icon-btn" data-nav="menu">← Home</button>
          <div class="map-stats">
            <span class="hud-stat-pill">⭐ ${earnedStars}/${maxStars}</span>
            <span class="hud-stat-pill">🪙 ${persisted.coins}</span>
          </div>
          <button class="icon-btn icon-round" data-nav="settings" aria-label="Settings">⚙️</button>
        </div>
        <div class="map-scroll">
          <div class="map-path-wrap" style="height:${totalH}px;">
            <svg class="map-svg" viewBox="0 0 320 ${totalH}" preserveAspectRatio="none">
              ${svgLines}
            </svg>
            <div class="milestone-banner boss-banner" style="top:${bossBannerY}px;">
              🏆 CHAPTER 2 BOSS • CHECKPOINT CHEST
            </div>
            <div class="milestone-banner" style="top:${ch1BannerY}px;">
              🏆 CHAPTER 1 BOSS • CHECKPOINT CHEST
            </div>
            ${nodesHtml}
            <div class="milestone-banner start-banner" style="top:${startBannerY}px;">
              🚀 JOURNEY START
            </div>
          </div>
        </div>
        ${previewHtml}
      </div>
    `;

    const scrollEl = overlayRoot.querySelector<HTMLElement>('.map-scroll');
    const parallaxEl = overlayRoot.querySelector<HTMLElement>('.map-parallax-bg');
    if (scrollEl && parallaxEl) {
      const syncParallax = () => {
        savedMapScrollTop = scrollEl.scrollTop;
        parallaxEl.style.transform = `translateY(${-scrollEl.scrollTop * 0.3}px)`;
      };
      scrollEl.addEventListener('scroll', syncParallax, { passive: true });
      if (savedMapScrollTop !== null) {
        scrollEl.scrollTop = savedMapScrollTop;
        parallaxEl.style.transform = `translateY(${-savedMapScrollTop * 0.3}px)`;
      } else if (!previewLevel) {
        const focusIdx = Math.max(0, nextId - 1);
        const focusY = getLevelY(focusIdx);
        requestAnimationFrame(() => {
          scrollEl.scrollTop = Math.max(0, focusY - scrollEl.clientHeight * 0.55);
          syncParallax();
        });
      }
    }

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
      e.stopPropagation();
      const idx = Number((e.currentTarget as HTMLElement).dataset.startLvl);
      previewLevel = null;
      savedMapScrollTop = null;
      screen = 'game';
      game.loadLevel(idx);
      render();
    });
    return;
  }

  if (screen === 'settings') {
    const volPct = Math.round(persisted.volume * 100);
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card ${popCls} settings-card">
          <button class="modal-close-btn" data-settings-back="1" aria-label="Close">✕</button>
          <div class="modal-ribbon">SETTINGS</div>

          <div class="modal-well">
            <div class="section-label">🔊 Audio & Feedback</div>
            <div class="toggle-row">
              <span>Sound Effects</span>
              <button class="toggle-switch ${!persisted.muted ? 'on' : ''}" data-action="mute" aria-pressed="${!persisted.muted}">
                <span class="toggle-knob"></span>
              </button>
            </div>
            <div class="toggle-row">
              <span>Vibration / Haptics</span>
              <button class="toggle-switch ${persisted.haptics ? 'on' : ''}" data-action="haptics" aria-pressed="${persisted.haptics}">
                <span class="toggle-knob"></span>
              </button>
            </div>
            <div class="volume-row">
              <span>Volume</span>
              <input class="slider-25d" type="range" min="0" max="100" value="${volPct}" style="--val:${volPct}%" data-vol-slider="1" />
              <span class="vol-val">${volPct}%</span>
            </div>
            <button class="btn" style="width:100%;" data-action="test-sfx">🎵 Test Sound</button>
          </div>

          <div class="modal-well">
            <div class="section-label">🛠️ Developer & Testing</div>
            <div class="toggle-row">
              <span>Developer Mode</span>
              <button class="toggle-switch ${persisted.devMode ? 'on' : ''}" data-action="dev" aria-pressed="${persisted.devMode}">
                <span class="toggle-knob"></span>
              </button>
            </div>
            <button class="btn danger" style="width:100%;" data-action="reset-progress">🗑️ Reset Progress</button>
          </div>

          <div class="settings-footer-links">
            <button class="link-btn" data-toast="Privacy Policy: Local storage only">Privacy</button>
            <span>•</span>
            <button class="link-btn" data-toast="No purchases to restore">Restore</button>
            <span>•</span>
            <button class="link-btn" data-toast="Magnet Sweep Demo v0.2">Support</button>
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
        const input = e.target as HTMLInputElement;
        const pct = Number(input.value);
        const val = pct / 100;
        input.style.setProperty('--val', `${pct}%`);
        persisted.volume = val;
        saveState(persisted);
        game.setVolume(val);
        const label = overlayRoot.querySelector('.vol-val');
        if (label) label.textContent = `${pct}%`;
      });
    overlayRoot.querySelector<HTMLElement>('[data-action="mute"]')?.addEventListener('click', (e) => {
      persisted.muted = !persisted.muted;
      saveState(persisted);
      game.setMuted(persisted.muted);
      const btn = e.currentTarget as HTMLElement;
      btn.classList.toggle('on', !persisted.muted);
      btn.setAttribute('aria-pressed', String(!persisted.muted));
    });
    overlayRoot.querySelector<HTMLElement>('[data-action="haptics"]')?.addEventListener('click', (e) => {
      persisted.haptics = !persisted.haptics;
      saveState(persisted);
      const btn = e.currentTarget as HTMLElement;
      btn.classList.toggle('on', persisted.haptics);
      btn.setAttribute('aria-pressed', String(persisted.haptics));
    });
    overlayRoot.querySelector('[data-action="test-sfx"]')?.addEventListener('click', () => {
      game.sound.unlock();
      game.sound.playClink(3);
    });
    overlayRoot.querySelector<HTMLElement>('[data-action="dev"]')?.addEventListener('click', (e) => {
      persisted.devMode = !persisted.devMode;
      saveState(persisted);
      game.setDevMode(persisted.devMode);
      const btn = e.currentTarget as HTMLElement;
      btn.classList.toggle('on', persisted.devMode);
      btn.setAttribute('aria-pressed', String(persisted.devMode));
    });
    overlayRoot.querySelector('[data-action="reset-progress"]')?.addEventListener('click', () => {
      persisted.completedLevels = [];
      persisted.coins = 0;
      persisted.starsByLevel = {};
      persisted.seenTutorials = [];
      dismissedTutorialKey = '';
      game.setSeenTutorials([]);
      clearAllSavedCustomLevels();
      saveState(persisted);
      showToast('Progress reset');
    });
    overlayRoot.querySelectorAll<HTMLElement>('[data-toast]').forEach((el) => {
      el.addEventListener('click', () => showToast(el.dataset.toast || ''));
    });
    return;
  }

  if (screen === 'editor') {
    const curIdx = latestSnap.levelId - 1;
    mountLevelEditor(overlayRoot, curIdx, {
      onApply: () => {
        screen = 'game';
        game.loadLevel(curIdx);
        render();
      },
      onBack: () => {
        screen = 'game';
        game.setPaused(true);
        render();
      },
      onToast: showToast,
    });
    return;
  }

  // Screen === 'game'
  const snap = latestSnap;
  const dm = DIFF_META[snap.difficulty];

  if (snap.status === 'playing') {
    const showTutorial = Boolean(
      snap.tutorialId &&
        !persisted.seenTutorials.includes(snap.tutorialId) &&
        dismissedTutorialKey !== snap.tutorialId
    );

    if (!snap.devMode && !showTutorial) {
      overlayRoot.innerHTML = '';
      return;
    }

    const curIdx = snap.levelId - 1;
    const devBarHtml = snap.devMode
      ? `<div id="dev-bar" class="dev-bar">
          <button class="dev-btn" data-dev-action="prev">◀</button>
          <select class="dev-select" data-dev-action="select">
            ${LEVELS.map(
              (lvl, i) =>
                `<option value="${i}" ${lvl.id === snap.levelId ? 'selected' : ''}>L${lvl.id}: ${lvl.name}</option>`
            ).join('')}
          </select>
          <button class="dev-btn" data-dev-action="next">▶</button>
          <button class="dev-btn" data-dev-action="reset">Reset</button>
        </div>`
      : '';

    const tutorialHtml = showTutorial
      ? `<div class="tutorial-banner pop-in">
          <div class="tutorial-head">
            <span class="tutorial-badge">NEW ITEM</span>
            <span class="tutorial-title">📦 ${snap.tutorialTitle ?? 'TUTORIAL'}</span>
          </div>
          <p class="tutorial-text">${snap.tutorialHint ?? ''}</p>
          <button class="btn primary tutorial-ok" data-tut-dismiss="${snap.tutorialId}">Got it!</button>
        </div>`
      : '';

    overlayRoot.innerHTML = `${devBarHtml}${tutorialHtml}`;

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
    overlayRoot.querySelector<HTMLElement>('[data-tut-dismiss]')?.addEventListener('click', (e) => {
      const id = (e.currentTarget as HTMLElement).dataset.tutDismiss;
      if (id) {
        if (!persisted.seenTutorials.includes(id)) {
          persisted.seenTutorials.push(id);
        }
        dismissedTutorialKey = id;
        game.setSeenTutorials(persisted.seenTutorials);
        saveState(persisted);
      }
      render();
    });
    return;
  }

  if (snap.status === 'paused') {
    const curIdx = snap.levelId - 1;
    overlayRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <button class="modal-close-btn" data-action="resume" aria-label="Resume">✕</button>
          <div class="modal-ribbon">PAUSED</div>
          <div class="modal-well">
            <div class="diff-pill ${dm.cls}">${dm.badge}</div>
            <p class="modal-sub">Level ${snap.levelId}/${snap.totalLevels}: ${snap.levelName}</p>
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
          </div>
          <div class="modal-actions">
            <button class="btn primary" data-action="resume">▶ Resume</button>
            ${snap.devMode ? '<button class="btn gold" data-action="edit-level">🛠️ Edit Level</button>' : ''}
            <button class="btn" data-action="map">🗺️ Level Map</button>
            <button class="btn" data-action="settings">⚙️ Settings</button>
            <button class="btn danger" data-action="retry">↻ Restart Level</button>
          </div>
        </div>
      </div>
    `;

    overlayRoot.querySelectorAll('[data-action="resume"]').forEach((el) => {
      el.addEventListener('click', () => {
        game.setPaused(false);
      });
    });
    overlayRoot.querySelector('[data-action="edit-level"]')?.addEventListener('click', () => {
      screen = 'editor';
      render();
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      savedMapScrollTop = null;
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
          <div class="modal-ribbon">LEVEL COMPLETE!</div>
          <div class="modal-well">
            <div class="diff-pill ${dm.cls}">${dm.badge}</div>
            <div class="win-stars">★★★</div>
            <p class="modal-sub">${snap.levelName} cleared • Score: ${snap.score}</p>
          </div>
          <div class="modal-actions">
            ${hasNext ? '<button class="btn primary" data-action="next">Next Level ▶</button>' : ''}
            <button class="btn" data-action="map">🗺️ Level Map</button>
            <button class="btn gold" data-action="replay">↻ Replay</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="next"]')?.addEventListener('click', () => {
      game.nextLevel();
    });
    overlayRoot.querySelector('[data-action="edit-level"]')?.addEventListener('click', () => {
      screen = 'editor';
      render();
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      savedMapScrollTop = null;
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
          <div class="modal-ribbon ribbon-danger">SLOT DEADLOCK!</div>
          <div class="modal-well">
            <div class="diff-pill ${dm.cls}">${dm.badge}</div>
            <p class="modal-sub">All active slots are full with no matching beads exposed.</p>
          </div>
          <div class="modal-actions">
            <button class="btn gold" data-action="retry">↻ Retry</button>
            <button class="btn" data-action="map">🗺️ Level Map</button>
          </div>
        </div>
      </div>
    `;
    overlayRoot.querySelector('[data-action="retry"]')?.addEventListener('click', () => {
      game.retryLevel();
    });
    overlayRoot.querySelector('[data-action="edit-level"]')?.addEventListener('click', () => {
      screen = 'editor';
      render();
    });
    overlayRoot.querySelector('[data-action="map"]')?.addEventListener('click', () => {
      screen = 'map';
      savedMapScrollTop = null;
      game.setPaused(true);
      render();
    });
  }
}

loadSavedCustomLevels();

game = new MagnetGame(canvas, (snap) => {
  const isInitial = latestSnap === null;
  latestSnap = snap;
  if (snap.status === 'won') {
    const firstClear = !persisted.completedLevels.includes(snap.levelId);
    if (firstClear) {
      persisted.completedLevels.push(snap.levelId);
      persisted.coins += 100;
    } else {
      persisted.coins += 25;
    }
    persisted.starsByLevel[snap.levelId] = 3;
    saveState(persisted);
  }
  if (isInitial || screen === 'game') {
    render();
  }
});

// Sync persisted settings & pause while starting on Main Menu
game.setVolume(persisted.volume);
game.setMuted(persisted.muted);
game.setDevMode(persisted.devMode);
game.setSeenTutorials(persisted.seenTutorials);
game.setPaused(true);
