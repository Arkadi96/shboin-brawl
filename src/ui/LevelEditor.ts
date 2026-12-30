import { LEVELS, generateExactMagnetQueue } from '../config/levels';
import { BEAD_COLORS, COLOR_ORDER, createColorRecord, type BeadColor } from '../config/palette';
import type { CellSpec, CustomMagnetSpec, LevelConfig } from '../game/types';

type EditorTool =
  | { type: 'bead'; color: BeadColor }
  | { type: 'erase' }
  | { type: 'crate' }
  | { type: 'freeze' };

interface CachedOriginal {
  cols: number;
  rows: number;
  slotCount: number;
  garageCols: number;
  grid: Array<Array<CellSpec | null>>;
}

interface SavedCustomLevel {
  cols: number;
  rows: number;
  slotCount: number;
  garageCols: number;
  grid: Array<Array<CellSpec | null>>;
  customQueue?: CustomMagnetSpec[];
}

const STORAGE_CUSTOM_LEVELS_KEY = 'magnet_sweep_custom_levels_v1';
const ORIGINALS = new Map<number, CachedOriginal>();

const COLOR_TO_CHAR: Record<BeadColor, string> = {
  red: 'R',
  blue: 'B',
  yellow: 'Y',
  teal: 'T',
  purple: 'P',
  green: 'G',
  orange: 'O',
  pink: 'K',
};

function cloneGrid(grid: Array<Array<CellSpec | null>>): Array<Array<CellSpec | null>> {
  return grid.map((col) => col.map((cell) => (cell ? { ...cell } : null)));
}

function cacheOriginalIfNeeded(levelIndex: number): void {
  const lvl = LEVELS[levelIndex];
  if (!lvl || ORIGINALS.has(levelIndex)) return;
  ORIGINALS.set(levelIndex, {
    cols: lvl.cols,
    rows: lvl.rows,
    slotCount: lvl.slotCount,
    garageCols: lvl.garageCols,
    grid: cloneGrid(lvl.grid),
  });
}

function computeLevelMeta(
  grid: Array<Array<CellSpec | null>>,
  cols: number,
  rows: number
): { totalBeads: number; hasCrate: boolean; totalsByColor: Record<BeadColor, number>; colorCount: number; splitSize: number } {
  let totalBeads = 0;
  let hasCrate = false;
  const totalsByColor = createColorRecord(0);
  const seenColors = new Set<BeadColor>();
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const cell = grid[c][r];
      if (!cell) continue;
      if (cell.kind === 'crate') hasCrate = true;
      else {
        totalBeads++;
        totalsByColor[cell.colorId] += 1;
        seenColors.add(cell.colorId);
      }
    }
  }
  const colorCount = seenColors.size;
  const splitSize = Math.max(
    10,
    Math.min(28, Math.round(totalBeads / (Math.max(1, colorCount) * 2.1)))
  );
  return { totalBeads, hasCrate, totalsByColor, colorCount, splitSize };
}

function readCustomLevelsStore(): Record<string, SavedCustomLevel> {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_LEVELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, SavedCustomLevel>;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

function writeCustomLevelsStore(store: Record<string, SavedCustomLevel>): void {
  try {
    localStorage.setItem(STORAGE_CUSTOM_LEVELS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedCustomLevels(): void {
  const store = readCustomLevelsStore();
  LEVELS.forEach((lvl, idx) => {
    const saved = store[String(lvl.id)];
    if (!saved) return;
    cacheOriginalIfNeeded(idx);
    const meta = computeLevelMeta(saved.grid, saved.cols, saved.rows);
    lvl.cols = saved.cols;
    lvl.rows = saved.rows;
    lvl.slotCount = saved.slotCount;
    lvl.garageCols = saved.garageCols;
    lvl.grid = cloneGrid(saved.grid);
    lvl.colorCount = meta.colorCount;
    lvl.splitSize = meta.splitSize;
    lvl.featureTag = meta.hasCrate ? '📦 Wood Crates' : undefined;
    lvl.customQueue = Array.isArray(saved.customQueue)
      ? saved.customQueue.map((m) => ({ colorId: m.colorId, maxCapacity: m.maxCapacity }))
      : undefined;
  });
}

export function clearSavedCustomLevel(levelId: number): void {
  const store = readCustomLevelsStore();
  if (String(levelId) in store) {
    delete store[String(levelId)];
    writeCustomLevelsStore(store);
  }
}

export function clearAllSavedCustomLevels(): void {
  try {
    localStorage.removeItem(STORAGE_CUSTOM_LEVELS_KEY);
  } catch {
    // Ignore storage errors
  }
}

function checkQuickSolvable(
  cols: number,
  rows: number,
  slotCount: number,
  garageCols: number,
  grid: Array<Array<CellSpec | null>>,
  queueSpecs: CustomMagnetSpec[]
): boolean {
  const initCols: Array<Array<{ colorId: BeadColor; maxCapacity: number; currentCount: number; slotIndex: number }>> =
    Array.from({ length: garageCols }, () => []);
  queueSpecs.forEach((m, i) => {
    initCols[i % garageCols].push({
      colorId: m.colorId,
      maxCapacity: m.maxCapacity,
      currentCount: 0,
      slotIndex: -1,
    });
  });

  const lowestRow = (g: Array<Array<CellSpec | null>>, c: number): number => {
    for (let r = 0; r < rows; r++) if (g[c][r] !== null) return r;
    return -1;
  };
  const shatter = (g: Array<Array<CellSpec | null>>, c: number, r: number): void => {
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && g[nc][nr]?.kind === 'crate') {
        g[nc][nr] = null;
      }
    }
  };
  const remBeads = (g: Array<Array<CellSpec | null>>): number => {
    let n = 0;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) if (g[c][r]?.kind === 'bead') n++;
    }
    return n;
  };

  type SimMag = { colorId: BeadColor; maxCapacity: number; currentCount: number; slotIndex: number };
  const runWave = (g: Array<Array<CellSpec | null>>, slots: Array<SimMag | null>): void => {
    const sw = slots.filter((s): s is SimMag => s !== null);
    let safety = 0;
    while (sw.length > 0 && safety++ < 60) {
      for (let i = sw.length - 1; i >= 0; i--) {
        const m = sw[i];
        let pulled = 0;
        for (let c = 0; c < cols && m.currentCount < m.maxCapacity; c++) {
          const r = lowestRow(g, c);
          const cell = r !== -1 ? g[c][r] : null;
          if (cell && cell.kind === 'bead' && cell.colorId === m.colorId) {
            g[c][r] = null;
            shatter(g, c, r);
            m.currentCount++;
            pulled++;
          }
        }
        if (m.currentCount >= m.maxCapacity) {
          slots[m.slotIndex] = null;
          sw.splice(i, 1);
        } else if (pulled === 0) {
          sw.splice(i, 1);
        }
      }
      if (sw.length === 0) {
        const exp = new Set<BeadColor>();
        for (let c = 0; c < cols; c++) {
          const r = lowestRow(g, c);
          const cell = r !== -1 ? g[c][r] : null;
          if (cell && cell.kind === 'bead') exp.add(cell.colorId);
        }
        const wake = slots.filter((s): s is SimMag => s !== null && exp.has(s.colorId));
        if (wake.length > 0) sw.push(...wake);
      }
    }
  };

  let nodes = 0;
  const dfs = (
    g: Array<Array<CellSpec | null>>,
    slots: Array<SimMag | null>,
    qCols: SimMag[][]
  ): boolean => {
    if (nodes++ > 3500) return false;
    if (remBeads(g) === 0) return true;
    const totalQ = qCols.reduce((a, b) => a + b.length, 0);
    if (totalQ === 0) {
      runWave(g, slots);
      return remBeads(g) === 0;
    }
    const emptyIdx = slots.findIndex((s) => s === null);
    if (emptyIdx === -1) return false;

    const exp = new Set<BeadColor>();
    for (let c = 0; c < cols; c++) {
      const r = lowestRow(g, c);
      const cell = r !== -1 ? g[c][r] : null;
      if (cell && cell.kind === 'bead') exp.add(cell.colorId);
    }
    const candidates: Array<{ c: number; prio: number }> = [];
    for (let c = 0; c < garageCols; c++) {
      if (qCols[c].length > 0) {
        candidates.push({ c, prio: exp.has(qCols[c][0].colorId) ? 0 : 1 });
      }
    }
    candidates.sort((a, b) => a.prio - b.prio);
    for (const { c } of candidates) {
      const g2 = cloneGrid(g);
      const s2 = slots.map((s) => (s ? { ...s } : null));
      const c2 = qCols.map((col) => col.map((m) => ({ ...m })));
      const m = c2[c].shift()!;
      m.slotIndex = emptyIdx;
      s2[emptyIdx] = m;
      if (s2.every((s) => s !== null) || c2.reduce((a, b) => a + b.length, 0) === 0) {
        runWave(g2, s2);
      }
      if (dfs(g2, s2, c2)) return true;
    }
    return false;
  };

  return dfs(cloneGrid(grid), Array<SimMag | null>(slotCount).fill(null), initCols);
}

export interface LevelEditorCallbacks {
  onApply: () => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export function mountLevelEditor(
  container: HTMLElement,
  levelIndex: number,
  callbacks: LevelEditorCallbacks
): void {
  const lvl = LEVELS[levelIndex];
  if (!lvl) {
    callbacks.onBack();
    return;
  }

  cacheOriginalIfNeeded(levelIndex);

  let draftCols = lvl.cols;
  let draftRows = lvl.rows;
  let draftSlotCount = lvl.slotCount;
  let draftGarageCols = lvl.garageCols;
  let draftGrid = cloneGrid(lvl.grid);
  let draftQueue: CustomMagnetSpec[] =
    lvl.customQueue && lvl.customQueue.length > 0
      ? lvl.customQueue.map((m) => ({ colorId: m.colorId, maxCapacity: m.maxCapacity }))
      : generateExactMagnetQueue(lvl).queue.map((m) => ({
          colorId: m.colorId,
          maxCapacity: m.maxCapacity,
        }));

  let activeTool: EditorTool = { type: 'bead', color: 'red' };
  let queueOpen = false;
  let solvableStatus: 'unchecked' | 'ok' | 'warn' = 'unchecked';

  const swatchButtons = COLOR_ORDER.map((c) => {
    const st = BEAD_COLORS[c];
    return `<button class="ed-swatch" data-ed-color="${c}" title="${st.label}" style="--sw-base:${st.base};--sw-dark:${st.dark};--sw-light:${st.light};"></button>`;
  }).join('');

  container.innerHTML = `
    <div class="screen-overlay editor-screen">
      <div class="editor-header">
        <button class="icon-btn" data-ed-action="back">← Back</button>
        <div class="editor-title">LV.${lvl.id}</div>
        <div class="editor-header-actions">
          <button class="btn gold ed-save-btn" data-ed-action="save">💾 Save</button>
          <button class="btn primary ed-play-btn" data-ed-action="apply">▶ Play</button>
        </div>
      </div>

      <div class="editor-controls">
        <div class="ed-stepper">
          <span class="ed-step-lbl">Slots</span>
          <div class="ed-step-ctrl">
            <button class="ed-step-btn" data-step="slots" data-delta="-1">−</button>
            <span class="ed-step-val" data-val="slots">${draftSlotCount}</span>
            <button class="ed-step-btn" data-step="slots" data-delta="1">+</button>
          </div>
        </div>
        <div class="ed-stepper">
          <span class="ed-step-lbl">Garage</span>
          <div class="ed-step-ctrl">
            <button class="ed-step-btn" data-step="garage" data-delta="-1">−</button>
            <span class="ed-step-val" data-val="garage">${draftGarageCols}</span>
            <button class="ed-step-btn" data-step="garage" data-delta="1">+</button>
          </div>
        </div>
        <div class="ed-stepper">
          <span class="ed-step-lbl">Size</span>
          <div class="ed-step-ctrl">
            <button class="ed-step-btn" data-step="size" data-delta="-2">−</button>
            <span class="ed-step-val" data-val="size">${draftCols}×${draftRows}</span>
            <button class="ed-step-btn" data-step="size" data-delta="2">+</button>
          </div>
        </div>
      </div>

      <div class="editor-stats" data-ed-stats="1"></div>

      <div class="editor-canvas-wrap">
        <canvas class="editor-canvas"></canvas>
      </div>

      <div class="ed-queue-bar">
        <button class="ed-queue-toggle" data-ed-action="toggle-queue"></button>
        <button class="ed-refresh-btn" data-ed-action="refresh-logic" title="Regenerate magnet logic">🔄</button>
      </div>

      <div class="editor-palette">
        <div class="ed-colors">${swatchButtons}</div>
        <div class="ed-tools">
          <button class="ed-tool-btn" data-ed-tool="erase">🧹 Erase</button>
          <button class="ed-tool-btn" data-ed-tool="crate">📦 Crate</button>
          <button class="ed-tool-btn" data-ed-tool="freeze">❄️ Freeze</button>
        </div>
        <div class="ed-actions">
          <button class="btn ed-mini-btn danger" data-ed-action="clear">🗑️ Clear</button>
          <button class="btn ed-mini-btn" data-ed-action="reset">↺ Reset</button>
          <button class="btn ed-mini-btn gold" data-ed-action="copy">📋 Copy Art</button>
        </div>
      </div>

      <div class="ed-queue-modal hidden" data-ed-qmodal="1"></div>
    </div>
  `;

  const canvasEl = container.querySelector<HTMLCanvasElement>('.editor-canvas')!;
  const statsEl = container.querySelector<HTMLElement>('[data-ed-stats]')!;
  const queueToggleEl = container.querySelector<HTMLElement>('[data-ed-action="toggle-queue"]')!;
  const queueModalEl = container.querySelector<HTMLElement>('[data-ed-qmodal]')!;
  const ctx = canvasEl.getContext('2d')!;

  let gridOriginX = 0;
  let gridOriginY = 0;
  let cellSize = 14;

  const getQueueColorTotals = (): Record<BeadColor, number> => {
    const sums = createColorRecord(0);
    for (const m of draftQueue) sums[m.colorId] += m.maxCapacity;
    return sums;
  };

  const checkParityOk = (totalsByColor: Record<BeadColor, number>): boolean => {
    const qTotals = getQueueColorTotals();
    return COLOR_ORDER.every((c) => qTotals[c] === totalsByColor[c]);
  };

  const updateQueueBarAndModal = (): void => {
    const meta = computeLevelMeta(draftGrid, draftCols, draftRows);
    const parityOk = checkParityOk(meta.totalsByColor);
    const statusText = !parityOk
      ? '<span class="ed-warn">Parity Mismatch</span>'
      : solvableStatus === 'ok'
      ? '<span class="ed-ok">✅ Solvable</span>'
      : solvableStatus === 'warn'
      ? '<span class="ed-warn">⚠️ Tight</span>'
      : '<span class="ed-ok">✓ Parity OK</span>';
    queueToggleEl.innerHTML = `🧲 Queue (${draftQueue.length}) • ${statusText} <span class="ed-q-chev">${queueOpen ? '▲' : '▼'}</span>`;

    if (!queueOpen) {
      queueModalEl.classList.add('hidden');
      return;
    }
    queueModalEl.classList.remove('hidden');

    const qTotals = getQueueColorTotals();
    const activeColors = COLOR_ORDER.filter(
      (c) => meta.totalsByColor[c] > 0 || qTotals[c] > 0
    );
    const parityHtml = activeColors
      .map((c) => {
        const st = BEAD_COLORS[c];
        const match = qTotals[c] === meta.totalsByColor[c];
        return `<span class="ed-parity-chip ${match ? 'ok' : 'bad'}">
          <i class="ed-p-dot" style="background:${st.base};"></i>
          ${qTotals[c]}/${meta.totalsByColor[c]}
        </span>`;
      })
      .join('');

    const rowsHtml =
      draftQueue.length === 0
        ? `<div class="ed-q-empty">Queue is empty. Tap 🔄 Refresh or + Add Magnet.</div>`
        : draftQueue
            .map((m, idx) => {
              const st = BEAD_COLORS[m.colorId];
              const colTag = `C${(idx % draftGarageCols) + 1}`;
              return `
                <div class="ed-q-item" data-q-idx="${idx}">
                  <span class="ed-q-col-tag">${colTag}</span>
                  <button class="ed-q-color" data-q-act="color" data-q-idx="${idx}" title="Cycle color" style="background:${st.base};border-color:${st.light};"></button>
                  <div class="ed-q-cap-wrap">
                    <button class="ed-q-btn" data-q-act="cap" data-delta="-1" data-q-idx="${idx}">−</button>
                    <span class="ed-q-cap">${m.maxCapacity}</span>
                    <button class="ed-q-btn" data-q-act="cap" data-delta="1" data-q-idx="${idx}">+</button>
                  </div>
                  <div class="ed-q-move-wrap">
                    <button class="ed-q-btn" data-q-act="up" data-q-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
                    <button class="ed-q-btn" data-q-act="down" data-q-idx="${idx}" ${idx === draftQueue.length - 1 ? 'disabled' : ''}>▼</button>
                    <button class="ed-q-btn danger" data-q-act="del" data-q-idx="${idx}">✕</button>
                  </div>
                </div>
              `;
            })
            .join('');

    queueModalEl.innerHTML = `
      <div class="ed-q-card">
        <div class="ed-q-head">
          <span>MAGNET QUEUE (${draftQueue.length})</span>
          <div class="ed-q-head-btns">
            <button class="ed-q-btn" data-q-act="refresh">🔄 Refresh</button>
            <button class="ed-q-btn danger" data-q-act="close">✕</button>
          </div>
        </div>
        <div class="ed-parity-row">${parityHtml || '<span class="ed-q-empty">No beads yet</span>'}</div>
        <div class="ed-q-list">${rowsHtml}</div>
        <div class="ed-q-foot">
          <button class="btn ed-mini-btn" data-q-act="add">+ Add Magnet</button>
          <button class="btn primary ed-mini-btn" data-q-act="close">Done</button>
        </div>
      </div>
    `;
  };

  const refreshLogic = (): void => {
    const meta = computeLevelMeta(draftGrid, draftCols, draftRows);
    if (meta.totalBeads === 0) {
      draftQueue = [];
      solvableStatus = 'warn';
      updateStats();
      updateQueueBarAndModal();
      callbacks.onToast('Add at least 1 bead to generate logic!');
      return;
    }
    const tempLevel: LevelConfig = {
      ...lvl,
      cols: draftCols,
      rows: draftRows,
      slotCount: draftSlotCount,
      garageCols: draftGarageCols,
      colorCount: meta.colorCount,
      splitSize: meta.splitSize,
      grid: draftGrid,
    };
    const gen = generateExactMagnetQueue(tempLevel);
    draftQueue = gen.queue.map((m) => ({
      colorId: m.colorId,
      maxCapacity: m.maxCapacity,
    }));
    const solvable = checkQuickSolvable(
      draftCols,
      draftRows,
      draftSlotCount,
      draftGarageCols,
      draftGrid,
      draftQueue
    );
    solvableStatus = solvable ? 'ok' : 'warn';
    updateStats();
    updateQueueBarAndModal();
    callbacks.onToast(
      solvable
        ? `Logic refreshed: ${draftQueue.length} magnets (✅ Solvable)`
        : `Logic refreshed: ${draftQueue.length} magnets (⚠️ Tight/Check slots)`
    );
  };

  const updateToolbarUI = (): void => {
    container.querySelectorAll<HTMLElement>('[data-ed-color]').forEach((el) => {
      const isMatch = activeTool.type === 'bead' && activeTool.color === el.dataset.edColor;
      el.classList.toggle('active', isMatch);
    });
    container.querySelectorAll<HTMLElement>('[data-ed-tool]').forEach((el) => {
      el.classList.toggle('active', activeTool.type === el.dataset.edTool);
    });
    const slotsVal = container.querySelector('[data-val="slots"]');
    const garageVal = container.querySelector('[data-val="garage"]');
    const sizeVal = container.querySelector('[data-val="size"]');
    if (slotsVal) slotsVal.textContent = `${draftSlotCount}`;
    if (garageVal) garageVal.textContent = `${draftGarageCols}`;
    if (sizeVal) sizeVal.textContent = `${draftCols}×${draftRows}`;
  };

  const updateStats = (): void => {
    const meta = computeLevelMeta(draftGrid, draftCols, draftRows);
    let crates = 0;
    for (let c = 0; c < draftCols; c++) {
      for (let r = 0; r < draftRows; r++) {
        if (draftGrid[c][r]?.kind === 'crate') crates++;
      }
    }
    const warn =
      meta.totalBeads === 0
        ? ' • <span class="ed-warn">Add beads</span>'
        : draftSlotCount >= meta.colorCount
        ? ' • <span class="ed-warn">Slots ≥ Colors</span>'
        : '';
    statsEl.innerHTML = `Beads: <b>${meta.totalBeads}</b> • Colors: <b>${meta.colorCount}</b> • Crates: <b>${crates}</b>${warn}`;
  };

  const drawCanvas = (): void => {
    const wrap = canvasEl.parentElement!;
    const w = Math.max(200, wrap.clientWidth);
    const h = Math.max(160, wrap.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvasEl.width !== Math.floor(w * dpr) || canvasEl.height !== Math.floor(h * dpr)) {
      canvasEl.width = Math.floor(w * dpr);
      canvasEl.height = Math.floor(h * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    cellSize = Math.floor(Math.min((w - 16) / draftCols, (h - 16) / draftRows));
    const gridW = cellSize * draftCols;
    const gridH = cellSize * draftRows;
    gridOriginX = Math.round((w - gridW) / 2);
    gridOriginY = Math.round((h - gridH) / 2);

    ctx.fillStyle = '#E8EEF2';
    ctx.strokeStyle = '#9FB3C8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(gridOriginX - 6, gridOriginY - 6, gridW + 12, gridH + 12, 10);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#CFD8DF';
    ctx.lineWidth = 0.75;
    for (let c = 0; c <= draftCols; c++) {
      const x = gridOriginX + c * cellSize;
      ctx.beginPath();
      ctx.moveTo(x, gridOriginY);
      ctx.lineTo(x, gridOriginY + gridH);
      ctx.stroke();
    }
    for (let r = 0; r <= draftRows; r++) {
      const y = gridOriginY + r * cellSize;
      ctx.beginPath();
      ctx.moveTo(gridOriginX, y);
      ctx.lineTo(gridOriginX + gridW, y);
      ctx.stroke();
    }

    const radius = Math.max(2.5, cellSize * 0.41);
    for (let c = 0; c < draftCols; c++) {
      for (let r = 0; r < draftRows; r++) {
        const cell = draftGrid[c][r];
        if (!cell) continue;
        const topIndex = draftRows - 1 - r;
        const cx = gridOriginX + (c + 0.5) * cellSize;
        const cy = gridOriginY + (topIndex + 0.5) * cellSize;

        if (cell.kind === 'crate') {
          const cs = cellSize * 0.84;
          const half = cs / 2;
          ctx.fillStyle = '#B87D4B';
          ctx.strokeStyle = '#6E4422';
          ctx.lineWidth = Math.max(1, cs * 0.1);
          ctx.beginPath();
          ctx.roundRect(cx - half, cy - half, cs, cs, Math.max(2, cs * 0.16));
          ctx.fill();
          ctx.stroke();
          const pad = cs * 0.22;
          ctx.strokeStyle = '#8C582D';
          ctx.beginPath();
          ctx.moveTo(cx - half + pad, cy - half + pad);
          ctx.lineTo(cx + half - pad, cy + half - pad);
          ctx.moveTo(cx + half - pad, cy - half + pad);
          ctx.lineTo(cx - half + pad, cy + half - pad);
          ctx.stroke();
          continue;
        }

        const style = BEAD_COLORS[cell.colorId];
        const grad = ctx.createRadialGradient(
          cx - radius * 0.32,
          cy - radius * 0.34,
          radius * 0.08,
          cx,
          cy,
          radius
        );
        grad.addColorStop(0, style.light);
        grad.addColorStop(0.55, style.base);
        grad.addColorStop(1, style.dark);
        ctx.fillStyle = grad;
        ctx.strokeStyle = 'rgba(18, 28, 40, 0.55)';
        ctx.lineWidth = Math.max(0.8, radius * 0.14);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (cell.frozen) {
          ctx.fillStyle = 'rgba(186, 230, 253, 0.52)';
          ctx.strokeStyle = '#E0F2FE';
          ctx.lineWidth = Math.max(0.8, radius * 0.18);
          ctx.beginPath();
          ctx.arc(cx, cy, radius * 1.06, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  };

  const resizeGrid = (newSize: number): void => {
    const nextCols = Math.max(12, Math.min(30, newSize));
    const nextRows = nextCols;
    if (nextCols === draftCols && nextRows === draftRows) return;
    const nextGrid: Array<Array<CellSpec | null>> = Array.from({ length: nextCols }, () =>
      Array<CellSpec | null>(nextRows).fill(null)
    );
    const offsetC = Math.floor((nextCols - draftCols) / 2);
    const offsetR = Math.floor((nextRows - draftRows) / 2);
    for (let c = 0; c < draftCols; c++) {
      for (let r = 0; r < draftRows; r++) {
        const nc = c + offsetC;
        const nr = r + offsetR;
        if (nc >= 0 && nc < nextCols && nr >= 0 && nr < nextRows && draftGrid[c][r]) {
          nextGrid[nc][nr] = { ...draftGrid[c][r]! };
        }
      }
    }
    draftCols = nextCols;
    draftRows = nextRows;
    draftGrid = nextGrid;
  };

  const applyDraftToLevel = (persist: boolean): boolean => {
    const meta = computeLevelMeta(draftGrid, draftCols, draftRows);
    if (meta.totalBeads === 0) {
      callbacks.onToast('Add at least 1 bead first!');
      return false;
    }
    lvl.cols = draftCols;
    lvl.rows = draftRows;
    lvl.slotCount = draftSlotCount;
    lvl.garageCols = draftGarageCols;
    lvl.grid = cloneGrid(draftGrid);
    lvl.colorCount = meta.colorCount;
    lvl.splitSize = meta.splitSize;
    lvl.featureTag = meta.hasCrate ? '📦 Wood Crates' : undefined;
    lvl.customQueue = draftQueue.map((m) => ({ colorId: m.colorId, maxCapacity: m.maxCapacity }));

    if (persist) {
      const store = readCustomLevelsStore();
      store[String(lvl.id)] = {
        cols: draftCols,
        rows: draftRows,
        slotCount: draftSlotCount,
        garageCols: draftGarageCols,
        grid: cloneGrid(draftGrid),
        customQueue: lvl.customQueue,
      };
      writeCustomLevelsStore(store);
    }
    return true;
  };

  let painting = false;
  let lastPaintedKey = '';

  const paintAt = (clientX: number, clientY: number): void => {
    const rect = canvasEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const col = Math.floor((x - gridOriginX) / cellSize);
    const topIdx = Math.floor((y - gridOriginY) / cellSize);
    if (col < 0 || col >= draftCols || topIdx < 0 || topIdx >= draftRows) return;
    const row = draftRows - 1 - topIdx;
    const key = `${col},${row}`;
    if (key === lastPaintedKey) return;
    lastPaintedKey = key;

    if (activeTool.type === 'erase') {
      draftGrid[col][row] = null;
    } else if (activeTool.type === 'crate') {
      draftGrid[col][row] = { kind: 'crate' };
    } else if (activeTool.type === 'freeze') {
      const existing = draftGrid[col][row];
      if (existing && existing.kind === 'bead') {
        existing.frozen = !existing.frozen;
      }
    } else {
      draftGrid[col][row] = { kind: 'bead', colorId: activeTool.color, frozen: false };
    }

    solvableStatus = 'unchecked';
    updateStats();
    updateQueueBarAndModal();
    drawCanvas();
  };

  canvasEl.addEventListener('pointerdown', (e) => {
    painting = true;
    lastPaintedKey = '';
    canvasEl.setPointerCapture(e.pointerId);
    paintAt(e.clientX, e.clientY);
  });
  canvasEl.addEventListener('pointermove', (e) => {
    if (!painting) return;
    paintAt(e.clientX, e.clientY);
  });
  const stopPaint = () => {
    painting = false;
    lastPaintedKey = '';
  };
  canvasEl.addEventListener('pointerup', stopPaint);
  canvasEl.addEventListener('pointercancel', stopPaint);

  container.querySelectorAll<HTMLElement>('[data-ed-color]').forEach((el) => {
    el.addEventListener('click', () => {
      const color = el.dataset.edColor as BeadColor;
      activeTool = { type: 'bead', color };
      updateToolbarUI();
    });
  });

  container.querySelectorAll<HTMLElement>('[data-ed-tool]').forEach((el) => {
    el.addEventListener('click', () => {
      const tool = el.dataset.edTool as 'erase' | 'crate' | 'freeze';
      activeTool = { type: tool };
      updateToolbarUI();
    });
  });

  container.querySelectorAll<HTMLElement>('[data-step]').forEach((el) => {
    el.addEventListener('click', () => {
      const kind = el.dataset.step;
      const delta = Number(el.dataset.delta || 0);
      if (kind === 'slots') {
        draftSlotCount = Math.max(1, Math.min(6, draftSlotCount + delta));
      } else if (kind === 'garage') {
        draftGarageCols = Math.max(2, Math.min(6, draftGarageCols + delta));
      } else if (kind === 'size') {
        resizeGrid(draftCols + delta);
      }
      solvableStatus = 'unchecked';
      updateToolbarUI();
      updateStats();
      updateQueueBarAndModal();
      drawCanvas();
    });
  });

  queueToggleEl.addEventListener('click', () => {
    queueOpen = !queueOpen;
    updateQueueBarAndModal();
  });

  container.querySelector('[data-ed-action="refresh-logic"]')?.addEventListener('click', () => {
    refreshLogic();
  });

  queueModalEl.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-q-act]');
    if (!target) {
      if (e.target === queueModalEl) {
        queueOpen = false;
        updateQueueBarAndModal();
      }
      return;
    }
    const act = target.dataset.qAct;
    const idx = Number(target.dataset.qIdx ?? -1);

    if (act === 'close') {
      queueOpen = false;
      updateQueueBarAndModal();
      return;
    }
    if (act === 'refresh') {
      refreshLogic();
      return;
    }
    if (act === 'add') {
      const meta = computeLevelMeta(draftGrid, draftCols, draftRows);
      const firstActive = COLOR_ORDER.find((c) => meta.totalsByColor[c] > 0) ?? 'red';
      draftQueue.push({ colorId: firstActive, maxCapacity: 10 });
      solvableStatus = 'unchecked';
      updateQueueBarAndModal();
      return;
    }
    if (idx < 0 || idx >= draftQueue.length) return;

    if (act === 'color') {
      const curIdx = COLOR_ORDER.indexOf(draftQueue[idx].colorId);
      draftQueue[idx].colorId = COLOR_ORDER[(curIdx + 1) % COLOR_ORDER.length];
    } else if (act === 'cap') {
      const delta = Number(target.dataset.delta || 0);
      draftQueue[idx].maxCapacity = Math.max(1, draftQueue[idx].maxCapacity + delta);
    } else if (act === 'up' && idx > 0) {
      const tmp = draftQueue[idx - 1];
      draftQueue[idx - 1] = draftQueue[idx];
      draftQueue[idx] = tmp;
    } else if (act === 'down' && idx < draftQueue.length - 1) {
      const tmp = draftQueue[idx + 1];
      draftQueue[idx + 1] = draftQueue[idx];
      draftQueue[idx] = tmp;
    } else if (act === 'del') {
      draftQueue.splice(idx, 1);
    }
    solvableStatus = 'unchecked';
    updateQueueBarAndModal();
  });

  container.querySelector('[data-ed-action="clear"]')?.addEventListener('click', () => {
    draftGrid = Array.from({ length: draftCols }, () =>
      Array<CellSpec | null>(draftRows).fill(null)
    );
    draftQueue = [];
    solvableStatus = 'unchecked';
    updateStats();
    updateQueueBarAndModal();
    drawCanvas();
  });

  container.querySelector('[data-ed-action="reset"]')?.addEventListener('click', () => {
    const orig = ORIGINALS.get(levelIndex);
    if (!orig) return;
    draftCols = orig.cols;
    draftRows = orig.rows;
    draftSlotCount = orig.slotCount;
    draftGarageCols = orig.garageCols;
    draftGrid = cloneGrid(orig.grid);
    lvl.cols = orig.cols;
    lvl.rows = orig.rows;
    lvl.slotCount = orig.slotCount;
    lvl.garageCols = orig.garageCols;
    lvl.grid = cloneGrid(orig.grid);
    lvl.customQueue = undefined;
    clearSavedCustomLevel(lvl.id);
    draftQueue = generateExactMagnetQueue(lvl).queue.map((m) => ({
      colorId: m.colorId,
      maxCapacity: m.maxCapacity,
    }));
    solvableStatus = 'unchecked';
    updateToolbarUI();
    updateStats();
    updateQueueBarAndModal();
    drawCanvas();
    callbacks.onToast('Level restored to original');
  });

  container.querySelector('[data-ed-action="copy"]')?.addEventListener('click', () => {
    const lines: string[] = [];
    for (let r = draftRows - 1; r >= 0; r--) {
      let rowStr = '';
      for (let c = 0; c < draftCols; c++) {
        const cell = draftGrid[c][r];
        if (!cell) rowStr += '.';
        else if (cell.kind === 'crate') rowStr += 'X';
        else rowStr += COLOR_TO_CHAR[cell.colorId];
      }
      lines.push(`  '${rowStr}',`);
    }
    const snippet = `// ${draftCols}x${draftRows} | slotCount: ${draftSlotCount}, garageCols: ${draftGarageCols}\n[\n${lines.join('\n')}\n]`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(snippet).then(
        () => callbacks.onToast('ASCII art copied to clipboard!'),
        () => callbacks.onToast('Copy failed (clipboard blocked)')
      );
    } else {
      callbacks.onToast('Clipboard unavailable');
    }
  });

  container.querySelector('[data-ed-action="back"]')?.addEventListener('click', () => {
    callbacks.onBack();
  });

  container.querySelector('[data-ed-action="save"]')?.addEventListener('click', () => {
    if (applyDraftToLevel(true)) {
      callbacks.onToast(`Level ${lvl.id} saved!`);
    }
  });

  container.querySelector('[data-ed-action="apply"]')?.addEventListener('click', () => {
    if (applyDraftToLevel(false)) {
      callbacks.onApply();
    }
  });

  updateToolbarUI();
  updateStats();
  updateQueueBarAndModal();
  requestAnimationFrame(() => drawCanvas());
}
