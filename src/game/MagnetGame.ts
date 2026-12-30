import { LEVELS, generateExactMagnetQueue } from '../config/levels';
import { BEAD_COLORS, createColorRecord, type BeadColor } from '../config/palette';
import { Renderer, type LayoutMetrics, type Rect } from './Renderer';
import { SoundFX } from './SoundFX';
import type {
  Bead,
  FlyingBead,
  GameSnapshot,
  GameStatus,
  LevelConfig,
  MagnetData,
  Sparkle,
} from './types';

export class MagnetGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly renderer = new Renderer();
  public readonly sound = new SoundFX();
  private readonly onSnapshot: (snap: GameSnapshot) => void;

  private layout!: LayoutMetrics;
  private levelIndex = 0;
  private level!: LevelConfig;
  private grid: Array<Array<Bead | null>> = [];
  private activeSlots: Array<MagnetData | null> = [null, null, null, null];
  private sweepingMagnets: MagnetData[] = [];
  private completingMagnets: MagnetData[] = [];
  private queueColumns: MagnetData[][] = [];
  private flyingBeads: FlyingBead[] = [];
  private sparkles: Sparkle[] = [];

  private totalsByColor: Record<BeadColor, number> = createColorRecord(0);
  private collectedByColor: Record<BeadColor, number> = createColorRecord(0);

  private score = 0;
  private status: GameStatus = 'playing';
  private devMode = false;
  private pulledByMagnet = new Map<number, number>();
  private visitedByMagnet = new Map<number, Set<number>>();
  private partialFirstPass = new Set<number>();
  private waveRunning = false;
  private pulseTime = 0;
  private colShiftAnim: number[] = [];
  private tutorialHighlightCol: number | null = null;
  private seenTutorialIds = new Set<string>();

  private rafId = 0;
  private lastTime = performance.now();

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snap: GameSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D context');
    this.ctx = ctx;
    this.onSnapshot = onSnapshot;

    this.loadLevel(0);
    this.bindInput();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public loadLevel(index: number): void {
    this.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.level = LEVELS[this.levelIndex];

    this.grid = Array.from({ length: this.level.cols }, () =>
      Array<Bead | null>(this.level.rows).fill(null)
    );

    let nextBeadId = 1;
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        const spec = this.level.grid[c][r];
        if (spec) {
          this.grid[c][r] = {
            id: nextBeadId++,
            kind: spec.kind,
            colorId: spec.kind === 'bead' ? spec.colorId : null,
            frozen: spec.kind === 'bead' ? Boolean(spec.frozen) : false,
            col: c,
            row: r,
            visualY: r,
            vy: 0,
          };
        }
      }
    }

    const gCols = this.level.garageCols;
    this.queueColumns = Array.from({ length: gCols }, () => []);

    if (this.level.customQueue && this.level.customQueue.length > 0) {
      const totals = createColorRecord(0);
      for (let c = 0; c < this.level.cols; c++) {
        for (let r = 0; r < this.level.rows; r++) {
          const cell = this.level.grid[c][r];
          if (cell && cell.kind === 'bead') totals[cell.colorId] += 1;
        }
      }
      this.totalsByColor = totals;
      this.level.customQueue.forEach((spec, i) => {
        const m: MagnetData = {
          id: i + 1,
          colorId: spec.colorId,
          maxCapacity: Math.max(1, spec.maxCapacity),
          currentCount: 0,
          state: 'queued',
          slotIndex: null,
          railCol: 0,
          direction: 1,
          recoil: 0,
          flashMs: 0,
          completeProgress: 0,
        };
        this.queueColumns[i % gCols].push(m);
      });
    } else {
      const gen = generateExactMagnetQueue(this.level);
      gen.queue.forEach((m, i) => {
        this.queueColumns[i % gCols].push(m);
      });
      this.totalsByColor = gen.totalsByColor;
    }
    this.collectedByColor = createColorRecord(0);

    this.activeSlots = Array<MagnetData | null>(this.level.slotCount).fill(null);
    this.sweepingMagnets = [];
    this.completingMagnets = [];
    this.flyingBeads = [];
    this.sparkles = [];
    this.pulledByMagnet.clear();
    this.visitedByMagnet.clear();
    this.partialFirstPass.clear();
    this.waveRunning = false;
    this.colShiftAnim = Array<number>(gCols).fill(0);
    this.status = 'playing';
    if (index === 0) this.score = 0;

    if (this.level.tutorialId && !this.seenTutorialIds.has(this.level.tutorialId)) {
      const exposed = this.getExposedBottomColors();
      const crateAdjColors = this.getExposedCrateAdjacentColors();
      let suggested = 0;
      let foundCrateAdj = false;
      for (let c = 0; c < gCols; c++) {
        const topMag = this.queueColumns[c]?.[0];
        if (topMag && crateAdjColors.has(topMag.colorId)) {
          suggested = c;
          foundCrateAdj = true;
          break;
        }
      }
      if (!foundCrateAdj) {
        for (let c = 0; c < gCols; c++) {
          const topMag = this.queueColumns[c]?.[0];
          if (topMag && exposed.has(topMag.colorId)) {
            suggested = c;
            break;
          }
        }
      }
      this.tutorialHighlightCol = suggested;
    } else {
      this.tutorialHighlightCol = null;
    }

    this.handleResize();
    this.emitSnapshot();
  }

  public retryLevel(): void {
    this.loadLevel(this.levelIndex);
  }

  public nextLevel(): void {
    this.loadLevel(this.levelIndex + 1);
  }

  public setPaused(paused: boolean): void {
    if (this.status === 'won' || this.status === 'lost') return;
    this.status = paused ? 'paused' : 'playing';
    this.emitSnapshot();
  }

  public toggleMute(): void {
    this.sound.muted = !this.sound.muted;
    this.emitSnapshot();
  }

  public setMuted(muted: boolean): void {
    this.sound.muted = muted;
    this.emitSnapshot();
  }

  public setVolume(vol: number): void {
    this.sound.volume = Math.max(0, Math.min(1, vol));
    this.emitSnapshot();
  }

  public toggleDevMode(): void {
    this.devMode = !this.devMode;
    this.emitSnapshot();
  }

  public setDevMode(enabled: boolean): void {
    this.devMode = enabled;
    this.emitSnapshot();
  }

  public setSeenTutorials(ids: string[]): void {
    this.seenTutorialIds = new Set(ids);
  }

  private getExposedCrateAdjacentColors(): Set<BeadColor> {
    const set = new Set<BeadColor>();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let c = 0; c < this.level.cols; c++) {
      const b = this.getLowestBeadInColumn(c);
      if (!b || b.kind !== 'bead' || b.colorId === null) continue;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = b.row + dr;
        if (nc >= 0 && nc < this.level.cols && nr >= 0 && nr < this.level.rows) {
          if (this.grid[nc][nr]?.kind === 'crate') {
            set.add(b.colorId);
            break;
          }
        }
      }
    }
    return set;
  }

  private getRemainingBeadCount(): number {
    let count = 0;
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        const b = this.grid[c][r];
        if (b && b.kind === 'bead') count += 1;
      }
    }
    return count;
  }

  private getLowestBeadInColumn(col: number): Bead | null {
    for (let r = 0; r < this.level.rows; r++) {
      const b = this.grid[col][r];
      if (b) return b;
    }
    return null;
  }

  private getExposedBottomColors(): Set<BeadColor> {
    const set = new Set<BeadColor>();
    for (let c = 0; c < this.level.cols; c++) {
      const b = this.getLowestBeadInColumn(c);
      if (b && b.kind === 'bead' && b.colorId !== null) set.add(b.colorId);
    }
    return set;
  }

  private collapseEmptyBottomRows(): void {
    while (true) {
      let bottomEmpty = true;
      let anyBeadAbove = false;
      for (let c = 0; c < this.level.cols; c++) {
        if (this.grid[c][0] !== null) {
          bottomEmpty = false;
          break;
        }
        for (let r = 1; r < this.level.rows; r++) {
          if (this.grid[c][r] !== null) {
            anyBeadAbove = true;
            break;
          }
        }
      }
      if (!bottomEmpty || !anyBeadAbove) break;

      for (let c = 0; c < this.level.cols; c++) {
        for (let r = 0; r < this.level.rows - 1; r++) {
          const above = this.grid[c][r + 1];
          this.grid[c][r] = above;
          if (above) {
            above.row = r;
          }
        }
        this.grid[c][this.level.rows - 1] = null;
      }
    }
  }

  private bindInput(): void {
    const hitRect = (x: number, y: number, r: Rect) =>
      x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (hitRect(x, y, this.layout.pauseRect)) {
        this.setPaused(this.status !== 'paused');
        return;
      }

      if (hitRect(x, y, this.layout.devRect)) {
        this.toggleDevMode();
        return;
      }

      if (this.status !== 'playing') return;

      // 1. Tap on upper row of Garage (only top row is selectable, paused during wave)
      for (let col = 0; col < this.layout.queueTopRects.length; col++) {
        if (hitRect(x, y, this.layout.queueTopRects[col])) {
          if (this.queueColumns[col] && this.queueColumns[col].length > 0) {
            this.tryDeployFromColumn(col);
          }
          return;
        }
      }
    });
  }

  private getActiveColumnBounds(): { minCol: number; maxCol: number } {
    let minCol = this.level.cols;
    let maxCol = -1;
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        if (this.grid[c][r] !== null) {
          if (c < minCol) minCol = c;
          if (c > maxCol) maxCol = c;
          break;
        }
      }
    }
    if (maxCol === -1) return { minCol: 0, maxCol: this.level.cols - 1 };
    return { minCol, maxCol };
  }

  private getTotalQueuedCount(): number {
    let total = 0;
    for (const col of this.queueColumns) total += col.length;
    return total;
  }

  private autoFillSingleRemainingIfReady(): void {
    if (this.waveRunning || this.getTotalQueuedCount() !== 1) return;
    const emptySlotIdx = this.activeSlots.findIndex((s) => s === null);
    if (emptySlotIdx === -1) return;

    for (let c = 0; c < this.queueColumns.length; c++) {
      if (this.queueColumns[c].length === 1) {
        const mag = this.queueColumns[c].shift()!;
        mag.slotIndex = emptySlotIdx;
        mag.state = 'parked';
        this.activeSlots[emptySlotIdx] = mag;
        this.colShiftAnim[c] = 1;
        this.sound.playDeploy();
        this.startWaveTurn();
        this.emitSnapshot();
        return;
      }
    }
  }

  private consolidateEndGameQueue(): void {
    const remainingColors = new Set<BeadColor>();
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        const b = this.grid[c][r];
        if (b && b.kind === 'bead' && b.colorId) remainingColors.add(b.colorId);
      }
    }
    const freeSlots = this.activeSlots.filter((s) => s === null).length;
    if (remainingColors.size > 2 || freeSlots < remainingColors.size) return;

    const firstByColor = new Map<BeadColor, MagnetData>();
    const gCols = this.level.garageCols;
    const maxLen = Math.max(...this.queueColumns.map((col) => col.length), 0);
    for (let row = 0; row < maxLen; row++) {
      for (let col = 0; col < gCols; col++) {
        const qm = this.queueColumns[col][row];
        if (!qm) continue;
        const existing = firstByColor.get(qm.colorId);
        if (existing) {
          existing.maxCapacity += qm.maxCapacity;
          this.queueColumns[col].splice(row, 1);
          col--;
        } else {
          firstByColor.set(qm.colorId, qm);
        }
      }
    }
  }

  private tryDeployFromColumn(col: number): void {
    if (this.waveRunning) return;
    const emptySlotIdx = this.activeSlots.findIndex((s) => s === null);
    if (emptySlotIdx === -1) return;

    const mag = this.queueColumns[col]?.shift();
    if (!mag) return;

    this.tutorialHighlightCol = null;
    mag.slotIndex = emptySlotIdx;
    mag.state = 'parked';
    this.activeSlots[emptySlotIdx] = mag;
    this.colShiftAnim[col] = 1;
    this.sound.playDeploy();

    this.consolidateEndGameQueue();

    const allFilled = this.activeSlots.every((s) => s !== null);
    const queuedLeft = this.getTotalQueuedCount();
    if (allFilled || queuedLeft === 0) {
      this.startWaveTurn();
    } else if (queuedLeft === 1) {
      this.autoFillSingleRemainingIfReady();
    }
    this.emitSnapshot();
  }

  private startWaveTurn(subset?: MagnetData[]): void {
    const magnets =
      subset ?? this.activeSlots.filter((s): s is MagnetData => s !== null);
    if (magnets.length === 0) return;

    this.waveRunning = true;
    const { minCol, maxCol } = this.getActiveColumnBounds();
    const k = magnets.length;
    for (let i = 0; i < k; i++) {
      const m = magnets[i];
      m.state = 'sweeping';
      if (k === 1) {
        m.railCol = minCol;
        m.direction = 1;
      } else {
        m.railCol = minCol + (i / (k - 1)) * (maxCol - minCol);
        m.direction = i === k - 1 ? -1 : 1;
      }
      if (minCol < maxCol && m.railCol > minCol && m.railCol < maxCol) {
        this.partialFirstPass.add(m.id);
      } else {
        this.partialFirstPass.delete(m.id);
      }
      this.pulledByMagnet.set(m.id, 0);
      this.visitedByMagnet.set(m.id, new Set<number>());
      if (!this.sweepingMagnets.includes(m)) {
        this.sweepingMagnets.push(m);
      }
    }
  }

  private handleResize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.layout = this.renderer.computeLayout(
      w,
      h,
      this.level.cols,
      this.level.rows,
      this.level.slotCount,
      this.level.garageCols
    );
  };

  private loop = (now: number): void => {
    const dtMs = Math.min(34, Math.max(1, now - this.lastTime));
    this.lastTime = now;

    if (this.status === 'playing') {
      this.update(dtMs);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderer.render(this.ctx, this.layout, {
      levelId: this.level.id,
      score: this.score,
      cols: this.level.cols,
      rows: this.level.rows,
      grid: this.grid,
      activeSlots: this.activeSlots,
      sweepingMagnets: this.sweepingMagnets,
      activeColBounds: this.getActiveColumnBounds(),
      completingMagnets: this.completingMagnets,
      queueColumns: this.queueColumns,
      flyingBeads: this.flyingBeads,
      sparkles: this.sparkles,
      totalsByColor: this.totalsByColor,
      collectedByColor: this.collectedByColor,
      exposedBottomColors: this.getExposedBottomColors(),
      pulseTime: this.pulseTime,
      devMode: this.devMode,
      colShiftAnim: this.colShiftAnim,
      tutorialHighlightCol: this.tutorialHighlightCol,
      highlightCrates: this.tutorialHighlightCol !== null && this.level.tutorialId === 'crate',
    });

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dtMs: number): void {
    const dtSec = dtMs / 1000;
    this.pulseTime += dtSec;
    for (let c = 0; c < this.level.garageCols; c++) {
      if (this.colShiftAnim[c] > 0) {
        this.colShiftAnim[c] = Math.max(0, this.colShiftAnim[c] - dtSec * 5.0);
      }
    }

    // 1. Update Gravity Drops on Grid Beads (whole-row drops, no wobble)
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        const b = this.grid[c][r];
        if (!b) continue;
        if (b.visualY > b.row) {
          b.vy += 45 * dtSec;
          b.visualY = Math.max(b.row, b.visualY - b.vy * dtSec);
          if (b.visualY === b.row) {
            b.vy = 0;
          }
        }
      }
    }

    // 2. Update Active Sweeping Magnets simultaneously within [minCol, maxCol]
    if (this.sweepingMagnets.length > 0) {
      const { minCol, maxCol } = this.getActiveColumnBounds();
      const sweepSpeedColsPerSec = Math.max(16, this.level.cols * 1.35);

      for (let idx = this.sweepingMagnets.length - 1; idx >= 0; idx--) {
        const m = this.sweepingMagnets[idx];
        if (m.recoil > 0) m.recoil = Math.max(0, m.recoil - dtSec * 7);

        if (minCol === maxCol) {
          m.railCol = minCol;
          this.processColumnAtMagnet(m, minCol, false);
          if (m.currentCount >= m.maxCapacity) {
            this.completeMagnet(m);
          } else {
            this.evaluateEndOfPass(m);
          }
          continue;
        }

        const prevCol = m.railCol;
        m.railCol += m.direction * sweepSpeedColsPerSec * dtSec;
        const visited = this.visitedByMagnet.get(m.id) ?? new Set<number>();
        this.visitedByMagnet.set(m.id, visited);

        const stepStart = Math.max(minCol, Math.min(maxCol, Math.round(prevCol)));
        const stepEnd = Math.max(minCol, Math.min(maxCol, Math.round(m.railCol)));
        for (let c = stepStart; m.direction === 1 ? c <= stepEnd : c >= stepEnd; c += m.direction) {
          if (!visited.has(c)) {
            visited.add(c);
            this.processColumnAtMagnet(m, c, false);
            if (m.currentCount >= m.maxCapacity) break;
          }
        }

        // Chaotic early ejection within active [minCol, maxCol] bounds
        if (m.currentCount < m.maxCapacity) {
          for (let ahead = 1; ahead <= 4; ahead++) {
            const lookCol = stepEnd + m.direction * ahead;
            if (lookCol < minCol || lookCol > maxCol) break;
            if (!visited.has(lookCol) && Math.random() < 0.28) {
              visited.add(lookCol);
              this.processColumnAtMagnet(m, lookCol, true);
              if (m.currentCount >= m.maxCapacity) break;
            }
          }
        }

        if (m.currentCount >= m.maxCapacity) {
          this.completeMagnet(m);
        } else if (
          (m.direction === 1 && m.railCol >= maxCol) ||
          (m.direction === -1 && m.railCol <= minCol)
        ) {
          m.railCol = m.direction === 1 ? maxCol : minCol;
          this.evaluateEndOfPass(m);
        }
      }
    }

    // 3. Update Flying Beads (curved Bezier arc into horseshoe magnet)
    for (let i = this.flyingBeads.length - 1; i >= 0; i--) {
      const fb = this.flyingBeads[i];
      fb.t += dtSec;
      if (fb.t >= fb.duration) {
        this.flyingBeads.splice(i, 1);
      }
    }

    // 4. Update Completing Magnets (flash & zip away)
    for (let i = this.completingMagnets.length - 1; i >= 0; i--) {
      const cm = this.completingMagnets[i];
      if (cm.flashMs > 0) cm.flashMs = Math.max(0, cm.flashMs - dtMs);
      cm.completeProgress += dtSec * 2.4;
      if (cm.completeProgress >= 1) {
        this.completingMagnets.splice(i, 1);
      }
    }

    // 5. Update Sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.life -= dtSec;
      if (sp.life <= 0) {
        this.sparkles.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dtSec;
      sp.y += sp.vy * dtSec;
    }

    // 6. Check Wave Continuation, End-of-Wave, Auto-Fill Single Remaining, or Win/Loss
    if (this.waveRunning && this.sweepingMagnets.length === 0 && this.flyingBeads.length === 0) {
      if (this.status === 'playing') {
        if (this.getRemainingBeadCount() === 0) {
          this.waveRunning = false;
          this.status = 'won';
          this.sound.playWin();
          this.emitSnapshot();
        } else {
          const exposed = this.getExposedBottomColors();
          const ready = this.activeSlots.filter(
            (s): s is MagnetData => s !== null && s.state === 'parked' && exposed.has(s.colorId)
          );
          if (ready.length > 0) {
            this.startWaveTurn(ready);
          } else {
            this.waveRunning = false;
            if (
              this.getTotalQueuedCount() === 1 &&
              this.activeSlots.some((s) => s === null)
            ) {
              this.autoFillSingleRemainingIfReady();
            } else {
              this.checkWinOrLoss();
            }
          }
        }
      }
    }
  }

  private spawnSparkles(x: number, y: number, color: string, count = 5): void {
    for (let s = 0; s < count; s++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 55;
      this.sparkles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        radius: 2 + Math.random() * 2,
        life: 0.25,
        maxLife: 0.25,
      });
    }
  }

  private processColumnAtMagnet(m: MagnetData, col: number, isEarlyEject = false): void {
    if (m.currentCount >= m.maxCapacity) return;
    const targetBead = this.getLowestBeadInColumn(col);
    if (!targetBead || targetBead.kind !== 'bead' || targetBead.colorId !== m.colorId) return;

    const start = this.renderer.getCellCenter(
      this.layout,
      col,
      targetBead.visualY,
      this.level.rows
    );

    // Frozen beads crack on the first matching hit and are pulled on the next pass
    if (targetBead.frozen) {
      targetBead.frozen = false;
      this.pulledByMagnet.set(m.id, (this.pulledByMagnet.get(m.id) ?? 0) + 1);
      m.recoil = 0.6;
      this.sound.playCrack();
      this.spawnSparkles(start.x, start.y, '#BAE6FD', 6);
      return;
    }

    // Pop lowest remaining bead in this column without collapsing column individually
    this.grid[col][targetBead.row] = null;
    m.currentCount += 1;
    const passCount = (this.pulledByMagnet.get(m.id) ?? 0) + 1;
    this.pulledByMagnet.set(m.id, passCount);
    this.collectedByColor[m.colorId] += 1;
    this.score += 10 + passCount * 2;
    m.recoil = 1;
    this.sound.playClink(passCount);

    // Spawn curved Bezier flying bead into the horseshoe magnet
    const target = this.renderer.getRailMagnetPos(this.layout, m.railCol);
    this.flyingBeads.push({
      colorId: targetBead.colorId,
      startX: start.x,
      startY: start.y,
      ctrlX: (start.x + target.x) * 0.5 + m.direction * (14 + Math.random() * 14),
      ctrlY: Math.min(start.y, target.y) - (16 + Math.random() * 20),
      targetX: target.x,
      targetY: target.y - 6,
      t: 0,
      duration: isEarlyEject ? 0.14 + Math.random() * 0.2 : 0.14 + Math.random() * 0.08,
      magnetId: m.id,
    });

    this.spawnSparkles(start.x, start.y, BEAD_COLORS[targetBead.colorId].light, 5);

    // Shatter any orthogonally adjacent wooden crates
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = targetBead.row + dr;
      if (nc >= 0 && nc < this.level.cols && nr >= 0 && nr < this.level.rows) {
        const nb = this.grid[nc][nr];
        if (nb && nb.kind === 'crate') {
          this.grid[nc][nr] = null;
          this.sound.playCrack();
          this.score += 25;
          const cp = this.renderer.getCellCenter(this.layout, nc, nb.visualY, this.level.rows);
          this.spawnSparkles(cp.x, cp.y, '#D4A373', 7);
        }
      }
    }

    // Drop the entire picture by 1 row only if the entire bottom row is now empty
    this.collapseEmptyBottomRows();
  }

  private evaluateEndOfPass(m: MagnetData): void {
    if (m.currentCount >= m.maxCapacity) {
      this.completeMagnet(m);
      return;
    }

    const pulled = this.pulledByMagnet.get(m.id) ?? 0;
    if (pulled > 0 || this.partialFirstPass.has(m.id)) {
      this.partialFirstPass.delete(m.id);
      m.direction = m.direction === 1 ? -1 : 1;
      this.pulledByMagnet.set(m.id, 0);
      this.visitedByMagnet.get(m.id)?.clear();
    } else {
      m.state = 'parked';
      const idx = this.sweepingMagnets.indexOf(m);
      if (idx !== -1) this.sweepingMagnets.splice(idx, 1);
      this.emitSnapshot();
    }
  }

  private completeMagnet(m: MagnetData): void {
    m.state = 'completing';
    m.flashMs = 110;
    m.completeProgress = 0;
    if (m.slotIndex !== null) {
      this.activeSlots[m.slotIndex] = null;
      m.slotIndex = null;
    }
    const idx = this.sweepingMagnets.indexOf(m);
    if (idx !== -1) this.sweepingMagnets.splice(idx, 1);
    this.pulledByMagnet.delete(m.id);
    this.visitedByMagnet.delete(m.id);
    this.partialFirstPass.delete(m.id);
    this.completingMagnets.push(m);
    this.sound.playComplete();

    this.consolidateEndGameQueue();
    this.emitSnapshot();
  }

  private checkWinOrLoss(): void {
    if (this.status !== 'playing') return;

    if (this.getRemainingBeadCount() === 0) {
      this.status = 'won';
      this.sound.playWin();
      this.emitSnapshot();
      return;
    }

    const allSlotsOccupied = this.activeSlots.every((s) => s !== null);
    if (allSlotsOccupied) {
      const exposed = this.getExposedBottomColors();
      const anyMatch = this.activeSlots.some((s) => s !== null && exposed.has(s.colorId));
      if (!anyMatch) {
        this.status = 'lost';
        this.sound.playLoss();
        this.emitSnapshot();
      }
    }
  }

  private emitSnapshot(): void {
    this.onSnapshot({
      levelId: this.level.id,
      totalLevels: LEVELS.length,
      levelName: this.level.name,
      difficulty: this.level.difficulty,
      featureTag: this.level.featureTag,
      tutorialId: this.level.tutorialId,
      tutorialTitle: this.level.tutorialTitle,
      tutorialHint: this.level.tutorialHint,
      score: this.score,
      status: this.status,
      remainingBeads: this.getRemainingBeadCount(),
      muted: this.sound.muted,
      devMode: this.devMode,
    });
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }
}
