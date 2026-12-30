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
  queueTopRects: Rect[];
  queueBottomRects: Rect[];
}

export interface RenderState {
  levelId: number;
  score: number;
  cols: number;
  rows: number;
  grid: Array<Array<Bead | null>>;
  activeSlots: Array<MagnetData | null>;
  sweepingMagnets: MagnetData[];
  activeColBounds: { minCol: number; maxCol: number };
  completingMagnets: MagnetData[];
  queueColumns: MagnetData[][];
  flyingBeads: FlyingBead[];
  sparkles: Sparkle[];
  totalsByColor: Record<BeadColor, number>;
  collectedByColor: Record<BeadColor, number>;
  exposedBottomColors: Set<BeadColor>;
  pulseTime: number;
  devMode: boolean;
  colShiftAnim: number[];
  tutorialHighlightCol: number | null;
  highlightCrates: boolean;
}

export class Renderer {
  public computeLayout(
    width: number,
    height: number,
    cols: number,
    rows: number,
    slotCount: number,
    garageCols: number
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

    // 2. Playable Grid Board (~43% height)
    const boardTop = hudH + 6;
    const maxBoardH = Math.round(height * 0.43);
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
    const railY = boardRect.y + boardRect.h + Math.max(22, Math.round(height * 0.036));
    const railLeft = boardRect.x;
    const railRight = boardRect.x + boardRect.w;

    // 4. Active Slots Row
    const slotsTop = railY + Math.max(26, Math.round(height * 0.042));
    const slotGap = 10;
    const slotW = Math.min(84, Math.floor((maxBoardW - slotGap * (slotCount - 1)) / slotCount));
    const slotH = Math.min(68, Math.max(54, Math.round(height * 0.095)));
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

    // 5. Dynamic garageCols x 2 Vertical-Filling Garage
    const queueTop = slotsTop + slotH + Math.max(10, Math.round(height * 0.015));
    const gGapX = 6;
    const gGapY = 6;
    const gW = Math.min(64, Math.floor((maxBoardW - gGapX * (garageCols - 1)) / garageCols));
    const gH = Math.min(gW, Math.max(44, Math.round(height * 0.076)));
    const gStartX = Math.round((width - (gW * garageCols + gGapX * (garageCols - 1))) / 2);
    const queueTopRects: Rect[] = [];
    const queueBottomRects: Rect[] = [];
    for (let c = 0; c < garageCols; c++) {
      const x = gStartX + c * (gW + gGapX);
      queueTopRects.push({ x, y: queueTop, w: gW, h: gH });
      queueBottomRects.push({ x, y: queueTop + gH + gGapY, w: gW, h: gH });
    }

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
      queueTopRects,
      queueBottomRects,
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

    // Sub-bar pill with remaining bead count per color
    const activeColors = COLOR_ORDER.filter((c) => state.totalsByColor[c] > 0);
    const twoRows = activeColors.length > 4;
    const colsPerRow = twoRows ? Math.ceil(activeColors.length / 2) : Math.max(1, activeColors.length);
    const pillW = Math.min(layout.width - padX * 2, colsPerRow * 74 + 18);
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
      const remaining = Math.max(0, state.totalsByColor[c] - state.collectedByColor[c]);
      this.drawGlossyBead(ctx, cx - 15, cy, twoRows ? 5.2 : 6.2, c);
      ctx.fillStyle = remaining === 0 ? '#86EFAC' : '#E8EEF2';
      ctx.font = `700 ${twoRows ? 10 : 11}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(remaining === 0 ? '✓' : `${remaining}`, cx - 6, cy + 3.5);
    });

    ctx.restore();
  }

  private renderBoard(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const br = layout.boardRect;

    // Outer down-right drop shadow
    ctx.save();
    ctx.fillStyle = 'rgba(8, 15, 24, 0.44)';
    ctx.beginPath();
    ctx.roundRect(br.x + 3, br.y + 6, br.w, br.h, 12);
    ctx.fill();

    // Recessed off-white tray with beveled outer frame
    ctx.fillStyle = '#E8EEF2';
    ctx.strokeStyle = '#6B8299';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(br.x, br.y, br.w, br.h, 12);
    ctx.fill();
    ctx.stroke();

    // Bright top-left rim bevel & dark bottom-right outer bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(br.x + 12, br.y + 1);
    ctx.lineTo(br.x + br.w - 12, br.y + 1);
    ctx.moveTo(br.x + 1, br.y + 12);
    ctx.lineTo(br.x + 1, br.y + br.h - 12);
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

    // Soft inner ambient occlusion (AO) shading so the playfield looks sunken
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(br.x + 1, br.y + 1, br.w - 2, br.h - 2, 11);
    ctx.clip();

    const topAo = ctx.createLinearGradient(0, br.y, 0, br.y + 14);
    topAo.addColorStop(0, 'rgba(15, 28, 42, 0.22)');
    topAo.addColorStop(1, 'rgba(15, 28, 42, 0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(br.x, br.y, br.w, 14);

    const leftAo = ctx.createLinearGradient(br.x, 0, br.x + 12, 0);
    leftAo.addColorStop(0, 'rgba(15, 28, 42, 0.18)');
    leftAo.addColorStop(1, 'rgba(15, 28, 42, 0)');
    ctx.fillStyle = leftAo;
    ctx.fillRect(br.x, br.y, 12, br.h);

    const botLight = ctx.createLinearGradient(0, br.y + br.h - 10, 0, br.y + br.h);
    botLight.addColorStop(0, 'rgba(255, 255, 255, 0)');
    botLight.addColorStop(1, 'rgba(255, 255, 255, 0.45)');
    ctx.fillStyle = botLight;
    ctx.fillRect(br.x, br.y + br.h - 10, br.w, 10);
    ctx.restore();

    // Draw beads & obstacles
    const radius = Math.max(2.5, layout.cellSize * 0.41);
    for (let c = 0; c < state.cols; c++) {
      for (let r = 0; r < state.rows; r++) {
        const bead = state.grid[c][r];
        if (!bead) continue;
        const pos = this.getCellCenter(layout, c, bead.visualY, state.rows);
        if (bead.kind === 'crate') {
          ctx.fillStyle = 'rgba(12, 20, 32, 0.26)';
          const cs = layout.cellSize * 0.84;
          ctx.beginPath();
          ctx.roundRect(pos.x - cs / 2 + 1.6, pos.y - cs / 2 + 2.4, cs, cs, 3);
          ctx.fill();
          this.drawWoodenCrate(ctx, pos.x, pos.y, cs);
          if (state.highlightCrates) {
            const pulse = 0.5 + 0.5 * Math.sin(state.pulseTime * 7);
            ctx.save();
            ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.45})`;
            ctx.lineWidth = 1.6 + pulse * 1.1;
            ctx.shadowColor = 'rgba(250, 204, 21, 0.75)';
            ctx.shadowBlur = 6 + pulse * 6;
            ctx.beginPath();
            ctx.roundRect(pos.x - cs / 2 - 1, pos.y - cs / 2 - 1, cs + 2, cs + 2, 4);
            ctx.stroke();
            ctx.restore();
          }
          continue;
        }

        // Soft down-right drop shadow + tight contact shadow
        ctx.fillStyle = 'rgba(12, 20, 32, 0.26)';
        ctx.beginPath();
        ctx.arc(pos.x + 1.6, pos.y + 2.6, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(10, 18, 28, 0.22)';
        ctx.beginPath();
        ctx.arc(pos.x + 0.6, pos.y + 1.1, radius * 0.96, 0, Math.PI * 2);
        ctx.fill();

        this.drawGlossyBead(ctx, pos.x, pos.y, radius, bead.colorId ?? 'red');
        if (bead.frozen) {
          this.drawIceShell(ctx, pos.x, pos.y, radius);
        }
      }
    }

    ctx.restore();
  }

  private renderRail(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const railH = 16;
    const y = layout.railY - railH / 2;
    const w = layout.railRight - layout.railLeft;

    ctx.save();
    // Down-right drop shadow
    ctx.fillStyle = 'rgba(8, 15, 24, 0.36)';
    ctx.beginPath();
    ctx.roundRect(layout.railLeft + 2, y + 4, w, railH, 5);
    ctx.fill();

    // Beveled brushed steel bar
    const railGrad = ctx.createLinearGradient(0, y, 0, y + railH);
    railGrad.addColorStop(0, '#9FB0C2');
    railGrad.addColorStop(0.45, '#788696');
    railGrad.addColorStop(1, '#4A5868');
    ctx.fillStyle = railGrad;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(layout.railLeft, y, w, railH, 5);
    ctx.fill();
    ctx.stroke();

    // Crisp bright top rim & darker bottom edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(layout.railLeft + 6, y + 1.2);
    ctx.lineTo(layout.railRight - 6, y + 1.2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(12, 20, 32, 0.5)';
    ctx.beginPath();
    ctx.moveTo(layout.railLeft + 6, y + railH - 1);
    ctx.lineTo(layout.railRight - 6, y + railH - 1);
    ctx.stroke();

    // 2 horizontal groove lines
    ctx.strokeStyle = '#4B5968';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(layout.railLeft + 12, layout.railY - 3);
    ctx.lineTo(layout.railRight - 12, layout.railY - 3);
    ctx.moveTo(layout.railLeft + 12, layout.railY + 3);
    ctx.lineTo(layout.railRight - 12, layout.railY + 3);
    ctx.stroke();

    // Beveled riveted brass end-caps
    for (const bx of [layout.railLeft - 2, layout.railRight - 12]) {
      const capGrad = ctx.createLinearGradient(bx, y - 3, bx + 14, y + railH + 3);
      capGrad.addColorStop(0, '#F6D365');
      capGrad.addColorStop(0.5, '#D4A23A');
      capGrad.addColorStop(1, '#8C6618');
      ctx.fillStyle = capGrad;
      ctx.strokeStyle = '#6B4C0E';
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

    // Active sweep range highlight [minCol..maxCol]
    const { minCol, maxCol } = state.activeColBounds;
    const activeLeft = layout.gridOriginX + minCol * layout.cellSize;
    const activeRight = layout.gridOriginX + (maxCol + 1) * layout.cellSize;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(activeLeft, layout.railY - 5, Math.max(4, activeRight - activeLeft), 10);

    // Active sweeping magnets on the rail with squash-and-stretch recoil
    for (const m of state.sweepingMagnets) {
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

      const squash = Math.sin(m.recoil * Math.PI);
      const scaleX = 1 + squash * 0.14;
      const scaleY = 1 - squash * 0.11;
      this.drawHorseshoeMagnet(
        ctx,
        pos.x,
        pos.y,
        24,
        m.colorId,
        `${m.currentCount}/${m.maxCapacity}`,
        m.currentCount,
        m.maxCapacity,
        m.flashMs > 0,
        true,
        scaleX,
        scaleY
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
        state.sweepingMagnets.length === 0 &&
        state.exposedBottomColors.has(mag.colorId);

      ctx.save();
      // Tray drop shadow
      ctx.fillStyle = 'rgba(8, 15, 24, 0.38)';
      ctx.beginPath();
      ctx.roundRect(r.x + 2, r.y + 4, r.w, r.h, 12);
      ctx.fill();

      // Recessed well
      ctx.fillStyle = '#223548';
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 12);
      ctx.fill();

      // Subtle inner top shadow
      ctx.strokeStyle = 'rgba(10, 18, 28, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r.x + 10, r.y + 1.5);
      ctx.lineTo(r.x + r.w - 10, r.y + 1.5);
      ctx.stroke();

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
          ctx.fillText(`SWEEPING: ${mag.currentCount}/${mag.maxCapacity}`, cx, r.y + r.h - 7);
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

  private drawWoodenCrate(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number
  ): void {
    const half = size / 2;
    ctx.save();
    ctx.fillStyle = '#B87D4B';
    ctx.strokeStyle = '#6E4422';
    ctx.lineWidth = Math.max(1, size * 0.1);
    ctx.beginPath();
    ctx.roundRect(cx - half, cy - half, size, size, Math.max(2, size * 0.16));
    ctx.fill();
    ctx.stroke();

    // Inner X cross-brace
    const pad = size * 0.22;
    ctx.strokeStyle = '#8C582D';
    ctx.lineWidth = Math.max(0.8, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(cx - half + pad, cy - half + pad);
    ctx.lineTo(cx + half - pad, cy + half - pad);
    ctx.moveTo(cx + half - pad, cy - half + pad);
    ctx.lineTo(cx - half + pad, cy + half - pad);
    ctx.stroke();

    // Top plank highlight
    ctx.fillStyle = 'rgba(255, 240, 210, 0.28)';
    ctx.fillRect(cx - half + pad * 0.5, cy - half + 1.5, size - pad, Math.max(1.5, size * 0.12));
    ctx.restore();
  }

  private drawIceShell(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.52)';
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = Math.max(0.8, radius * 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Diagonal frost glint lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(0.7, radius * 0.12);
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.45, cy + radius * 0.15);
    ctx.lineTo(cx + radius * 0.15, cy - radius * 0.45);
    ctx.moveTo(cx - radius * 0.1, cy + radius * 0.48);
    ctx.lineTo(cx + radius * 0.48, cy - radius * 0.1);
    ctx.stroke();
    ctx.restore();
  }

  private renderQueue(ctx: CanvasRenderingContext2D, layout: LayoutMetrics, state: RenderState): void {
    const canPick = state.sweepingMagnets.length === 0 && state.activeSlots.some((s) => s === null);

    for (let c = 0; c < layout.queueTopRects.length; c++) {
      const topR = layout.queueTopRects[c];
      const botR = layout.queueBottomRects[c];
      const colQueue = state.queueColumns[c] ?? [];

      // Upper row: selectable slot with drop shadow & top-left highlight rim
      ctx.save();
      ctx.fillStyle = 'rgba(8, 15, 24, 0.36)';
      ctx.beginPath();
      ctx.roundRect(topR.x + 2, topR.y + 4, topR.w, topR.h, 10);
      ctx.fill();

      ctx.fillStyle = 'rgba(20, 34, 48, 0.72)';
      ctx.strokeStyle =
        canPick && colQueue.length > 0 ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = canPick && colQueue.length > 0 ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.roundRect(topR.x, topR.y, topR.w, topR.h, 10);
      ctx.fill();
      ctx.stroke();

      // Lower row: inactive preview slot
      ctx.fillStyle = 'rgba(14, 24, 34, 0.58)';
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.roundRect(botR.x, botR.y, botR.w, botR.h, 10);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (colQueue.length === 0) continue;

      // Clip column strip and animate vertical upward shift on removal
      const shiftY = (state.colShiftAnim[c] ?? 0) * (botR.y - topR.y);
      ctx.save();
      ctx.beginPath();
      ctx.rect(topR.x - 2, topR.y - 2, topR.w + 4, botR.y + botR.h - topR.y + 4);
      ctx.clip();

      const magnetSize = topR.w * 0.28;
      const topMag = colQueue[0];
      if (topMag) {
        ctx.save();
        if (!canPick) ctx.globalAlpha = 0.6;
        this.drawHorseshoeMagnet(
          ctx,
          topR.x + topR.w / 2,
          topR.y + topR.h * 0.45 + shiftY,
          magnetSize,
          topMag.colorId,
          `${topMag.maxCapacity}`,
          0,
          topMag.maxCapacity,
          false
        );
        ctx.restore();
      }

      const botMag = colQueue[1];
      if (botMag) {
        ctx.save();
        ctx.globalAlpha = 0.52;
        this.drawHorseshoeMagnet(
          ctx,
          botR.x + botR.w / 2,
          botR.y + botR.h * 0.45 + shiftY,
          magnetSize * 0.92,
          botMag.colorId,
          `${botMag.maxCapacity}`,
          0,
          botMag.maxCapacity,
          false
        );
        ctx.restore();
      }

      const nextMag = colQueue[2];
      if (nextMag && shiftY > 1) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        this.drawHorseshoeMagnet(
          ctx,
          botR.x + botR.w / 2,
          botR.y + (botR.y - topR.y) + botR.h * 0.45 + shiftY,
          magnetSize * 0.92,
          nextMag.colorId,
          `${nextMag.maxCapacity}`,
          0,
          nextMag.maxCapacity,
          false
        );
        ctx.restore();
      }

      ctx.restore();

      // 2.5D circular hidden-queue count badge at top-right of each column
      const hiddenCount = colQueue.length - 2;
      if (hiddenCount > 0) {
        const bx = topR.x + topR.w - 3;
        const by = topR.y + 3;
        const br = 9.5;
        ctx.save();
        ctx.fillStyle = 'rgba(8, 15, 24, 0.55)';
        ctx.beginPath();
        ctx.arc(bx + 1, by + 2, br, 0, Math.PI * 2);
        ctx.fill();

        const badgeGrad = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, br);
        badgeGrad.addColorStop(0, '#FFFFFF');
        badgeGrad.addColorStop(1, '#E2E8F0');
        ctx.fillStyle = badgeGrad;
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${hiddenCount}`, bx, by + 0.5);
        ctx.restore();
      }

      if (state.tutorialHighlightCol === c && canPick && colQueue.length > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(state.pulseTime * 7);
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.65 + pulse * 0.35})`;
        ctx.lineWidth = 2.5 + pulse * 1.5;
        ctx.shadowColor = 'rgba(250, 204, 21, 0.75)';
        ctx.shadowBlur = 10 + pulse * 8;
        ctx.beginPath();
        ctx.roundRect(topR.x - 2, topR.y - 2, topR.w + 4, topR.h + 4, 12);
        ctx.stroke();

        // Floating "PICK" pill above highlighted garage slot
        const pillW = Math.max(48, topR.w * 0.92);
        const pillH = 18;
        const px = topR.x + topR.w / 2 - pillW / 2;
        const py = topR.y - pillH - 7 - pulse * 3;
        ctx.shadowBlur = 6;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 9);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#182430';
        ctx.font = '900 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('👆 PICK', px + pillW / 2, py + pillH / 2 + 0.5);
        ctx.restore();
      }
    }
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
      const liveMag = state.sweepingMagnets.find((m) => m.id === fb.magnetId);
      if (liveMag) {
        const livePos = this.getRailMagnetPos(layout, liveMag.railCol);
        targetX = livePos.x;
        targetY = livePos.y - 6;
      }
      const t = Math.min(1, fb.t / fb.duration);
      const inv = 1 - t;
      const x = inv * inv * fb.startX + 2 * inv * t * fb.ctrlX + t * t * targetX;
      const y = inv * inv * fb.startY + 2 * inv * t * fb.ctrlY + t * t * targetY;
      const arcHeight = Math.sin(t * Math.PI);
      const scale = 1 + arcHeight * 0.2;

      // Elevated depth shadow offset further downward as the bead lifts toward the camera
      ctx.save();
      ctx.fillStyle = `rgba(8, 15, 24, ${(0.28 - arcHeight * 0.12).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(
        x + 2 + arcHeight * 5,
        y + 3 + arcHeight * 14,
        baseRadius * (0.95 + arcHeight * 0.15),
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();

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

    // 4-stop radial shading for a glossy 3D metallic sphere
    const grad = ctx.createRadialGradient(
      x - radius * 0.34,
      y - radius * 0.36,
      radius * 0.08,
      x,
      y,
      radius
    );
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.18, c.light);
    grad.addColorStop(0.58, c.base);
    grad.addColorStop(1, c.dark);

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#182430';
    ctx.lineWidth = Math.max(0.6, radius * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle dark bottom-right crescent shade
    ctx.strokeStyle = 'rgba(10, 18, 28, 0.32)';
    ctx.lineWidth = Math.max(0.8, radius * 0.16);
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.84, 0.15, Math.PI * 0.72);
    ctx.stroke();

    // Crisp top-left specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.beginPath();
    ctx.ellipse(
      x - radius * 0.33,
      y - radius * 0.35,
      radius * 0.27,
      radius * 0.15,
      -Math.PI / 4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Tiny secondary glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.12, y - radius * 0.52, Math.max(0.6, radius * 0.08), 0, Math.PI * 2);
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
    flashWhite: boolean,
    isActive = false,
    scaleX = 1,
    scaleY = 1
  ): void {
    const c = BEAD_COLORS[colorId];
    const outerR = size;
    const armH = size * 0.52;
    const thickness = size * 0.44;
    const midR = outerR - thickness * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scaleX, scaleY);

    // Down-right drop shadow
    ctx.fillStyle = 'rgba(8, 15, 24, 0.42)';
    ctx.beginPath();
    ctx.arc(3, 5, outerR, 0, Math.PI, false);
    ctx.lineTo(-outerR + 3, -armH + 5);
    ctx.lineTo(-outerR + thickness + 3, -armH + 5);
    ctx.lineTo(-outerR + thickness + 3, 5);
    ctx.arc(3, 5, outerR - thickness, Math.PI, 0, true);
    ctx.lineTo(outerR - thickness + 3, -armH + 5);
    ctx.lineTo(outerR + 3, -armH + 5);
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

    // U-shaped horseshoe body with diagonal metallic bevel gradient
    if (flashWhite) {
      ctx.strokeStyle = '#FFFFFF';
    } else {
      const bodyGrad = ctx.createLinearGradient(-outerR, -armH, outerR, outerR);
      bodyGrad.addColorStop(0, c.light);
      bodyGrad.addColorStop(0.45, c.base);
      bodyGrad.addColorStop(1, c.dark);
      ctx.strokeStyle = bodyGrad;
    }
    ctx.lineWidth = thickness;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(-midR, -armH);
    ctx.lineTo(-midR, 0);
    ctx.arc(0, 0, midR, Math.PI, 0, true);
    ctx.lineTo(midR, -armH);
    ctx.stroke();

    // Bright top-left rim bevel & darker bottom-right edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-outerR + 1.5, -armH);
    ctx.lineTo(-outerR + 1.5, 0);
    ctx.arc(0, 0, outerR - 1.5, Math.PI, Math.PI * 0.45, true);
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

    // Brushed chrome pole tips at top of both arms (with subtle inner glow when active)
    const tipH = size * 0.28;
    for (const sx of [-outerR, outerR - thickness]) {
      if (isActive) {
        const poleGlow = ctx.createRadialGradient(
          sx + thickness / 2,
          -armH - tipH * 0.1,
          1,
          sx + thickness / 2,
          -armH - tipH * 0.1,
          thickness * 1.15
        );
        poleGlow.addColorStop(0, c.glow);
        poleGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = poleGlow;
        ctx.beginPath();
        ctx.arc(sx + thickness / 2, -armH - tipH * 0.1, thickness * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }

      if (flashWhite) {
        ctx.fillStyle = '#FFFFFF';
      } else {
        const tipGrad = ctx.createLinearGradient(sx, -armH - tipH * 0.35, sx + thickness, -armH + tipH * 0.65);
        tipGrad.addColorStop(0, '#F1F5F9');
        tipGrad.addColorStop(0.55, '#CBD5E1');
        tipGrad.addColorStop(1, '#64748B');
        ctx.fillStyle = tipGrad;
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.rect(sx, -armH - tipH * 0.35, thickness, tipH);
      ctx.fill();
      ctx.stroke();

      // Top-left tip highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(sx + 1.5, -armH - tipH * 0.35 + 1.2, thickness - 3, 1.5);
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
