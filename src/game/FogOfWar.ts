import { FOG_CELL_SIZE, FOG_START_X, WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants';

interface FogPuff {
  baseX: number;
  baseY: number;
  radius: number;
  phase: number;
  speedX: number;
  speedY: number;
  opacity: number;
}

export class FogOfWar {
  private readonly cols: number;
  private readonly rows: number;
  private readonly grid: Float32Array;
  private readonly puffSprite: HTMLCanvasElement;
  private readonly puffs: FogPuff[] = [];

  constructor() {
    this.cols = Math.ceil((WORLD_WIDTH - FOG_START_X) / FOG_CELL_SIZE);
    this.rows = Math.ceil(WORLD_HEIGHT / FOG_CELL_SIZE);
    this.grid = new Float32Array(this.cols * this.rows);

    // Soft radial mist sprite
    this.puffSprite = document.createElement('canvas');
    this.puffSprite.width = 64;
    this.puffSprite.height = 64;
    const pCtx = this.puffSprite.getContext('2d');
    if (pCtx) {
      const grad = pCtx.createRadialGradient(32, 32, 4, 32, 32, 32);
      grad.addColorStop(0, 'rgba(148, 163, 184, 0.72)');
      grad.addColorStop(0.55, 'rgba(100, 116, 139, 0.38)');
      grad.addColorStop(1, 'rgba(71, 85, 105, 0)');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 64, 64);
    }

    this.initPuffs();
  }

  private initPuffs(): void {
    this.puffs.length = 0;
    const cols = 14;
    const rows = 9;
    const spanW = WORLD_WIDTH - FOG_START_X;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.puffs.push({
          baseX: FOG_START_X + 30 + (c / (cols - 1)) * (spanW - 40) + (Math.random() - 0.5) * 45,
          baseY: 60 + (r / (rows - 1)) * (WORLD_HEIGHT - 130) + (Math.random() - 0.5) * 40,
          radius: 75 + Math.random() * 55,
          phase: Math.random() * Math.PI * 2,
          speedX: 0.0007 + Math.random() * 0.0008,
          speedY: 0.0005 + Math.random() * 0.0007,
          opacity: 1,
        });
      }
    }
  }

  public reset(): void {
    this.grid.fill(0);
    for (const p of this.puffs) {
      p.opacity = 1;
    }
  }

  public revealCircle(worldX: number, worldY: number, radius: number): void {
    if (worldX + radius < FOG_START_X) return;

    const minCol = Math.max(0, Math.floor((worldX - radius - FOG_START_X) / FOG_CELL_SIZE));
    const maxCol = Math.min(this.cols - 1, Math.floor((worldX + radius - FOG_START_X) / FOG_CELL_SIZE));
    const minRow = Math.max(0, Math.floor((worldY - radius) / FOG_CELL_SIZE));
    const maxRow = Math.min(this.rows - 1, Math.floor((worldY + radius) / FOG_CELL_SIZE));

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
          }
        }
      }
    }
  }

  private getVisibilityAt(worldX: number, worldY: number): number {
    if (worldX < FOG_START_X) return 1;
    const c = Math.floor((worldX - FOG_START_X) / FOG_CELL_SIZE);
    const r = Math.floor(worldY / FOG_CELL_SIZE);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return 0;
    return this.grid[r * this.cols + c];
  }

  public isVisible(worldX: number, worldY: number): boolean {
    return this.getVisibilityAt(worldX, worldY) >= 0.25;
  }

  public update(dtMs: number): void {
    for (const p of this.puffs) {
      p.phase += dtMs * p.speedX;
      const targetOpacity = Math.max(0, 1 - this.getVisibilityAt(p.baseX, p.baseY));
      p.opacity += (targetOpacity - p.opacity) * Math.min(1, dtMs * 0.006);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.puffs) {
      if (p.opacity <= 0.02) continue;
      const x = p.baseX + Math.sin(p.phase) * 28;
      const y = p.baseY + Math.cos(p.phase * 0.85) * 14;
      ctx.globalAlpha = p.opacity * 0.85;
      ctx.drawImage(this.puffSprite, x - p.radius, y - p.radius, p.radius * 2, p.radius * 2);
    }
    ctx.restore();
  }
}
