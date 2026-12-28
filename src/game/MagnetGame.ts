import { LEVELS, generateExactMagnetQueue } from '../config/levels';
import { BEAD_COLORS, type BeadColor } from '../config/palette';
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
  private sweepingMagnet: MagnetData | null = null;
  private completingMagnets: MagnetData[] = [];
  private queue: MagnetData[] = [];
  private flyingBeads: FlyingBead[] = [];
  private sparkles: Sparkle[] = [];

  private totalsByColor: Record<BeadColor, number> = {
    red: 0,
    blue: 0,
    yellow: 0,
    teal: 0,
    purple: 0,
    green: 0,
  };
  private collectedByColor: Record<BeadColor, number> = {
    red: 0,
    blue: 0,
    yellow: 0,
    teal: 0,
    purple: 0,
    green: 0,
  };

  private score = 0;
  private status: GameStatus = 'playing';
  private devMode = false;
  private pulledThisPass = 0;
  private pulseTime = 0;

  // Temporary finger-touch manual magnet control state
  private isDraggingMagnet = false;
  private activePointerId: number | null = null;
  private targetRailCol = 0;
  private pullCooldownMs = 0;
  private noMatchTimerMs = 0;
  private queueShiftAnim = 0;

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
        const color = this.level.grid[c][r];
        if (color) {
          this.grid[c][r] = {
            id: nextBeadId++,
            colorId: color,
            col: c,
            row: r,
            visualY: r,
            vy: 0,
          };
        }
      }
    }

    const gen = generateExactMagnetQueue(this.level);
    this.queue = gen.queue;
    this.totalsByColor = gen.totalsByColor;
    this.collectedByColor = {
      red: 0,
      blue: 0,
      yellow: 0,
      teal: 0,
      purple: 0,
      green: 0,
    };

    this.activeSlots = Array<MagnetData | null>(this.level.slotCount).fill(null);
    this.sweepingMagnet = null;
    this.completingMagnets = [];
    this.flyingBeads = [];
    this.sparkles = [];
    this.pulledThisPass = 0;
    this.isDraggingMagnet = false;
    this.activePointerId = null;
    this.targetRailCol = Math.floor((this.level.cols - 1) / 2);
    this.pullCooldownMs = 0;
    this.noMatchTimerMs = 0;
    this.queueShiftAnim = 0;
    this.status = 'playing';
    if (index === 0) this.score = 0;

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

  public toggleDevMode(): void {
    this.devMode = !this.devMode;
    this.emitSnapshot();
  }

  private getRemainingBeadCount(): number {
    let count = 0;
    for (let c = 0; c < this.level.cols; c++) {
      for (let r = 0; r < this.level.rows; r++) {
        if (this.grid[c][r]) count += 1;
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
      if (b) set.add(b.colorId);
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

      // 1. Tap on Queue magnet (only front selectable magnets)
      const visibleQ = Math.min(this.layout.queueRects.length, this.queue.length);
      for (let i = 0; i < visibleQ; i++) {
        if (hitRect(x, y, this.layout.queueRects[i])) {
          this.tryDeployFromQueue(i);
          return;
        }
      }

      // 2. Tap on Active Slots: park sweeping magnet, or swap parked magnet onto rail
      for (let i = 0; i < this.layout.slotRects.length; i++) {
        if (hitRect(x, y, this.layout.slotRects[i])) {
          const mag = this.activeSlots[i];
          if (mag && mag === this.sweepingMagnet) {
            this.parkCurrentMagnet();
          } else if (mag && mag.state === 'parked') {
            const exposed = this.getExposedBottomColors();
            if (exposed.has(mag.colorId)) {
              if (this.sweepingMagnet) this.parkCurrentMagnet();
              this.startSweep(mag);
            }
          }
          return;
        }
      }

      // 3. Drag on board or rail to steer the active magnet manually
      if (this.sweepingMagnet && y >= this.layout.boardRect.y && y <= this.layout.railY + 48) {
        this.isDraggingMagnet = true;
        this.activePointerId = e.pointerId;
        this.targetRailCol = this.pointerXToCol(e.clientX);
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (
        this.isDraggingMagnet &&
        e.pointerId === this.activePointerId &&
        this.sweepingMagnet &&
        this.status === 'playing'
      ) {
        this.targetRailCol = this.pointerXToCol(e.clientX);
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId === this.activePointerId) {
        this.isDraggingMagnet = false;
        this.activePointerId = null;
      }
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  private pointerXToCol(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const raw = (x - this.layout.gridOriginX) / this.layout.cellSize - 0.5;
    return Math.max(0, Math.min(this.level.cols - 1, raw));
  }

  private parkCurrentMagnet(): void {
    if (!this.sweepingMagnet) return;
    this.sweepingMagnet.state = 'parked';
    this.sweepingMagnet = null;
    this.isDraggingMagnet = false;
    this.activePointerId = null;
    this.noMatchTimerMs = 0;
    this.emitSnapshot();
  }

  private tryDeployFromQueue(queueIndex: number): void {
    const emptySlotIdx = this.activeSlots.findIndex((s) => s === null);
    if (emptySlotIdx === -1) return;

    const [mag] = this.queue.splice(queueIndex, 1);
    if (!mag) return;

    mag.slotIndex = emptySlotIdx;
    this.activeSlots[emptySlotIdx] = mag;
    this.queueShiftAnim = 1;
    this.sound.playDeploy();

    if (!this.sweepingMagnet) {
      this.startSweep(mag);
    } else {
      // Stage in free slot without interrupting the active rail magnet
      mag.state = 'parked';
    }
    this.emitSnapshot();
  }

  private startSweep(mag: MagnetData): void {
    mag.state = 'sweeping';
    mag.railCol = Math.floor((this.level.cols - 1) / 2);
    this.targetRailCol = mag.railCol;
    mag.direction = 1;
    this.sweepingMagnet = mag;
    this.pulledThisPass = 0;
    this.pullCooldownMs = 0;
    this.noMatchTimerMs = 0;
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
      this.level.slotCount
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
      sweepingMagnet: this.sweepingMagnet,
      completingMagnets: this.completingMagnets,
      queue: this.queue,
      flyingBeads: this.flyingBeads,
      sparkles: this.sparkles,
      totalsByColor: this.totalsByColor,
      collectedByColor: this.collectedByColor,
      exposedBottomColors: this.getExposedBottomColors(),
      pulseTime: this.pulseTime,
      devMode: this.devMode,
      queueShiftAnim: this.queueShiftAnim,
    });

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dtMs: number): void {
    const dtSec = dtMs / 1000;
    this.pulseTime += dtSec;
    if (this.queueShiftAnim > 0) {
      this.queueShiftAnim = Math.max(0, this.queueShiftAnim - dtSec * 4.5);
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

    // 2. Update Active Magnet on Bottom Rail (Manual Finger-Touch Control)
    if (this.sweepingMagnet) {
      const m = this.sweepingMagnet;
      if (m.recoil > 0) m.recoil = Math.max(0, m.recoil - dtSec * 7);

      const prevRailCol = m.railCol;
      const diff = this.targetRailCol - m.railCol;
      const maxStep = Math.max(24, this.level.cols * 2.2) * dtSec;
      if (Math.abs(diff) <= maxStep) {
        m.railCol = this.targetRailCol;
      } else {
        m.railCol += Math.sign(diff) * maxStep;
      }
      if (Math.abs(diff) > 0.02) {
        m.direction = diff >= 0 ? 1 : -1;
      }

      const prevCol = Math.max(0, Math.min(this.level.cols - 1, Math.round(prevRailCol)));
      const currCol = Math.max(0, Math.min(this.level.cols - 1, Math.round(m.railCol)));

      if (currCol !== prevCol) {
        // Moving across columns: pull any stepped-over columns immediately
        this.pullCooldownMs = 0;
        const stepDir = currCol > prevCol ? 1 : -1;
        for (let c = prevCol + stepDir; stepDir === 1 ? c <= currCol : c >= currCol; c += stepDir) {
          this.processColumnAtMagnet(m, c, false);
          if (m.currentCount >= m.maxCapacity) break;
        }
        this.pullCooldownMs = 55;
      } else {
        // Holding still at currCol: pull ONLY vertically above currCol (not left/right neighbors)
        this.pullCooldownMs = Math.max(0, this.pullCooldownMs - dtMs);
        if (this.pullCooldownMs <= 0 && m.currentCount < m.maxCapacity) {
          const b = this.getLowestBeadInColumn(currCol);
          if (b && b.colorId === m.colorId) {
            this.processColumnAtMagnet(m, currCol, false);
            this.pullCooldownMs = 55;
          }
        }
      }

      if (m.currentCount >= m.maxCapacity) {
        this.completeMagnet(m);
      } else if (!this.getExposedBottomColors().has(m.colorId)) {
        this.noMatchTimerMs += dtMs;
        if (this.noMatchTimerMs >= 260) {
          this.parkCurrentMagnet();
          this.wakeParkedMagnetIfPossible();
        }
      } else {
        this.noMatchTimerMs = 0;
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

    // 6. Check Win / Loss Conditions once animations settle
    if (!this.sweepingMagnet && this.flyingBeads.length === 0) {
      this.checkWinOrLoss();
    }
  }

  private processColumnAtMagnet(m: MagnetData, col: number, isEarlyEject = false): void {
    const targetBead = this.getLowestBeadInColumn(col);
    if (!targetBead || targetBead.colorId !== m.colorId) return;
    if (m.currentCount >= m.maxCapacity) return;

    // Pop lowest remaining bead in this column without collapsing column individually
    this.grid[col][targetBead.row] = null;
    m.currentCount += 1;
    this.pulledThisPass += 1;
    this.collectedByColor[m.colorId] += 1;
    this.score += 10 + this.pulledThisPass * 2;
    m.recoil = 1;
    this.sound.playClink(this.pulledThisPass);

    // Spawn curved Bezier flying bead into the horseshoe magnet
    const start = this.renderer.getCellCenter(
      this.layout,
      col,
      targetBead.visualY,
      this.level.rows
    );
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

    // Sparkles
    const colHex = BEAD_COLORS[targetBead.colorId].light;
    for (let s = 0; s < 5; s++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 55;
      this.sparkles.push({
        x: start.x,
        y: start.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color: colHex,
        radius: 2 + Math.random() * 2,
        life: 0.25,
        maxLife: 0.25,
      });
    }

    // Drop the entire picture by 1 row only if the entire bottom row is now empty
    this.collapseEmptyBottomRows();
  }

  private completeMagnet(m: MagnetData): void {
    m.state = 'completing';
    m.flashMs = 110;
    m.completeProgress = 0;
    if (m.slotIndex !== null) {
      this.activeSlots[m.slotIndex] = null;
      m.slotIndex = null;
    }
    this.sweepingMagnet = null;
    this.isDraggingMagnet = false;
    this.activePointerId = null;
    this.noMatchTimerMs = 0;
    this.completingMagnets.push(m);
    this.sound.playComplete();

    // Auto-wake a parked magnet if its color is now exposed on row = 0
    this.wakeParkedMagnetIfPossible();
    this.emitSnapshot();
  }

  private wakeParkedMagnetIfPossible(): void {
    if (this.sweepingMagnet) return;
    const exposed = this.getExposedBottomColors();
    for (const slotMag of this.activeSlots) {
      if (slotMag && slotMag.state === 'parked' && exposed.has(slotMag.colorId)) {
        this.startSweep(slotMag);
        return;
      }
    }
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
