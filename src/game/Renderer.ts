import { BEAD_COLORS, COLOR_ORDER, type BeadColor } from '../config/palette';
import type { Bead, FlyingBead, MagnetData, Sparkle } from './types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutMetrics {
  width: number;
  height: number;
  pauseRect: Rect;
  devRect: Rect;
  boardRect: Rect;
  cellSize: number;
  gridOriginX: number;
  gridOriginY: number;
  railY: number;
  railLeft: number;
  railRight: number;
  slotRects: Rect[];
  queueRects: Rect[];
  zumaTrackRect: Rect;
}

export interface RenderState {
  levelId: number;
  score: number;
  cols: number;
  rows: number;
  grid: Array<Array<Bead | null>>;
  activeSlots: Array<MagnetData | null>;
  sweepingMagnet: MagnetData | null;
  completingMagnets: MagnetData[];
  queue: MagnetData[];
  flyingBeads: FlyingBead[];
  sparkles: Sparkle[];
  totalsByColor: Record<BeadColor, number>;
  collectedByColor: Record<BeadColor, number>;
  exposedBottomColors: Set<BeadColor>;
  pulseTime: number;
  devMode: boolean;
  queueShiftAnim: number;
}

export class Renderer {
  public computeLayout(
    width: number,
    height: number,
    cols: number,
    rows: number,
    slotCount: number
  ): LayoutMetrics {
    const padX = Math.round(width * 0.05);

    // 1. Top HUD (~11% height)
    const hudH = Math.max(82, Math.round(height * 0.13));
    const pauseSize = 36;
    const pauseRect: Rect = {
      x: width - padX - pauseSize,
      y: 14,
      w: pauseSize,
      h: pauseSize,
    };
    const devRect: Rect = {
      x: pauseRect.x - 48,
      y: 14,
      w: 42,
      h: pauseSize,
    };

    // 2. Playable Grid Board (~45% height)
    const boardTop = hudH + 6;
    const maxBoardH = Math.round(height * 0.45);
    const maxBoardW = width - padX * 2;
    const cellSize = Math.floor(Math.min((maxBoardW - 16) / cols, (maxBoardH - 16) / rows));
    const gridW = cellSize * cols;
    const gridH = cellSize * rows;
    const gridOriginX = Math.round((width - gridW) / 2);
    const gridOriginY = Math.round(boardTop + (maxBoardH - gridH) / 2);

    const boardRect: Rect = {
      x: gridOriginX - 8,
      y: gridOriginY - 8,
      w: gridW + 16,
      h: gridH + 16,
    };

    // 3. Horizontal Sweeping Rail
    const railY = boardRect.y + boardRect.h + Math.max(26, Math.round(height * 0.042));
    const railLeft = boardRect.x;
    const railRight = boardRect.x + boardRect.w;

    // 4. Active Slots Row
    const slotsTop = railY + Math.max(30, Math.round(height * 0.048));
    const slotGap = 10;
    const slotW = Math.floor((maxBoardW - slotGap * (slotCount - 1)) / slotCount);
    const slotH = Math.min(76, Math.max(58, Math.round(height * 0.105)));
    const slotsStartX = Math.round((width - (slotW * slotCount + slotGap * (slotCount - 1))) / 2);
    const slotRects: Rect[] = [];
    for (let i = 0; i < slotCount; i++) {
      slotRects.push({
        x: slotsStartX + i * (slotW + slotGap),
        y: slotsTop,
        w: slotW,
        h: slotH,
      });
    }

    // 5. Magnet Garage (4 selectable slots) + Zuma Upcoming Track
    const queueTop = slotsTop + slotH + Math.max(12, Math.round(height * 0.018));
    const queueCount = 4;
    const qSize = Math.min(slotW - 4, Math.max(48, Math.round(height * 0.082)));
    const qGap = 12;
    const qStartX = Math.round((width - (qSize * queueCount + qGap * (queueCount - 1))) / 2);
    const queueRects: Rect[] = [];
    for (let i = 0; i < queueCount; i++) {
      queueRects.push({
        x: qStartX + i * (qSize + qGap),
        y: queueTop,
        w: qSize,
        h: qSize,
      });
    }

    const zumaTrackRect: Rect = {
      x: boardRect.x,
      y: queueTop + qSize + 10,
      w: boardRect.w,
      h: 28,
    };

    return {
      width,
      height,
      pauseRect,
      devRect,
      boardRect,
      cellSize,
      gridOriginX,
      gridOriginY,
      railY,
      railLeft,
      railRight,
      slotRects,
      queueRects,
      zumaTrackRect,
    };
  }

  public getCellCenter(layout: LayoutMetrics, col: number, visualRow: number, rows: number): { x: number; y: number } {
    // row = 0 is bottom row; canvas Y increases downward
    const topIndex = rows - 1 - visualRow;
    return {
      x: layout.gridOriginX + (col + 0.5) * layout.cellSize,
      y: layout.gridOriginY + (topIndex + 0.5) * layout.cellSize,
    };
  }

  public getRailMagnetPos(layout: LayoutMetrics, railCol: number): { x: number; y: number } {
    return {
      x: layout.gridOriginX + (railCol + 0.5) * layout.cellSize,
      y: layout.railY + 8,
    };
  }

  public render(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const { width, height } = layout;

    // Background slate-blue gradient
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#2C445C');
    bg.addColorStop(1, '#3A5673');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    this.renderTopHud(ctx, layout, state);
    this.renderBoard(ctx, layout, state);
    this.renderRail(ctx, layout, state);
    this.renderActiveSlots(ctx, layout, state);
    this.renderQueue(ctx, layout, state);
    this.renderFlyingBeadsAndSparkles(ctx, layout, state);
  }

  private renderTopHud(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const padX = Math.round(layout.width * 0.05);

    // Left: LEVEL
    ctx.save();
    ctx.fillStyle = '#9FB3C8';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LEVEL', padX, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(`${state.levelId}`, padX, 44);

    // Center: Score
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9FB3C8';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.fillText('SCORE', layout.width / 2, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(`${state.score}`, layout.width / 2, 44);

    // Right: Pause button
    const pr = layout.pauseRect;
    ctx.fillStyle = '#223548';
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pr.x, pr.y, pr.w, pr.h, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E8EEF2';
    ctx.fillRect(pr.x + 11, pr.y + 10, 4, 16);
    ctx.fillRect(pr.x + 21, pr.y + 10, 4, 16);

    // Dev Mode toggle pill
    const dr = layout.devRect;
    ctx.fillStyle = state.devMode ? '#FBC02D' : '#223548';
    ctx.strokeStyle = state.devMode ? '#FFF59D' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(dr.x, dr.y, dr.w, dr.h, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = state.devMode ? '#182430' : '#9FB3C8';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DEV', dr.x + dr.w / 2, dr.y + dr.h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';

    // Sub-bar pill with per-color progress
    const activeColors = COLOR_ORDER.filter((c) => state.totalsByColor[c] > 0);
    const twoRows = activeColors.length > 4;
    const colsPerRow = twoRows ? Math.ceil(activeColors.length / 2) : Math.max(1, activeColors.length);
    const pillW = Math.min(layout.width - padX * 2, colsPerRow * 92 + 18);
    const pillH = twoRows ? 38 : 26;
    const pillX = Math.round((layout.width - pillW) / 2);
    const pillY = twoRows ? 52 : 56;

    ctx.fillStyle = 'rgba(18, 32, 46, 0.72)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 13);
    ctx.fill();

    const stepW = pillW / colsPerRow;
    activeColors.forEach((c, idx) => {
      const rowIdx = twoRows ? Math.floor(idx / colsPerRow) : 0;
      const colIdx = twoRows ? idx % colsPerRow : idx;
      const cx = pillX + stepW * (colIdx + 0.5);
      const cy = twoRows ? pillY + 10 + rowIdx * 18 : pillY + pillH / 2;
      this.drawGlossyBead(ctx, cx - 22, cy, twoRows ? 5.2 : 6.5, c);
      ctx.fillStyle = '#E8EEF2';
      ctx.font = `700 ${twoRows ? 10 : 11}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        `${state.collectedByColor[c]}/${state.totalsByColor[c]}`,
        cx - 13,
        cy + 3.5
      );
    });

    ctx.restore();
  }

  private renderBoard(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const br = layout.boardRect;

    // Outer drop shadow
    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 28, 0.38)';
    ctx.beginPath();
    ctx.roundRect(br.x, br.y + 4, br.w, br.h, 12);
    ctx.fill();

    // Recessed off-white tray
    ctx.fillStyle = '#E8EEF2';
    ctx.strokeStyle = '#9FB3C8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, br.w, br.h, 12);
    ctx.fill();
    ctx.stroke();

    // Thin inner grid lines
    ctx.strokeStyle = '#CFD8DF';
    ctx.lineWidth = 1;
    const gridW = state.cols * layout.cellSize;
    const gridH = state.rows * layout.cellSize;
    for (let c = 0; c <= state.cols; c++) {
      const x = layout.gridOriginX + c * layout.cellSize;
      ctx.beginPath();
      ctx.moveTo(x, layout.gridOriginY);
      ctx.lineTo(x, layout.gridOriginY + gridH);
      ctx.stroke();
    }
    for (let r = 0; r <= state.rows; r++) {
      const y = layout.gridOriginY + r * layout.cellSize;
      ctx.beginPath();
      ctx.moveTo(layout.gridOriginX, y);
      ctx.lineTo(layout.gridOriginX + gridW, y);
      ctx.stroke();
    }

    // Subtle vertical pull-beam highlight on the column directly above the active magnet
    if (state.sweepingMagnet) {
      const activeCol = Math.max(0, Math.min(state.cols - 1, Math.round(state.sweepingMagnet.railCol)));
      const colX = layout.gridOriginX + activeCol * layout.cellSize;
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = BEAD_COLORS[state.sweepingMagnet.colorId].light;
      ctx.fillRect(colX, layout.gridOriginY, layout.cellSize, gridH);
      ctx.restore();
    }

    // Draw beads
    const radius = Math.max(2.5, layout.cellSize * 0.41);
    for (let c = 0; c < state.cols; c++) {
      for (let r = 0; r < state.rows; r++) {
        const bead = state.grid[c][r];
        if (!bead) continue;
        const pos = this.getCellCenter(layout, c, bead.visualY, state.rows);
        // Subtle shadow
        ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.beginPath();
        ctx.arc(pos.x + 1, pos.y + 2, radius, 0, Math.PI * 2);
        ctx.fill();

        this.drawGlossyBead(ctx, pos.x, pos.y, radius, bead.colorId);
      }
    }

    ctx.restore();
  }

  private renderRail(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const railH = 16;
    const y = layout.railY - railH / 2;
    const w = layout.railRight - layout.railLeft;

    ctx.save();
    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.roundRect(layout.railLeft, y + 3, w, railH, 5);
    ctx.fill();

    // Brushed steel bar
    ctx.fillStyle = '#788696';
    ctx.strokeStyle = '#4A5868';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(layout.railLeft, y, w, railH, 5);
    ctx.fill();
    ctx.stroke();

    // 2 horizontal groove lines
    ctx.strokeStyle = '#586776';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(layout.railLeft + 12, layout.railY - 3);
    ctx.lineTo(layout.railRight - 12, layout.railY - 3);
    ctx.moveTo(layout.railLeft + 12, layout.railY + 3);
    ctx.lineTo(layout.railRight - 12, layout.railY + 3);
    ctx.stroke();

    // Riveted brass end-caps
    for (const bx of [layout.railLeft - 2, layout.railRight - 12]) {
      ctx.fillStyle = '#D4A23A';
      ctx.strokeStyle = '#8C6618';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, y - 3, 14, railH + 6, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath();
      ctx.arc(bx + 7, layout.railY, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active sweeping magnet on the rail
    if (state.sweepingMagnet) {
      const m = state.sweepingMagnet;
      const pos = this.getRailMagnetPos(layout, m.railCol);
      const colStyle = BEAD_COLORS[m.colorId];
      const pulse = 0.5 + 0.5 * Math.sin(state.pulseTime * 8);

      // Magnetic field aura & electric ripple lines radiating upward
      ctx.save();
      ctx.strokeStyle = colStyle.light;
      ctx.globalAlpha = 0.35 + pulse * 0.35;
      ctx.lineWidth = 2;
      for (let arc = 0; arc < 2; arc++) {
        const r = 18 + arc * 10 + pulse * 6;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 14, r, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      ctx.restore();

      const scale = 1 + m.recoil * 0.08;
      this.drawHorseshoeMagnet(
        ctx,
        pos.x,
        pos.y,
        24 * scale,
        m.colorId,
        `${m.currentCount}/${m.maxCapacity}`,
        m.currentCount,
        m.maxCapacity,
        m.flashMs > 0
      );
    }

    // Completing magnets zipping away
    for (const cm of state.completingMagnets) {
      const pos = this.getRailMagnetPos(layout, cm.railCol);
      const p = cm.completeProgress;
      const scale = 1 + Math.sin(p * Math.PI) * 0.25 - p * 0.4;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      this.drawHorseshoeMagnet(
        ctx,
        pos.x,
        pos.y - p * 75,
        24 * scale,
        cm.colorId,
        `${cm.currentCount}/${cm.maxCapacity}`,
        cm.currentCount,
        cm.maxCapacity,
        cm.flashMs > 0
      );
      ctx.restore();
    }

    ctx.restore();
  }

  private renderActiveSlots(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    for (let i = 0; i < layout.slotRects.length; i++) {
      const r = layout.slotRects[i];
      const mag = state.activeSlots[i];
      const isSweeping = mag !== null && mag.state === 'sweeping';
      const isParkedReady =
        mag !== null &&
        mag.state === 'parked' &&
        state.exposedBottomColors.has(mag.colorId);

      ctx.save();
      // Recessed well
      ctx.fillStyle = '#223548';
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 12);
      ctx.fill();

      if (isSweeping && mag) {
        ctx.strokeStyle = BEAD_COLORS[mag.colorId].base;
        ctx.lineWidth = 3;
        ctx.shadowColor = BEAD_COLORS[mag.colorId].glow;
        ctx.shadowBlur = 12;
        ctx.stroke();
      } else if (isParkedReady && mag) {
        ctx.strokeStyle = BEAD_COLORS[mag.colorId].light;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();

      if (mag) {
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h * 0.44;
        if (isSweeping) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          this.drawHorseshoeMagnet(
            ctx,
            cx,
            cy,
            Math.min(r.w, r.h) * 0.28,
            mag.colorId,
            `${mag.currentCount}/${mag.maxCapacity}`,
            mag.currentCount,
            mag.maxCapacity,
            false
          );
          ctx.restore();
          ctx.fillStyle = BEAD_COLORS[mag.colorId].light;
          ctx.font = '800 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('TAP TO PARK', cx, r.y + r.h - 7);
        } else {
          this.drawHorseshoeMagnet(
            ctx,
            cx,
            cy,
            Math.min(r.w, r.h) * 0.3,
            mag.colorId,
            `${mag.currentCount}/${mag.maxCapacity}`,
            mag.currentCount,
            mag.maxCapacity,
            mag.flashMs > 0
          );
          ctx.fillStyle = isParkedReady ? '#fde047' : '#9FB3C8';
          ctx.font = '800 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            isParkedReady ? 'TAP TO SWEEP' : `PARKED ${mag.currentCount}/${mag.maxCapacity}`,
            cx,
            r.y + r.h - 7
          );
        }
      }
    }
  }

  private renderQueue(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const hasFreeSlot = state.activeSlots.some((s) => s === null);
    const visibleCount = Math.min(layout.queueRects.length, state.queue.length);

    // Draw garage frames
    for (let i = 0; i < layout.queueRects.length; i++) {
      const r = layout.queueRects[i];
      ctx.save();
      ctx.fillStyle = 'rgba(20, 34, 48, 0.55)';
      ctx.strokeStyle =
        hasFreeSlot && i < visibleCount ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = hasFreeSlot && i < visibleCount ? 1.8 : 1.5;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Clip and draw magnets sliding left on queue shift
    if (visibleCount > 0 && layout.queueRects.length > 0) {
      const firstR = layout.queueRects[0];
      const lastR = layout.queueRects[layout.queueRects.length - 1];
      ctx.save();
      ctx.beginPath();
      ctx.rect(firstR.x - 4, firstR.y - 4, lastR.x + lastR.w - firstR.x + 8, firstR.h + 8);
      ctx.clip();

      if (!hasFreeSlot) ctx.globalAlpha = 0.6;
      for (let i = 0; i < visibleCount; i++) {
        const r = layout.queueRects[i];
        const mag = state.queue[i];
        const shiftX = state.queueShiftAnim * (r.w + 12);
        const cx = r.x + r.w / 2 + shiftX;
        const cy = r.y + r.h / 2;

        this.drawHorseshoeMagnet(
          ctx,
          cx,
          cy,
          r.w * 0.31,
          mag.colorId,
          `${mag.maxCapacity}`,
          0,
          mag.maxCapacity,
          false
        );
      }
      ctx.restore();
    }

    this.renderZumaTrack(ctx, layout, state);
  }

  private renderZumaTrack(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState
  ): void {
    const tr = layout.zumaTrackRect;
    const trackCy = tr.y + tr.h / 2;
    const lastGarage = layout.queueRects[layout.queueRects.length - 1];
    const mouthX = lastGarage ? lastGarage.x + lastGarage.w / 2 : tr.x + tr.w - 24;

    ctx.save();
    // Curved feed-chute elbow from track up into the 4th garage slot
    if (lastGarage) {
      ctx.strokeStyle = '#3D556E';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mouthX - 18, trackCy);
      ctx.quadraticCurveTo(mouthX, trackCy, mouthX, lastGarage.y + lastGarage.h + 2);
      ctx.stroke();

      ctx.strokeStyle = '#162433';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(mouthX - 18, trackCy);
      ctx.quadraticCurveTo(mouthX, trackCy, mouthX, lastGarage.y + lastGarage.h + 2);
      ctx.stroke();
    }

    // Recessed Zuma groove bar
    ctx.fillStyle = '#162433';
    ctx.strokeStyle = '#3D556E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 14);
    ctx.fill();
    ctx.stroke();

    // Subtle directional chevrons along the groove
    ctx.fillStyle = 'rgba(159, 179, 200, 0.25)';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let cx = tr.x + 24; cx < mouthX - 16; cx += 28) {
      ctx.fillText('▸', cx, trackCy + 0.5);
    }

    const upcoming = state.queue.slice(layout.queueRects.length);
    if (upcoming.length === 0) {
      ctx.fillStyle = 'rgba(159, 179, 200, 0.42)';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('QUEUE EMPTY', tr.x + tr.w / 2, trackCy + 0.5);
      ctx.restore();
      return;
    }

    const ballR = 9.5;
    const spacing = ballR * 2 + 4;
    const tailLimitX = tr.x + 30;
    const maxBalls = Math.max(1, Math.floor((mouthX - tailLimitX) / spacing) + 1);
    const shownCount = Math.min(upcoming.length, maxBalls);
    const rollShift = state.queueShiftAnim * spacing;

    for (let i = shownCount - 1; i >= 0; i--) {
      const mag = upcoming[i];
      const bx = mouthX - i * spacing + rollShift;
      if (bx < tr.x + 12 || bx > tr.x + tr.w - 8) continue;

      if (i === 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(bx, trackCy, ballR + 2.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      this.drawGlossyBead(ctx, bx, trackCy, ballR, mag.colorId);

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = 'rgba(16, 28, 40, 0.9)';
      ctx.lineWidth = 2.5;
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${mag.maxCapacity}`;
      ctx.strokeText(label, bx, trackCy + 0.5);
      ctx.fillText(label, bx, trackCy + 0.5);
    }

    if (upcoming.length > shownCount) {
      const extra = upcoming.length - shownCount;
      const pillX = tr.x + 6;
      const pillY = trackCy - 9;
      ctx.fillStyle = '#24384C';
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, 28, 18, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E8EEF2';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${extra}`, pillX + 14, trackCy + 0.5);
    }

    ctx.restore();
  }

  private renderFlyingBeadsAndSparkles(
    ctx: CanvasRenderingContext2D,
    layout: LayoutMetrics,
    state: RenderState
  ): void {
    const baseRadius = Math.max(2.5, layout.cellSize * 0.41);
    for (const fb of state.flyingBeads) {
      let targetX = fb.targetX;
      let targetY = fb.targetY;
      if (state.sweepingMagnet && state.sweepingMagnet.id === fb.magnetId) {
        const livePos = this.getRailMagnetPos(layout, state.sweepingMagnet.railCol);
        targetX = livePos.x;
        targetY = livePos.y - 6;
      }
      const t = Math.min(1, fb.t / fb.duration);
      const inv = 1 - t;
      const x = inv * inv * fb.startX + 2 * inv * t * fb.ctrlX + t * t * targetX;
      const y = inv * inv * fb.startY + 2 * inv * t * fb.ctrlY + t * t * targetY;
      const scale = 1 + Math.sin(t * Math.PI) * 0.22;
      this.drawGlossyBead(ctx, x, y, baseRadius * scale, fb.colorId);
    }

    for (const sp of state.sparkles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawGlossyBead(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    colorId: BeadColor
  ): void {
    const c = BEAD_COLORS[colorId];
    ctx.save();

    // Base sphere
    const grad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.35,
      radius * 0.15,
      x,
      y,
      radius
    );
    grad.addColorStop(0, c.light);
    grad.addColorStop(0.45, c.base);
    grad.addColorStop(1, c.dark);

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#182430';
    ctx.lineWidth = Math.max(0.6, radius * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bright specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(
      x - radius * 0.32,
      y - radius * 0.34,
      radius * 0.28,
      radius * 0.16,
      -Math.PI / 4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.restore();
  }

  private drawHorseshoeMagnet(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    colorId: BeadColor,
    label: string,
    currentCount: number,
    maxCapacity: number,
    flashWhite: boolean
  ): void {
    const c = BEAD_COLORS[colorId];
    const outerR = size;
    const armH = size * 0.52;
    const thickness = size * 0.44;
    const midR = outerR - thickness * 0.5;

    ctx.save();
    ctx.translate(cx, cy);

    // Subtle drop shadow
    ctx.fillStyle = 'rgba(10, 18, 28, 0.38)';
    ctx.beginPath();
    ctx.arc(0, 3, outerR, 0, Math.PI, false);
    ctx.lineTo(-outerR, -armH + 3);
    ctx.lineTo(-outerR + thickness, -armH + 3);
    ctx.lineTo(-outerR + thickness, 3);
    ctx.arc(0, 3, outerR - thickness, Math.PI, 0, true);
    ctx.lineTo(outerR - thickness, -armH + 3);
    ctx.lineTo(outerR, -armH + 3);
    ctx.closePath();
    ctx.fill();

    // Collected mini-beads piled inside the U-cradle
    if (currentCount > 0) {
      const ratio = Math.min(1, currentCount / Math.max(1, maxCapacity));
      const dots = Math.max(1, Math.round(ratio * 5));
      for (let i = 0; i < dots; i++) {
        const dx = (i - (dots - 1) / 2) * (size * 0.22);
        const dy = size * 0.18 - (i % 2) * (size * 0.12);
        this.drawGlossyBead(ctx, dx, dy, size * 0.13, colorId);
      }
    }

    // U-shaped horseshoe body facing UPWARD
    ctx.strokeStyle = flashWhite ? '#FFFFFF' : c.base;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-midR, -armH);
    ctx.lineTo(-midR, 0);
    ctx.arc(0, 0, midR, Math.PI, 0, true);
    ctx.lineTo(midR, -armH);
    ctx.stroke();

    // Dark outline around U-body
    ctx.strokeStyle = '#182430';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-outerR, -armH);
    ctx.lineTo(-outerR, 0);
    ctx.arc(0, 0, outerR, Math.PI, 0, true);
    ctx.lineTo(outerR, -armH);
    ctx.stroke();

    // Brushed chrome pole tips at top of both arms
    const tipH = size * 0.28;
    for (const sx of [-outerR, outerR - thickness]) {
      ctx.fillStyle = flashWhite ? '#FFFFFF' : '#CFD8DF';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.rect(sx, -armH - tipH * 0.35, thickness, tipH);
      ctx.fill();
      ctx.stroke();
    }

    // Metallic rivets
    ctx.fillStyle = '#E8EEF2';
    ctx.beginPath();
    ctx.arc(-midR, -armH * 0.35, 1.8, 0, Math.PI * 2);
    ctx.arc(midR, -armH * 0.35, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Recessed capacity badge at bottom center
    const badgeW = Math.max(size * 1.15, label.length * 6.8 + 8);
    const badgeH = Math.max(14, size * 0.56);
    ctx.fillStyle = 'rgba(18, 30, 44, 0.9)';
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-badgeW / 2, size * 0.32, badgeW, badgeH, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.max(9, Math.round(size * 0.38))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, size * 0.32 + badgeH / 2 + 0.5);

    ctx.restore();
  }
}
