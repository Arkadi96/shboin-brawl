import { FOG_CELL_SIZE, FOG_START_X, WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants';

export class FogOfWar {
  private readonly cols: number;
  private readonly rows: number;
  private readonly grid: Float32Array;
  private readonly offscreen: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private dirty = true;

  constructor() {
    this.cols = Math.ceil((WORLD_WIDTH - FOG_START_X) / FOG_CELL_SIZE);
    this.rows = Math.ceil(WORLD_HEIGHT / FOG_CELL_SIZE);
    this.grid = new Float32Array(this.cols * this.rows); // 0 = hidden, 1 = clear

    this.offscreen = document.createElement('canvas');
    this.offscreen.width = WORLD_WIDTH - FOG_START_X;
    this.offscreen.height = WORLD_HEIGHT;
    const ctx = this.offscreen.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create fog offscreen context');
    }
    this.offCtx = ctx;
  }

  public reset(): void {
    this.grid.fill(0);
    this.dirty = true;
  }

  public revealCircle(worldX: number, worldY: number, radius: number): void {
    if (worldX + radius < FOG_START_X) return;

    const minCol = Math.max(0, Math.floor((worldX - radius - FOG_START_X) / FOG_CELL_SIZE));
    const maxCol = Math.min(this.cols - 1, Math.floor((worldX + radius - FOG_START_X) / FOG_CELL_SIZE));
    const minRow = Math.max(0, Math.floor((worldY - radius) / FOG_CELL_SIZE));
    const maxRow = Math.min(this.rows - 1, Math.floor((worldY + radius) / FOG_CELL_SIZE));

    let changed = false;
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        const cx = FOG_START_X + (c + 0.5) * FOG_CELL_SIZE;
        const cy = (r + 0.5) * FOG_CELL_SIZE;
        const dist = Math.hypot(cx - worldX, cy - worldY);
        if (dist <= radius) {
          const revealAmount = Math.min(1, 1.15 - dist / radius);
          const idx = r * this.cols + c;
          if (revealAmount > this.grid[idx]) {
            this.grid[idx] = revealAmount;
            changed = true;
          }
        }
      }
    }

    if (changed) {
      this.dirty = true;
    }
  }

  public isVisible(worldX: number, worldY: number): boolean {
    if (worldX < FOG_START_X) return true;
    const c = Math.floor((worldX - FOG_START_X) / FOG_CELL_SIZE);
    const r = Math.floor(worldY / FOG_CELL_SIZE);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return false;
    return this.grid[r * this.cols + c] >= 0.25;
  }

  private rebuildOffscreen(): void {
    const ctx = this.offCtx;
    ctx.clearRect(0, 0, this.offscreen.width, this.offscreen.height);

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const vis = this.grid[r * this.cols + c];
        if (vis >= 0.95) continue;

        const alpha = (1 - vis) * 0.92;
        const x = c * FOG_CELL_SIZE;
        const y = r * FOG_CELL_SIZE;

        ctx.fillStyle = `rgba(18, 25, 38, ${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, FOG_CELL_SIZE + 1, FOG_CELL_SIZE + 1);

        // Soft smoky cloud puff on unrevealed cells
        if (vis < 0.45 && ((r + c) & 1) === 0) {
          ctx.fillStyle = `rgba(38, 50, 70, ${(alpha * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x + FOG_CELL_SIZE * 0.5, y + FOG_CELL_SIZE * 0.5, FOG_CELL_SIZE * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    this.dirty = false;
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.dirty) {
      this.rebuildOffscreen();
    }
    ctx.drawImage(this.offscreen, FOG_START_X, 0);
  }
}
