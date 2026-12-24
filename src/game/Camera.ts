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
    this.targetX = Math.max(200, Math.min(WORLD_WIDTH - 200, worldX));
    this.targetY = Math.max(180, Math.min(GROUND_Y - 35, worldY));
    this.targetZoom = zoom;
    this.panSpeed = speed;
  }

  public focusFighter(
    fighterX: number,
    fighterY: number,
    side: Side,
    smoothTurnPan = false
  ): void {
    const baseZoom = Math.min(0.84, Math.max(0.66, this.viewWidth / 1040));
    const visWidth = this.viewWidth / baseZoom;
    const forward = side === 'player' ? 140 : -140;
    const minX = Math.max(180, visWidth * 0.5 - 60);
    const maxX = Math.min(WORLD_WIDTH - 180, WORLD_WIDTH - visWidth * 0.5 + 60);
    this.targetX = Math.max(minX, Math.min(maxX, fighterX + forward));
    this.targetY = Math.max(240, Math.min(GROUND_Y - 45, fighterY + 10));
    this.targetZoom = baseZoom;
    this.panSpeed = smoothTurnPan ? 0.0045 : 0.009;
  }

  public aimView(
    fighterX: number,
    fighterY: number,
    aimAngle: number,
    aimPower: number
  ): void {
    const p = Math.max(0, Math.min(1, aimPower));
    const baseZoom = Math.min(0.84, Math.max(0.66, this.viewWidth / 1040));
    const minZoom = Math.max(0.4, this.viewWidth / 2150);
    const zoom = baseZoom - (baseZoom - minZoom) * p;

    const visWidth = this.viewWidth / zoom;
    const dirX = Math.cos(aimAngle);
    const aimSign = dirX >= 0 ? 1 : -1;

    // Keep fighter near the back edge (~15-20% from edge) so forward target zone is maximized
    const forwardOffset = aimSign * visWidth * (0.28 + 0.08 * p);
    const minX = Math.max(180, visWidth * 0.5 - 80);
    const maxX = Math.min(WORLD_WIDTH - 180, WORLD_WIDTH - visWidth * 0.5 + 80);
    this.targetX = Math.max(minX, Math.min(maxX, fighterX + forwardOffset));
    this.targetY = Math.max(200, Math.min(GROUND_Y - 45, fighterY - 20 - 85 * p));
    this.targetZoom = zoom;
    this.panSpeed = 0.012;
  }

  public panToWorldX(worldX: number, immediate = false): void {
    const clampedX = Math.max(240, Math.min(WORLD_WIDTH - 240, worldX));
    this.targetX = clampedX;
    this.targetY = GROUND_Y - 70;
    this.targetZoom = Math.min(1.05, Math.max(0.65, this.viewWidth / 1150));
    this.panSpeed = 0.014;
    if (immediate) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.zoom = this.targetZoom;
    }
  }

  public focusZone(side: Side, smoothTurnPan = false): void {
    const x = side === 'player' ? PLAYER_ZONE.spawnX : AI_ZONE.spawnX;
    this.focusFighter(x, GROUND_Y - 72, side, smoothTurnPan);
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

  public worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: (worldX - this.x) * this.zoom + this.viewWidth / 2,
      y: (worldY - this.y) * this.zoom + this.viewHeight / 2,
    };
  }
}
