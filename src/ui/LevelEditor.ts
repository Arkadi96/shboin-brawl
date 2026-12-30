import { LEVELS } from '../config/levels';
import { BEAD_COLORS, COLOR_ORDER, type BeadColor } from '../config/palette';
import type { CellSpec } from '../game/types';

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

  if (!ORIGINALS.has(levelIndex)) {
    ORIGINALS.set(levelIndex, {
      cols: lvl.cols,
      rows: lvl.rows,
      slotCount: lvl.slotCount,
      garageCols: lvl.garageCols,
      grid: cloneGrid(lvl.grid),
    });
  }

  let draftCols = lvl.cols;
  let draftRows = lvl.rows;
  let draftSlotCount = lvl.slotCount;
  let draftGarageCols = lvl.garageCols;
  let draftGrid = cloneGrid(lvl.grid);
  let activeTool: EditorTool = { type: 'bead', color: 'red' };

  const swatchButtons = COLOR_ORDER.map((c) => {
    const st = BEAD_COLORS[c];
    return `<button class="ed-swatch" data-ed-color="${c}" title="${st.label}" style="--sw-base:${st.base};--sw-dark:${st.dark};--sw-light:${st.light};"></button>`;
  }).join('');

  container.innerHTML = `
    <div class="screen-overlay editor-screen">
      <div class="editor-header">
        <button class="icon-btn" data-ed-action="back">← Back</button>
        <div class="editor-title">EDIT LV.${lvl.id}</div>
        <button class="btn primary ed-play-btn" data-ed-action="apply">▶ Play</button>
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
    </div>
  `;

  const canvasEl = container.querySelector<HTMLCanvasElement>('.editor-canvas')!;
  const statsEl = container.querySelector<HTMLElement>('[data-ed-stats]')!;
  const ctx = canvasEl.getContext('2d')!;

  let gridOriginX = 0;
  let gridOriginY = 0;
  let cellSize = 14;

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
    let beads = 0;
    let crates = 0;
    const colors = new Set<BeadColor>();
    for (let c = 0; c < draftCols; c++) {
      for (let r = 0; r < draftRows; r++) {
        const cell = draftGrid[c][r];
        if (!cell) continue;
        if (cell.kind === 'crate') crates++;
        else {
          beads++;
          colors.add(cell.colorId);
        }
      }
    }
    const warn =
      beads === 0
        ? ' • <span class="ed-warn">Add beads</span>'
        : draftSlotCount >= colors.size
        ? ' • <span class="ed-warn">Slots ≥ Colors</span>'
        : '';
    statsEl.innerHTML = `Beads: <b>${beads}</b> • Colors: <b>${colors.size}</b> • Crates: <b>${crates}</b>${warn}`;
  };

  const drawCanvas = (): void => {
    const wrap = canvasEl.parentElement!;
    const w = Math.max(200, wrap.clientWidth);
    const h = Math.max(200, wrap.clientHeight);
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

    // Recessed board tray
    ctx.fillStyle = '#E8EEF2';
    ctx.strokeStyle = '#9FB3C8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(gridOriginX - 6, gridOriginY - 6, gridW + 12, gridH + 12, 10);
    ctx.fill();
    ctx.stroke();

    // Grid lines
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

    // Cells (row = 0 is bottom)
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

    updateStats();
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
      updateToolbarUI();
      updateStats();
      drawCanvas();
    });
  });

  container.querySelector('[data-ed-action="clear"]')?.addEventListener('click', () => {
    draftGrid = Array.from({ length: draftCols }, () =>
      Array<CellSpec | null>(draftRows).fill(null)
    );
    updateStats();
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
    updateToolbarUI();
    updateStats();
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

  container.querySelector('[data-ed-action="apply"]')?.addEventListener('click', () => {
    let totalBeads = 0;
    let hasCrate = false;
    const seenColors = new Set<BeadColor>();
    for (let c = 0; c < draftCols; c++) {
      for (let r = 0; r < draftRows; r++) {
        const cell = draftGrid[c][r];
        if (!cell) continue;
        if (cell.kind === 'crate') hasCrate = true;
        else {
          totalBeads++;
          seenColors.add(cell.colorId);
        }
      }
    }
    if (totalBeads === 0) {
      callbacks.onToast('Add at least 1 bead first!');
      return;
    }
    lvl.cols = draftCols;
    lvl.rows = draftRows;
    lvl.slotCount = draftSlotCount;
    lvl.garageCols = draftGarageCols;
    lvl.grid = cloneGrid(draftGrid);
    lvl.colorCount = seenColors.size;
    lvl.splitSize = Math.max(
      10,
      Math.min(28, Math.round(totalBeads / (Math.max(1, seenColors.size) * 2.1)))
    );
    lvl.featureTag = hasCrate ? '📦 Wood Crates' : undefined;
    callbacks.onApply();
  });

  updateToolbarUI();
  updateStats();
  requestAnimationFrame(() => drawCanvas());
}
