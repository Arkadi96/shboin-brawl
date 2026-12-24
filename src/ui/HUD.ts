import { WEAPON_ORDER, WEAPONS } from '../config/weapons';
import type { BotControlKey } from '../game/BotSystem';
import type { GameEngine } from '../game/GameEngine';
import type { GameHudState } from '../game/types';

export class HUD {
  private readonly root: HTMLElement;
  private readonly engine: GameEngine;
  private readonly onOpenMenu: () => void;
  private lastLayoutKey = '';

  private playerHpText: HTMLElement | null = null;
  private playerHpFill: HTMLElement | null = null;
  private playerDmgText: HTMLElement | null = null;
  private aiHpText: HTMLElement | null = null;
  private aiHpFill: HTMLElement | null = null;
  private aiDmgText: HTMLElement | null = null;
  private bannerTitle: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private minimapWrap: HTMLElement | null = null;
  private botCmdPopup: HTMLElement | null = null;
  private minimapCollapseTimer: number | null = null;
  private minimapScrubbing = false;

  constructor(root: HTMLElement, engine: GameEngine, onOpenMenu: () => void) {
    this.root = root;
    this.engine = engine;
    this.onOpenMenu = onOpenMenu;
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'flex' : 'none';
  }

  public update(state: GameHudState): void {
    const ammoKey = WEAPON_ORDER.map((w) => state.playerAmmo[w]).join(',');
    const ctrlKey = state.botControls
      ? state.botCapabilities.map((k) => `${k}:${state.botControls![k] ? 1 : 0}`).join(',')
      : '';
    const layoutKey = [
      state.phase,
      state.activeTool,
      state.turnNumber,
      state.selectedWeapon ?? '',
      state.coins,
      state.playerFloatingInWater ? '1' : '0',
      state.botCommandOpen ? '1' : '0',
      ctrlKey,
      ammoKey,
      state.winner ?? '',
    ].join('|');

    if (layoutKey !== this.lastLayoutKey) {
      this.lastLayoutKey = layoutKey;
      this.rebuild(state);
    }

    this.patchDynamicValues(state);
  }

  private patchDynamicValues(state: GameHudState): void {
    if (this.playerHpText) this.playerHpText.textContent = `${state.playerHp}/${state.playerMaxHp}`;
    if (this.playerHpFill) {
      this.playerHpFill.style.width = `${Math.max(0, (state.playerHp / state.playerMaxHp) * 100)}%`;
    }
    if (this.playerDmgText) {
      const botStr = state.playerBotMaxHp > 0 ? ` • 🤖 ${state.playerBotHp}` : '';
      this.playerDmgText.textContent = `🪙 ${state.coins} • DMG: ${state.playerDamageDealt}${botStr}`;
    }

    if (this.aiHpText) this.aiHpText.textContent = `${state.aiHp}/${state.aiMaxHp}`;
    if (this.aiHpFill) {
      this.aiHpFill.style.width = `${Math.max(0, (state.aiHp / state.aiMaxHp) * 100)}%`;
    }
    if (this.aiDmgText) {
      const botStr = state.aiBotMaxHp > 0 ? `🤖 ${state.aiBotHp} • ` : '';
      this.aiDmgText.textContent = `${botStr}DMG: ${state.aiDamageDealt}`;
    }

    if (this.bannerTitle) {
      if (state.phase === 'PLAYER_TURN') {
        this.bannerTitle.textContent = `${state.turnTimeRemaining}`;
        this.bannerTitle.className = `timer-num ${state.turnTimeRemaining <= 5 ? 'urgent' : ''}`;
      } else {
        this.bannerTitle.textContent = state.bannerText;
        this.bannerTitle.className = 'timer-label';
      }
    }
    if (this.toastEl) {
      if (state.toastText) {
        this.toastEl.textContent = state.toastText;
        this.toastEl.classList.add('visible');
      } else {
        this.toastEl.classList.remove('visible');
      }
    }
    if (this.botCmdPopup && state.botCommandPos) {
      this.botCmdPopup.style.left = `${Math.round(state.botCommandPos.x)}px`;
      this.botCmdPopup.style.top = `${Math.round(state.botCommandPos.y)}px`;
    }
  }

  private rebuild(state: GameHudState): void {
    const wasMinimapExpanded = this.minimapWrap?.classList.contains('expanded') ?? false;
    this.root.innerHTML = '';

    // TOP BAR
    const top = document.createElement('div');
    top.className = 'hud-top';

    const playerCard = document.createElement('div');
    playerCard.className = 'fighter-card player';
    playerCard.innerHTML = `
      <div class="fighter-header"><span>YOU (Lv.${state.playerLevel})</span><span data-el="p-hp"></span></div>
      <div class="hp-track"><div class="hp-fill player" data-el="p-fill"></div></div>
      <div class="dmg-stat" data-el="p-dmg"></div>
    `;

    const center = document.createElement('div');
    center.className = 'center-banner';
    center.innerHTML = `<div class="timer-num" data-el="b-title"></div>`;

    const rightGroup = document.createElement('div');
    rightGroup.className = 'top-right-group';

    const menuBtn = document.createElement('button');
    menuBtn.className = 'btn';
    menuBtn.textContent = 'Menu';
    menuBtn.addEventListener('click', () => this.onOpenMenu());

    const aiCard = document.createElement('div');
    aiCard.className = 'fighter-card ai';
    aiCard.innerHTML = `
      <div class="fighter-header"><span data-el="a-hp"></span><span>ENEMY</span></div>
      <div class="hp-track"><div class="hp-fill ai" data-el="a-fill"></div></div>
      <div class="dmg-stat" data-el="a-dmg"></div>
    `;

    rightGroup.append(menuBtn, aiCard);
    top.append(playerCard, center, rightGroup);
    this.root.appendChild(top);

    this.playerHpText = playerCard.querySelector('[data-el="p-hp"]');
    this.playerHpFill = playerCard.querySelector('[data-el="p-fill"]');
    this.playerDmgText = playerCard.querySelector('[data-el="p-dmg"]');
    this.aiHpText = aiCard.querySelector('[data-el="a-hp"]');
    this.aiHpFill = aiCard.querySelector('[data-el="a-fill"]');
    this.aiDmgText = aiCard.querySelector('[data-el="a-dmg"]');
    this.bannerTitle = center.querySelector('[data-el="b-title"]');

    const toast = document.createElement('div');
    toast.className = 'turn-toast';
    this.toastEl = toast;
    this.root.appendChild(toast);

    // BOTTOM ROW
    const bottomRow = document.createElement('div');
    bottomRow.className = 'hud-bottom-row';

    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    if (state.phase === 'PLAYER_TURN') {
      const shootGroup = document.createElement('div');
      shootGroup.className = 'btn-group';
      const shootLabel = document.createElement('span');
      shootLabel.className = 'cat-label';
      shootLabel.textContent = 'Shoot';
      shootGroup.appendChild(shootLabel);

      for (const wId of WEAPON_ORDER) {
        const cfg = WEAPONS[wId];
        const ammo = state.playerAmmo[wId];
        const btn = document.createElement('button');
        btn.className = `btn compact ${state.selectedWeapon === wId ? 'active' : ''}`;
        btn.disabled = ammo <= 0 || state.playerFloatingInWater;
        const ammoLabel = Number.isFinite(ammo) ? `${ammo}` : '∞';
        btn.innerHTML = `${cfg.shortName} <span class="badge">${ammoLabel}</span>`;
        btn.addEventListener('click', () => this.engine.selectWeapon(wId));
        shootGroup.appendChild(btn);
      }

      const hint = document.createElement('span');
      hint.className = 'hint-text';
      hint.textContent = state.playerFloatingInWater
        ? 'Swim to shore to shoot'
        : state.activeTool === 'SHOOT'
          ? 'Drag back to shoot'
          : 'Swipe L/R move • Up jump';

      const endBtn = document.createElement('button');
      endBtn.className = 'btn warn compact';
      endBtn.textContent = 'End';
      endBtn.addEventListener('click', () => this.engine.endPlayerTurn());

      bottom.append(shootGroup, hint, endBtn);
    } else if (state.phase === 'PROJECTILE_FLIGHT' || state.phase === 'AI_TURN') {
      const waitMsg = document.createElement('div');
      waitMsg.className = 'info-pill';
      waitMsg.textContent =
        state.phase === 'AI_TURN' ? 'Enemy is moving & aiming...' : 'Projectile in flight...';
      bottom.appendChild(waitMsg);
    }

    const minimapWrap = this.createMinimapWidget(wasMinimapExpanded);
    bottomRow.append(bottom, minimapWrap);
    this.root.appendChild(bottomRow);

    this.botCmdPopup = null;
    if (state.botCommandOpen && state.botControls && state.phase === 'PLAYER_TURN') {
      const popup = document.createElement('div');
      popup.className = 'bot-cmd-popup';
      const labels: Record<BotControlKey, string> = {
        engine: '🚀 Engine',
        saw: '✴️ Saw',
        drill: '🔩 Drill',
        chainsaw: '🪚 Chainsaw',
        gas: '☠️ Gas',
        bomb: '💣 Bomb',
      };

      if (state.botCapabilities.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'hint-text';
        empty.textContent = 'No active parts';
        popup.appendChild(empty);
      } else {
        for (const key of state.botCapabilities) {
          const on = state.botControls[key];
          const btn = document.createElement('button');
          btn.className = `btn compact ${on ? 'primary' : ''}`;
          btn.textContent = `${labels[key]}: ${on ? 'ON' : 'OFF'}`;
          btn.addEventListener('click', () => this.engine.togglePlayerBotControl(key));
          popup.appendChild(btn);
        }
      }

      const closeBtn = document.createElement('button');
      closeBtn.className = 'btn compact';
      closeBtn.textContent = '✕';
      closeBtn.addEventListener('click', () => this.engine.closeBotCommand());
      popup.appendChild(closeBtn);

      this.botCmdPopup = popup;
      this.root.appendChild(popup);
    }

    if (state.phase === 'GAME_OVER') {
      const overlay = document.createElement('div');
      overlay.className = 'gameover-overlay';
      const title =
        state.winner === 'player' ? 'VICTORY!' : state.winner === 'ai' ? 'DEFEAT' : 'DRAW';
      const deltaStr =
        state.coinDelta > 0
          ? `+${state.coinDelta} 🪙`
          : state.coinDelta < 0
            ? `${state.coinDelta} 🪙`
            : '0 🪙';
      overlay.innerHTML = `
        <div class="gameover-card">
          <h1>${title}</h1>
          <p>${state.winReason}${state.leveledUp ? ` • <strong>LEVEL UP! (Lv.${state.playerLevel})</strong>` : ''}</p>
          <div class="gameover-stats">
            <div><strong>You</strong><br/>HP: ${state.playerHp}<br/>DMG: ${state.playerDamageDealt}</div>
            <div><strong>Rewards</strong><br/>${deltaStr}<br/>+${state.xpGain} XP</div>
            <div><strong>Enemy</strong><br/>HP: ${state.aiHp}<br/>DMG: ${state.aiDamageDealt}</div>
          </div>
          <div class="btn-group" style="justify-content:center">
            <button class="btn primary" data-el="play-again">Play Again</button>
            <button class="btn" data-el="main-menu">Main Menu</button>
          </div>
        </div>
      `;
      overlay.querySelector('[data-el="play-again"]')?.addEventListener('click', () => {
        this.engine.initMatch(false);
      });
      overlay.querySelector('[data-el="main-menu"]')?.addEventListener('click', () => {
        this.onOpenMenu();
      });
      this.root.appendChild(overlay);
    }
  }

  private createMinimapWidget(startExpanded: boolean): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = `minimap-wrap ${startExpanded ? 'expanded' : ''}`;
    this.minimapWrap = wrap;

    const tab = document.createElement('button');
    tab.className = 'minimap-tab';
    tab.textContent = '🗺 Map';

    const canvas = document.createElement('canvas');
    canvas.className = 'minimap-canvas';
    canvas.width = 210;
    canvas.height = 78;
    this.engine.setMinimapCanvas(canvas);

    const expandAndScheduleCollapse = () => {
      wrap.classList.add('expanded');
      if (this.minimapCollapseTimer !== null) {
        window.clearTimeout(this.minimapCollapseTimer);
      }
      this.minimapCollapseTimer = window.setTimeout(() => {
        if (!this.minimapScrubbing) {
          wrap.classList.remove('expanded');
        }
      }, 2500);
    };

    wrap.addEventListener('pointerenter', expandAndScheduleCollapse);
    tab.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      expandAndScheduleCollapse();
    });

    const scrubAt = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const normX = (e.clientX - rect.left) / Math.max(1, rect.width);
      this.engine.scrubCameraFromMinimap(normX);
    };

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      this.minimapScrubbing = true;
      expandAndScheduleCollapse();
      scrubAt(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.minimapScrubbing) return;
      expandAndScheduleCollapse();
      scrubAt(e);
    });
    const endScrub = () => {
      this.minimapScrubbing = false;
      expandAndScheduleCollapse();
    };
    canvas.addEventListener('pointerup', endScrub);
    canvas.addEventListener('pointercancel', endScrub);

    wrap.append(tab, canvas);
    return wrap;
  }
}
