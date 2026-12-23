import { SKINS, type SkinCategory } from '../config/skins';
import type { ProfileStore } from '../game/ProfileStore';
import type { AppScreen } from '../game/types';

export interface MenuCallbacks {
  onPlay: () => void;
  onScreenChange: (screen: AppScreen) => void;
}

export class MenuOverlay {
  private readonly root: HTMLElement;
  private readonly store: ProfileStore;
  private readonly callbacks: MenuCallbacks;

  private screen: AppScreen = 'MENU';
  private storeTab: SkinCategory = 'hat';
  private collectionTab: SkinCategory = 'hat';

  constructor(root: HTMLElement, store: ProfileStore, callbacks: MenuCallbacks) {
    this.root = root;
    this.store = store;
    this.callbacks = callbacks;

    this.store.subscribe(() => {
      if (this.screen !== 'GAME') {
        this.render();
      }
    });

    this.render();
  }

  public show(screen: AppScreen): void {
    this.screen = screen;
    this.callbacks.onScreenChange(screen);
    this.render();
  }

  private render(): void {
    if (this.screen === 'GAME') {
      this.root.innerHTML = '';
      this.root.style.display = 'none';
      return;
    }

    this.root.style.display = 'flex';
    const profile = this.store.getProfile();

    if (this.screen === 'MENU') {
      this.root.innerHTML = `
        <div class="menu-panel">
          <div class="menu-header">
            <div>
              <h1 class="game-logo">SHBOIN BRAWL</h1>
              <div class="menu-sub">2D Tactical Fort & Ragdoll Arena • v0.4</div>
            </div>
            <div class="coin-pill">🪙 ${profile.coins} &nbsp;•&nbsp; W ${profile.wins} / L ${profile.losses}</div>
          </div>
          <div class="menu-grid">
            <button class="menu-btn play" data-action="play">⚔️ Play PvC</button>
            <button class="menu-btn" data-action="store">🛒 Store</button>
            <button class="menu-btn" data-action="collection">🎒 Collection</button>
            <button class="menu-btn" data-action="settings">⚙️ Settings</button>
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="play"]')?.addEventListener('click', () => {
        this.show('GAME');
        this.callbacks.onPlay();
      });
      this.root.querySelector('[data-action="store"]')?.addEventListener('click', () => {
        this.show('STORE');
      });
      this.root.querySelector('[data-action="collection"]')?.addEventListener('click', () => {
        this.show('COLLECTION');
      });
      this.root.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
        this.show('SETTINGS');
      });
      return;
    }

    if (this.screen === 'STORE') {
      const items = SKINS.filter((s) => s.category === this.storeTab);
      this.root.innerHTML = `
        <div class="menu-panel wide">
          <div class="menu-header">
            <h2>🛒 Store</h2>
            <div class="menu-header-right">
              <span class="coin-pill">🪙 ${profile.coins}</span>
              <button class="btn" data-action="back">Back</button>
            </div>
          </div>
          <div class="tab-row">
            ${this.renderCategoryTabs(this.storeTab)}
          </div>
          <div class="items-grid">
            ${items
              .map((item) => {
                const owned = profile.ownedSkins.includes(item.id);
                const canAfford = profile.coins >= item.price;
                return `
                  <div class="skin-card">
                    <div class="skin-swatch" style="background:${item.previewColor}"></div>
                    <div class="skin-info">
                      <div class="skin-name">${item.name}</div>
                      <div class="skin-desc">${item.description}</div>
                    </div>
                    <button
                      class="btn ${owned ? '' : canAfford ? 'primary' : ''}"
                      data-buy="${item.id}"
                      ${owned || !canAfford ? 'disabled' : ''}
                    >
                      ${owned ? 'Owned' : `🪙 ${item.price}`}
                    </button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => this.show('MENU'));
      this.root.querySelectorAll<HTMLElement>('[data-cat]').forEach((el) => {
        el.addEventListener('click', () => {
          this.storeTab = el.dataset.cat as SkinCategory;
          this.render();
        });
      });
      this.root.querySelectorAll<HTMLElement>('[data-buy]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.dataset.buy!;
          this.store.buySkin(id);
        });
      });
      return;
    }

    if (this.screen === 'COLLECTION') {
      const items = SKINS.filter(
        (s) => s.category === this.collectionTab && profile.ownedSkins.includes(s.id)
      );
      const equippedId = profile.equipped[this.collectionTab];

      this.root.innerHTML = `
        <div class="menu-panel wide">
          <div class="menu-header">
            <h2>🎒 Collection</h2>
            <div class="menu-header-right">
              <span class="coin-pill">Equipped: ${equippedId ? SKINS.find((s) => s.id === equippedId)?.name : 'None'}</span>
              <button class="btn" data-action="back">Back</button>
            </div>
          </div>
          <div class="tab-row">
            ${this.renderCategoryTabs(this.collectionTab)}
          </div>
          <div class="items-grid">
            ${
              items.length === 0
                ? `<div class="empty-msg">No items owned in this category yet. Visit the Store!</div>`
                : items
                    .map((item) => {
                      const isEquipped = equippedId === item.id;
                      return `
                        <div class="skin-card">
                          <div class="skin-swatch" style="background:${item.previewColor}"></div>
                          <div class="skin-info">
                            <div class="skin-name">${item.name}</div>
                            <div class="skin-desc">${item.description}</div>
                          </div>
                          <button
                            class="btn ${isEquipped ? 'active' : 'primary'}"
                            data-equip="${item.id}"
                          >
                            ${isEquipped ? 'Unequip' : 'Equip'}
                          </button>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => this.show('MENU'));
      this.root.querySelectorAll<HTMLElement>('[data-cat]').forEach((el) => {
        el.addEventListener('click', () => {
          this.collectionTab = el.dataset.cat as SkinCategory;
          this.render();
        });
      });
      this.root.querySelectorAll<HTMLElement>('[data-equip]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.dataset.equip!;
          const next = equippedId === id ? null : id;
          this.store.equipSkin(this.collectionTab, next);
        });
      });
      return;
    }

    if (this.screen === 'SETTINGS') {
      this.root.innerHTML = `
        <div class="menu-panel">
          <div class="menu-header">
            <h2>⚙️ Settings</h2>
            <button class="btn" data-action="back">Back</button>
          </div>
          <div class="settings-list">
            <div class="setting-row">
              <span>Show Aim Trajectory</span>
              <button class="btn ${profile.settings.showTrajectory ? 'primary' : ''}" data-action="toggle-traj">
                ${profile.settings.showTrajectory ? 'ON' : 'OFF'}
              </button>
            </div>
            <div class="setting-row">
              <span>Turn Timer</span>
              <div class="btn-group">
                ${[15, 20, 30]
                  .map(
                    (sec) =>
                      `<button class="btn ${profile.settings.turnTimeSec === sec ? 'active' : ''}" data-turntime="${sec}">${sec}s</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="setting-row">
              <span>Reset Coins & Skins</span>
              <button class="btn warn" data-action="reset">Reset Profile</button>
            </div>
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => this.show('MENU'));
      this.root.querySelector('[data-action="toggle-traj"]')?.addEventListener('click', () => {
        this.store.updateSettings({ showTrajectory: !profile.settings.showTrajectory });
      });
      this.root.querySelectorAll<HTMLElement>('[data-turntime]').forEach((el) => {
        el.addEventListener('click', () => {
          this.store.updateSettings({ turnTimeSec: Number(el.dataset.turntime) });
        });
      });
      this.root.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
        this.store.resetProfile();
      });
    }
  }

  private renderCategoryTabs(active: SkinCategory): string {
    const cats: Array<{ id: SkinCategory; label: string }> = [
      { id: 'hat', label: 'Hats' },
      { id: 'accessory', label: 'Accessories' },
      { id: 'outfit', label: 'Outfits' },
    ];
    return cats
      .map(
        (c) =>
          `<button class="btn ${active === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
      )
      .join('');
  }
}
