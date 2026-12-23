import { FOG_CELL_SIZE, FOG_START_X, WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants';

interface FogPuff {
  baseX: number;
  baseY: number;
  radius: number;
  phase: number;
  speedX: number;
  baseOpacity: number;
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

    // Richer radial mist sprite for dense ground fog
    this.puffSprite = document.createElement('canvas');
    this.puffSprite.width = 64;
    this.puffSprite.height = 64;
    const pCtx = this.puffSprite.getContext('2d');
    if (pCtx) {
      const grad = pCtx.createRadialGradient(32, 32, 4, 32, 32, 32);
      grad.addColorStop(0, 'rgba(148, 163, 184, 0.92)');
      grad.addColorStop(0.55, 'rgba(71, 85, 105, 0.56)');
      grad.addColorStop(1, 'rgba(51, 65, 85, 0)');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 64, 64);
    }

    this.initPuffs();
  }

  private initPuffs(): void {
    this.puffs.length = 0;
    const spanW = WORLD_WIDTH - FOG_START_X;

    // 1. Dense ground/combat layer covering enemy fort & fighter (y: 450..810)
    const groundCols = 18;
    const groundRows = 7;
    for (let r = 0; r < groundRows; r++) {
      for (let c = 0; c < groundCols; c++) {
        this.puffs.push({
          baseX: FOG_START_X + 20 + (c / (groundCols - 1)) * (spanW - 20) + (Math.random() - 0.5) * 40,
          baseY: 460 + (r / (groundRows - 1)) * 350 + (Math.random() - 0.5) * 32,
          radius: 80 + Math.random() * 44,
          phase: Math.random() * Math.PI * 2,
          speedX: 0.0006 + Math.random() * 0.0007,
          baseOpacity: 1.0,
          opacity: 1,
        });
      }
    }

    // 2. Lighter upper sky & deep underground atmospheric wisps
    const upperCols = 11;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < upperCols; c++) {
        this.puffs.push({
          baseX: FOG_START_X + 30 + (c / (upperCols - 1)) * (spanW - 40) + (Math.random() - 0.5) * 50,
          baseY: 165 + r * 115 + (Math.random() - 0.5) * 35,
          radius: 65 + Math.random() * 40,
          phase: Math.random() * Math.PI * 2,
          speedX: 0.0008 + Math.random() * 0.0008,
          baseOpacity: 0.36,
          opacity: 1,
        });
      }
    }
    for (let c = 0; c < 10; c++) {
      this.puffs.push({
        baseX: FOG_START_X + 35 + (c / 9) * (spanW - 50) + (Math.random() - 0.5) * 45,
        baseY: 840 + (Math.random() - 0.5) * 28,
        radius: 68 + Math.random() * 34,
        phase: Math.random() * Math.PI * 2,
        speedX: 0.0005 + Math.random() * 0.0006,
        baseOpacity: 0.4,
        opacity: 1,
      });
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
      const alpha = p.opacity * p.baseOpacity;
      if (alpha <= 0.02) continue;
      const x = p.baseX + Math.sin(p.phase) * 26;
      const y = p.baseY + Math.cos(p.phase * 0.85) * 12;
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.puffSprite, x - p.radius, y - p.radius, p.radius * 2, p.radius * 2);
    }
    ctx.restore();
  }
}
