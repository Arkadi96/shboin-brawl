import {
  BOT_PART_ORDER,
  PART_CATALOG,
  PART_LIMITS,
  calculateBotStats,
  getPartTierSpec,
  type BlueprintPart,
  type BotBlueprint,
  type BotPartType,
} from '../config/botParts';
import type { ProfileStore } from '../game/ProfileStore';

export class WorkshopOverlay {
  private readonly root: HTMLElement;
  private readonly store: ProfileStore;
  private readonly onBack: () => void;

  private activeSlotIdx = 0;
  private workingBp: BotBlueprint | null = null;
  private redoStack: BlueprintPart[] = [];
  private selectedPart: BotPartType = 'frame';
  private dragStart: { x: number; y: number } | null = null;
  private dragEnd: { x: number; y: number } | null = null;
  private canvas: HTMLCanvasElement | null = null;

  constructor(root: HTMLElement, store: ProfileStore, onBack: () => void) {
    this.root = root;
    this.store = store;
    this.onBack = onBack;
  }

  public open(): void {
    const profile = this.store.getProfile();
    const idx = profile.blueprints.findIndex((b) => b.id === profile.activeBotId);
    this.activeSlotIdx = idx >= 0 ? idx : 0;
    this.loadWorkingSlot();
    this.render();
  }

  private loadWorkingSlot(): void {
    const bps = this.store.getProfile().blueprints;
    const src = bps[this.activeSlotIdx] ?? bps[0];
    this.workingBp = JSON.parse(JSON.stringify(src)) as BotBlueprint;
    this.redoStack = [];
  }

  private countPart(type: BotPartType): number {
    if (!this.workingBp) return 0;
    return this.workingBp.parts.filter((p) => p.type === type).length;
  }

  public render(): void {
    if (!this.workingBp) return;
    const profile = this.store.getProfile();
    const bp = this.workingBp;
    const stats = calculateBotStats(bp, profile.partUpgrades);
    const botStat = profile.botStats[bp.id];
    const winRate =
      botStat && botStat.matches > 0
        ? `${Math.round((botStat.wins / botStat.matches) * 100)}% (${botStat.wins}W/${botStat.matches})`
        : 'No matches';

    this.root.innerHTML = `
      <div class="menu-panel workshop-panel">
        <div class="menu-header">
          <h2>🔧 Robot Garage</h2>
          <div class="menu-header-right">
            <span class="coin-pill">Lv.${profile.level} • 🪙 ${profile.coins}</span>
            <button class="btn compact" data-action="back">Back</button>
          </div>
        </div>

        <div class="workshop-body">
          <div class="workshop-left">
            <div class="slot-row">
              ${profile.blueprints
                .map(
                  (b, i) =>
                    `<button class="btn compact ${i === this.activeSlotIdx ? 'active' : ''}" data-slot="${i}">${b.name}</button>`
                )
                .join('')}
            </div>

            <div class="bot-meta-row">
              <input class="bot-name-input" type="text" maxlength="18" value="${bp.name}" data-el="name-input" />
              <div class="bot-stats-pills">
                <span>❤️ ${stats.hp}</span>
                <span>⚔️ ${stats.damage}</span>
                <span>🚀 ${stats.speed}</span>
                <span>📊 ${winRate}</span>
              </div>
            </div>

            <canvas class="workshop-canvas" width="420" height="200" data-el="bp-canvas"></canvas>

            <div class="slot-row">
              <button class="btn compact" data-action="undo" ${bp.parts.length === 0 ? 'disabled' : ''}>Undo</button>
              <button class="btn compact" data-action="redo" ${this.redoStack.length === 0 ? 'disabled' : ''}>Redo</button>
              <button class="btn compact" data-action="clear" ${bp.parts.length === 0 ? 'disabled' : ''}>Clear</button>
              <button class="btn primary compact" data-action="save">Save & Use</button>
            </div>
          </div>

          <div class="workshop-right">
            <div class="parts-list">
              ${BOT_PART_ORDER.map((type) => {
                const def = PART_CATALOG[type];
                const curTier = profile.partUpgrades[type] ?? 0;
                const nextTier = curTier < 5 ? def.tiers[curTier] : null;
                const count = this.countPart(type);
                const maxCount = PART_LIMITS[type];
                const locked = curTier === 0;
                const curSpec = curTier > 0 ? getPartTierSpec(type, curTier) : null;
                const canUpgrade =
                  nextTier !== null &&
                  profile.level >= nextTier.reqLevel &&
                  profile.coins >= nextTier.cost;

                return `
                  <div class="part-row ${this.selectedPart === type ? 'selected' : ''}">
                    <button class="btn compact part-select" data-select="${type}" ${locked || count >= maxCount ? 'disabled' : ''}>
                      ${def.icon} ${def.label} <span class="badge">${count}/${maxCount}</span>
                    </button>
                    <div class="part-tier-info">
                      <div><strong>${curSpec ? `T${curTier}: ${curSpec.name}` : 'Locked'}</strong></div>
                      <div class="part-sub">${
                        nextTier
                          ? `Next: ${nextTier.name} (Lv.${nextTier.reqLevel}, 🪙${nextTier.cost})`
                          : 'MAX TIER'
                      }</div>
                    </div>
                    ${
                      nextTier
                        ? `<button class="btn compact ${canUpgrade ? 'primary' : ''}" data-upgrade="${type}" ${!canUpgrade ? 'disabled' : ''}>
                            ${locked ? `Buy 🪙${nextTier.cost}` : `Up 🪙${nextTier.cost}`}
                          </button>`
                        : `<span class="badge">MAX</span>`
                    }
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.onBack();
    });

    this.root.querySelectorAll<HTMLElement>('[data-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        this.activeSlotIdx = Number(el.dataset.slot);
        this.loadWorkingSlot();
        this.render();
      });
    });

    const nameInput = this.root.querySelector<HTMLInputElement>('[data-el="name-input"]');
    nameInput?.addEventListener('input', () => {
      if (this.workingBp) this.workingBp.name = nameInput.value.trim() || 'My Bot';
    });

    this.root.querySelectorAll<HTMLElement>('[data-select]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedPart = el.dataset.select as BotPartType;
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-upgrade]').forEach((el) => {
      el.addEventListener('click', () => {
        const type = el.dataset.upgrade as BotPartType;
        if (this.store.upgradePart(type)) {
          this.selectedPart = type;
          this.render();
        }
      });
    });

    this.root.querySelector('[data-action="undo"]')?.addEventListener('click', () => {
      if (this.workingBp && this.workingBp.parts.length > 0) {
        const popped = this.workingBp.parts.pop()!;
        this.redoStack.push(popped);
        this.render();
      }
    });

    this.root.querySelector('[data-action="redo"]')?.addEventListener('click', () => {
      if (this.workingBp && this.redoStack.length > 0) {
        const restored = this.redoStack.pop()!;
        this.workingBp.parts.push(restored);
        this.render();
      }
    });

    this.root.querySelector('[data-action="clear"]')?.addEventListener('click', () => {
      if (this.workingBp) {
        this.workingBp.parts = [];
        this.redoStack = [];
        this.render();
      }
    });

    this.root.querySelector('[data-action="save"]')?.addEventListener('click', () => {
      if (this.workingBp) {
        this.store.saveBlueprint(this.workingBp);
        this.store.setActiveBot(this.workingBp.id);
        this.render();
      }
    });

    this.canvas = this.root.querySelector<HTMLCanvasElement>('[data-el="bp-canvas"]');
    if (this.canvas) {
      this.bindCanvas(this.canvas);
      this.drawBlueprint();
    }
  }

  private bindCanvas(canvas: HTMLCanvasElement): void {
    const toLocal = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
      const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
      // Map canvas center (210, 115) -> bot local (0, 0), scale 1.4x
      return {
        x: Math.round((sx - 210) / 1.4),
        y: Math.round((sy - 115) / 1.4),
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      const pt = toLocal(e);
      if (this.store.getProfile().partUpgrades[this.selectedPart] <= 0) return;
      if (this.countPart(this.selectedPart) >= PART_LIMITS[this.selectedPart]) return;

      canvas.setPointerCapture(e.pointerId);
      this.dragStart = pt;
      this.dragEnd = pt;
      this.drawBlueprint();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragStart) return;
      this.dragEnd = toLocal(e);
      this.drawBlueprint();
    });

    const end = () => {
      if (!this.dragStart || !this.dragEnd || !this.workingBp) return;
      const s = this.dragStart;
      const d = this.dragEnd;
      this.dragStart = null;
      this.dragEnd = null;

      this.redoStack = [];
      if (this.selectedPart === 'frame') {
        const dist = Math.hypot(d.x - s.x, d.y - s.y);
        const part: BlueprintPart =
          dist >= 16
            ? { type: 'frame', x: s.x, y: s.y, x2: d.x, y2: d.y }
            : { type: 'frame', x: s.x - 45, y: s.y, x2: s.x + 45, y2: s.y };
        this.workingBp.parts.push(part);
      } else {
        this.workingBp.parts.push({ type: this.selectedPart, x: s.x, y: s.y });
      }
      this.render();
    };

    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  private drawBlueprint(): void {
    if (!this.canvas || !this.workingBp) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    const upgrades = this.store.getProfile().partUpgrades;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(210, 115);
    ctx.scale(1.4, 1.4);

    // Ground reference line
    ctx.strokeStyle = '#475569';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(-140, 32);
    ctx.lineTo(140, 32);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const p of this.workingBp.parts) {
      const spec = getPartTierSpec(p.type, Math.max(1, upgrades[p.type] || 1));
      if (p.type === 'frame') {
        const x2 = p.x2 ?? p.x + 80;
        const y2 = p.y2 ?? p.y;
        ctx.strokeStyle = spec.color;
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      } else if (p.type === 'tank_tread') {
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x - 18, p.y - 6, 36, 12, 6);
        ctx.fill();
        ctx.stroke();
      } else if (p.type === 'drill') {
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(p.x - 10, p.y - 5);
        ctx.lineTo(p.x + 12, p.y);
        ctx.lineTo(p.x - 10, p.y + 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.type === 'chainsaw') {
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x - 13, p.y - 4, 26, 8, 3);
        ctx.fill();
        ctx.stroke();
      } else if (p.type === 'gas') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(p.x - 6, p.y - 8, 12, 16);
        ctx.fillStyle = spec.color;
        ctx.fillRect(p.x - 4, p.y - 5, 8, 10);
      } else {
        ctx.fillStyle = spec.color;
        ctx.strokeStyle = spec.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.type === 'wheel' || p.type === 'saw' ? 12 : 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (this.dragStart && this.dragEnd && this.selectedPart === 'frame') {
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.dragStart.x, this.dragStart.y);
      ctx.lineTo(this.dragEnd.x, this.dragEnd.y);
      ctx.stroke();
    }

    ctx.restore();
  }
}
