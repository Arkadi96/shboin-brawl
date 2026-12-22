import { BLOCK_ORDER, BLOCKS } from '../config/blocks';
import { WEAPON_ORDER, WEAPONS } from '../config/weapons';
import type { GameEngine } from '../game/GameEngine';
import type { GameHudState } from '../game/types';

export class HUD {
  private readonly root: HTMLElement;
  private readonly engine: GameEngine;
  private lastLayoutKey = '';

  // Dynamic elements updated in-place to avoid breaking active touch holds
  private playerHpText: HTMLElement | null = null;
  private playerHpFill: HTMLElement | null = null;
  private playerDmgText: HTMLElement | null = null;
  private aiHpText: HTMLElement | null = null;
  private aiHpFill: HTMLElement | null = null;
  private aiDmgText: HTMLElement | null = null;
  private bannerTitle: HTMLElement | null = null;
  private bannerSub: HTMLElement | null = null;
  private prepTimerEl: HTMLElement | null = null;
  private staminaEl: HTMLElement | null = null;

  constructor(root: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.engine = engine;
  }

  public update(state: GameHudState): void {
    const ammoKey = WEAPON_ORDER.map((w) => state.playerAmmo[w]).join(',');
    const layoutKey = [
      state.phase,
      state.turnMode,
      state.turnNumber,
      state.selectedBlock,
      state.selectedWeapon,
      state.overviewActive ? '1' : '0',
      state.canUndoPrep ? '1' : '0',
      state.budget,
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
    if (this.playerDmgText) this.playerDmgText.textContent = `DMG: ${state.playerDamageDealt}`;

    if (this.aiHpText) this.aiHpText.textContent = `${state.aiHp}/${state.aiMaxHp}`;
    if (this.aiHpFill) {
      this.aiHpFill.style.width = `${Math.max(0, (state.aiHp / state.aiMaxHp) * 100)}%`;
    }
    if (this.aiDmgText) this.aiDmgText.textContent = `DMG: ${state.aiDamageDealt}`;

    if (this.bannerTitle) this.bannerTitle.textContent = state.bannerText;
    if (this.bannerSub) {
      this.bannerSub.textContent =
        state.phase === 'PREP'
          ? `Prep Phase • ${state.prepTimeRemaining}s`
          : `Turn ${state.turnNumber}/${state.maxTurns}`;
    }
    if (this.prepTimerEl) {
      this.prepTimerEl.textContent = `⏱ ${state.prepTimeRemaining}s • 💰 ${state.budget}`;
    }
    if (this.staminaEl) {
      this.staminaEl.textContent = `Stamina: ${state.moveStamina}/${state.maxMoveStamina}`;
    }
  }

  private rebuild(state: GameHudState): void {
    this.root.innerHTML = '';

    // TOP BAR
    const top = document.createElement('div');
    top.className = 'hud-top';

    const playerCard = document.createElement('div');
    playerCard.className = 'fighter-card player';
    playerCard.innerHTML = `
      <div class="fighter-header"><span>YOU</span><span data-el="p-hp"></span></div>
      <div class="hp-track"><div class="hp-fill player" data-el="p-fill"></div></div>
      <div class="dmg-stat" data-el="p-dmg"></div>
    `;

    const center = document.createElement('div');
    center.className = 'center-banner';
    center.innerHTML = `
      <div class="banner-title" data-el="b-title"></div>
      <div class="banner-sub" data-el="b-sub"></div>
    `;

    const rightGroup = document.createElement('div');
    rightGroup.className = 'top-right-group';

    const mapBtn = document.createElement('button');
    mapBtn.className = `btn ${state.overviewActive ? 'active' : ''}`;
    mapBtn.textContent = state.overviewActive ? 'Focus' : 'Map';
    mapBtn.addEventListener('click', () => this.engine.toggleOverview());

    const aiCard = document.createElement('div');
    aiCard.className = 'fighter-card ai';
    aiCard.innerHTML = `
      <div class="fighter-header"><span data-el="a-hp"></span><span>ENEMY</span></div>
      <div class="hp-track"><div class="hp-fill ai" data-el="a-fill"></div></div>
      <div class="dmg-stat" data-el="a-dmg"></div>
    `;

    rightGroup.append(mapBtn, aiCard);
    top.append(playerCard, center, rightGroup);
    this.root.appendChild(top);

    // Cache dynamic refs
    this.playerHpText = playerCard.querySelector('[data-el="p-hp"]');
    this.playerHpFill = playerCard.querySelector('[data-el="p-fill"]');
    this.playerDmgText = playerCard.querySelector('[data-el="p-dmg"]');
    this.aiHpText = aiCard.querySelector('[data-el="a-hp"]');
    this.aiHpFill = aiCard.querySelector('[data-el="a-fill"]');
    this.aiDmgText = aiCard.querySelector('[data-el="a-dmg"]');
    this.bannerTitle = center.querySelector('[data-el="b-title"]');
    this.bannerSub = center.querySelector('[data-el="b-sub"]');

    // BOTTOM BAR
    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    if (state.phase === 'PREP') {
      const blocksGroup = document.createElement('div');
      blocksGroup.className = 'btn-group';
      for (const bId of BLOCK_ORDER) {
        const cfg = BLOCKS[bId];
        const btn = document.createElement('button');
        btn.className = `btn ${state.selectedBlock === bId ? 'active' : ''}`;
        btn.innerHTML = `${cfg.name} <span class="badge">${cfg.cost}</span>`;
        btn.disabled = state.budget < cfg.cost;
        btn.addEventListener('click', () => this.engine.selectBlock(bId));
        blocksGroup.appendChild(btn);
      }

      const timerPill = document.createElement('div');
      timerPill.className = 'info-pill';
      this.prepTimerEl = timerPill;

      const actionsGroup = document.createElement('div');
      actionsGroup.className = 'btn-group';

      const undoBtn = document.createElement('button');
      undoBtn.className = 'btn';
      undoBtn.textContent = 'Undo';
      undoBtn.disabled = !state.canUndoPrep;
      undoBtn.addEventListener('click', () => this.engine.undoPrepBlock());

      const startBtn = document.createElement('button');
      startBtn.className = 'btn primary';
      startBtn.textContent = 'Start Battle';
      startBtn.addEventListener('click', () => this.engine.startBattleFromPrep());

      actionsGroup.append(undoBtn, startBtn);
      bottom.append(blocksGroup, timerPill, actionsGroup);
      this.root.appendChild(bottom);
      return;
    }

    if (state.phase === 'PLAYER_TURN') {
      const modeTabs = document.createElement('div');
      modeTabs.className = 'btn-group';

      const modes: Array<{ id: 'ATTACK' | 'MOVE' | 'BUILD'; label: string }> = [
        { id: 'ATTACK', label: 'Attack' },
        { id: 'MOVE', label: 'Move' },
        { id: 'BUILD', label: 'Build' },
      ];
      for (const m of modes) {
        const btn = document.createElement('button');
        btn.className = `btn ${state.turnMode === m.id ? 'active' : ''}`;
        btn.textContent = m.label;
        btn.addEventListener('click', () => this.engine.setTurnMode(m.id));
        modeTabs.appendChild(btn);
      }

      const detailGroup = document.createElement('div');
      detailGroup.className = 'btn-group';

      if (state.turnMode === 'ATTACK') {
        for (const wId of WEAPON_ORDER) {
          const cfg = WEAPONS[wId];
          const ammo = state.playerAmmo[wId];
          const btn = document.createElement('button');
          btn.className = `btn ${state.selectedWeapon === wId ? 'active' : ''}`;
          btn.disabled = ammo <= 0;
          const ammoLabel = Number.isFinite(ammo) ? `${ammo}` : '∞';
          btn.innerHTML = `${cfg.shortName} <span class="badge">${ammoLabel}</span>`;
          btn.addEventListener('click', () => this.engine.selectWeapon(wId));
          detailGroup.appendChild(btn);
        }

        const hint = document.createElement('span');
        hint.className = 'hint-text';
        hint.textContent = 'Drag back to aim & release';
        bottom.append(modeTabs, detailGroup, hint);
      } else if (state.turnMode === 'MOVE') {
        const leftBtn = document.createElement('button');
        leftBtn.className = 'btn';
        leftBtn.textContent = '◀ Left';
        leftBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.engine.setMoveDirection(-1);
        });
        leftBtn.addEventListener('pointerup', () => this.engine.setMoveDirection(0));
        leftBtn.addEventListener('pointercancel', () => this.engine.setMoveDirection(0));
        leftBtn.addEventListener('pointerleave', () => this.engine.setMoveDirection(0));

        const rightBtn = document.createElement('button');
        rightBtn.className = 'btn';
        rightBtn.textContent = 'Right ▶';
        rightBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.engine.setMoveDirection(1);
        });
        rightBtn.addEventListener('pointerup', () => this.engine.setMoveDirection(0));
        rightBtn.addEventListener('pointercancel', () => this.engine.setMoveDirection(0));
        rightBtn.addEventListener('pointerleave', () => this.engine.setMoveDirection(0));

        const jumpBtn = document.createElement('button');
        jumpBtn.className = 'btn warn';
        jumpBtn.textContent = 'Jump';
        jumpBtn.addEventListener('click', () => this.engine.triggerJump());

        const stamina = document.createElement('span');
        stamina.className = 'info-pill';
        this.staminaEl = stamina;

        const doneBtn = document.createElement('button');
        doneBtn.className = 'btn primary';
        doneBtn.textContent = 'Done';
        doneBtn.addEventListener('click', () => this.engine.finishUtilityAction());

        detailGroup.append(leftBtn, rightBtn, jumpBtn, stamina, doneBtn);
        bottom.append(modeTabs, detailGroup);
      } else {
        // BUILD mode
        for (const bId of BLOCK_ORDER) {
          const cfg = BLOCKS[bId];
          const btn = document.createElement('button');
          btn.className = `btn ${state.selectedBlock === bId ? 'active' : ''}`;
          btn.innerHTML = `${cfg.name} <span class="badge">${cfg.cost}</span>`;
          btn.disabled = state.budget < cfg.cost;
          btn.addEventListener('click', () => this.engine.selectBlock(bId));
          detailGroup.appendChild(btn);
        }

        const budgetEl = document.createElement('span');
        budgetEl.className = 'info-pill';
        budgetEl.textContent = `💰 ${state.budget}`;

        const doneBtn = document.createElement('button');
        doneBtn.className = 'btn primary';
        doneBtn.textContent = 'Done';
        doneBtn.addEventListener('click', () => this.engine.finishUtilityAction());

        detailGroup.append(budgetEl, doneBtn);
        bottom.append(modeTabs, detailGroup);
      }

      this.root.appendChild(bottom);
      return;
    }

    if (state.phase === 'PROJECTILE_FLIGHT' || state.phase === 'AI_TURN') {
      const waitMsg = document.createElement('div');
      waitMsg.className = 'info-pill';
      waitMsg.textContent =
        state.phase === 'AI_TURN' ? 'Enemy is planning their move...' : 'Projectile in flight...';
      bottom.appendChild(waitMsg);
      this.root.appendChild(bottom);
      return;
    }

    if (state.phase === 'GAME_OVER') {
      const overlay = document.createElement('div');
      overlay.className = 'gameover-overlay';
      const title =
        state.winner === 'player' ? 'VICTORY!' : state.winner === 'ai' ? 'DEFEAT' : 'DRAW';
      overlay.innerHTML = `
        <div class="gameover-card">
          <h1>${title}</h1>
          <p>${state.winReason}</p>
          <div class="gameover-stats">
            <div><strong>You</strong><br/>HP: ${state.playerHp}<br/>DMG: ${state.playerDamageDealt}</div>
            <div><strong>Enemy</strong><br/>HP: ${state.aiHp}<br/>DMG: ${state.aiDamageDealt}</div>
          </div>
          <button class="btn primary" data-el="play-again">Play Again</button>
        </div>
      `;
      const playAgainBtn = overlay.querySelector('[data-el="play-again"]');
      playAgainBtn?.addEventListener('click', () => this.engine.initMatch());
      this.root.appendChild(overlay);
    }
  }
}
