import { AI_ZONE, GROUND_Y, PLAYER_ZONE, WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants';
import type { Side } from './types';

export class Camera {
  public x: number = PLAYER_ZONE.spawnX;
  public y: number = GROUND_Y - 140;
  public zoom = 1;

  private targetX: number = PLAYER_ZONE.spawnX;
  private targetY: number = GROUND_Y - 140;
  private targetZoom = 1;
  private panSpeed = 0.007;

  private viewWidth = 800;
  private viewHeight = 450;
  public shakeMs = 0;
  public shakeIntensity = 0;

  public setViewport(width: number, height: number): void {
    this.viewWidth = Math.max(1, width);
    this.viewHeight = Math.max(1, height);
  }

  public triggerShake(intensity: number, durationMs: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeMs = Math.max(this.shakeMs, durationMs);
  }

  public follow(worldX: number, worldY: number, zoom = 0.95, speed = 0.0085): void {
    this.targetX = worldX;
    this.targetY = worldY;
    this.targetZoom = zoom;
    this.panSpeed = speed;
  }

  public panToWorldX(worldX: number, immediate = false): void {
    const clampedX = Math.max(240, Math.min(WORLD_WIDTH - 240, worldX));
    this.targetX = clampedX;
    this.targetY = GROUND_Y - 150;
    this.targetZoom = Math.min(1.05, Math.max(0.65, this.viewWidth / 1150));
    this.panSpeed = 0.014;
    if (immediate) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
    }
  }

  public focusZone(side: Side, smoothTurnPan = false): void {
    const baseZoom = Math.min(1.1, Math.max(0.65, this.viewWidth / 1150));
    this.panSpeed = smoothTurnPan ? 0.0042 : 0.0075;
    if (side === 'player') {
      this.targetX = PLAYER_ZONE.spawnX + 120;
      this.targetY = GROUND_Y - 145;
      this.targetZoom = baseZoom;
    } else {
      this.targetX = AI_ZONE.spawnX - 120;
      this.targetY = GROUND_Y - 145;
      this.targetZoom = baseZoom;
    }
  }

  public overview(): void {
    const fitZoomX = this.viewWidth / (WORLD_WIDTH + 80);
    const fitZoomY = this.viewHeight / (WORLD_HEIGHT - 120);
    this.targetZoom = Math.min(fitZoomX, fitZoomY);
    this.targetX = WORLD_WIDTH / 2;
    this.targetY = GROUND_Y - 180;
    this.panSpeed = 0.008;
  }

  public getViewportWorldBounds(): { left: number; top: number; width: number; height: number } {
    const w = this.viewWidth / this.zoom;
    const h = this.viewHeight / this.zoom;
    return {
      left: this.x - w / 2,
      top: this.y - h / 2,
      width: w,
      height: h,
    };
  }

  public update(dtMs: number): void {
    const t = Math.min(1, dtMs * this.panSpeed);
    this.x += (this.targetX - this.x) * t;
    this.y += (this.targetY - this.y) * t;
    this.zoom += (this.targetZoom - this.zoom) * t;

    if (this.shakeMs > 0) {
      this.shakeMs = Math.max(0, this.shakeMs - dtMs);
      if (this.shakeMs === 0) {
        this.shakeIntensity = 0;
      }
    }
  }

  public applyTransform(ctx: CanvasRenderingContext2D): void {
    let sx = 0;
    let sy = 0;
    if (this.shakeMs > 0) {
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
    }

    ctx.translate(this.viewWidth / 2 + sx, this.viewHeight / 2 + sy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  public screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: (screenX - this.viewWidth / 2) / this.zoom + this.x,
      y: (screenY - this.viewHeight / 2) / this.zoom + this.y,
    };
  }
}
