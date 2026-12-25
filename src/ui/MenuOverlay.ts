import { calculateBotStats } from '../config/botParts';
import { MAPS, type MapDefinition } from '../config/maps';
import { SKINS, type SkinCategory } from '../config/skins';
import { xpForNextLevel, type ProfileStore } from '../game/ProfileStore';
import type { AppScreen } from '../game/types';
import { WorkshopOverlay } from './WorkshopOverlay';

export interface MenuCallbacks {
  onPlay: (botId: string, mapId: string) => void;
  onLaunch3DLab: () => void;
  onScreenChange: (screen: AppScreen) => void;
}

export class MenuOverlay {
  private readonly root: HTMLElement;
  private readonly store: ProfileStore;
  private readonly callbacks: MenuCallbacks;
  private readonly workshop: WorkshopOverlay;

  private screen: AppScreen = 'MENU';
  private storeTab: SkinCategory = 'hat';
  private collectionTab: SkinCategory = 'hat';
  private pendingMap: MapDefinition = MAPS[0];
  private matchStatusText = 'Looking for match...';
  private botSelectSec = 15;
  private matchTimerId: number | null = null;
  private selectIntervalId: number | null = null;

  constructor(root: HTMLElement, store: ProfileStore, callbacks: MenuCallbacks) {
    this.root = root;
    this.store = store;
    this.callbacks = callbacks;
    this.workshop = new WorkshopOverlay(this.root, this.store, () => this.show('MENU'));

    this.store.subscribe(() => {
      if (this.screen !== 'GAME' && this.screen !== 'GARAGE') {
        this.render();
      }
    });

    this.render();
  }

  private clearFlowTimers(): void {
    if (this.matchTimerId !== null) {
      window.clearTimeout(this.matchTimerId);
      this.matchTimerId = null;
    }
    if (this.selectIntervalId !== null) {
      window.clearInterval(this.selectIntervalId);
      this.selectIntervalId = null;
    }
  }

  public show(screen: AppScreen): void {
    this.clearFlowTimers();
    this.screen = screen;
    this.callbacks.onScreenChange(screen);

    if (screen === 'MATCHMAKING') {
      this.pendingMap = MAPS[Math.floor(Math.random() * MAPS.length)];
      this.matchStatusText = 'Looking for match...';
      this.render();
      this.matchTimerId = window.setTimeout(() => {
        if (this.screen !== 'MATCHMAKING') return;
        this.matchStatusText = 'Match Found! Preparing battlefield...';
        this.render();
        this.matchTimerId = window.setTimeout(() => {
          if (this.screen === 'MATCHMAKING') {
            this.show('BOT_SELECT');
          }
        }, 900);
      }, 1000);
      return;
    }

    if (screen === 'BOT_SELECT') {
      this.botSelectSec = 15;
      this.selectIntervalId = window.setInterval(() => {
        this.botSelectSec -= 1;
        const badge = this.root.querySelector('[data-el="pick-timer"]');
        if (badge) badge.textContent = `⏱ ${Math.max(0, this.botSelectSec)}s`;
        if (this.botSelectSec <= 0) {
          this.clearFlowTimers();
          const autoId = this.store.getMostPlayedBotId();
          this.store.setActiveBot(autoId);
          this.show('GAME');
          this.callbacks.onPlay(autoId, this.pendingMap.id);
        }
      }, 1000);
    }

    if (screen === 'GARAGE') {
      this.root.style.display = 'flex';
      this.workshop.open();
      return;
    }
    this.render();
  }

  private render(): void {
    if (this.screen === 'GAME' || this.screen === 'LAB_3D') {
      this.root.innerHTML = '';
      this.root.style.display = 'none';
      return;
    }

    this.root.style.display = 'flex';
    const profile = this.store.getProfile();
    const nextXp = xpForNextLevel(profile.level);
    const xpPct = Math.min(100, Math.round((profile.xp / nextXp) * 100));

    if (this.screen === 'MENU') {
      this.root.innerHTML = `
        <div class="menu-panel">
          <div class="menu-header">
            <div>
              <h1 class="game-logo">SHBOIN BRAWL</h1>
              <div class="menu-sub">2D Tactical Fort & Bot Arena • v1.3</div>
            </div>
            <div class="profile-pills">
              <div class="coin-pill">Lv.${profile.level} (${profile.xp}/${nextXp} XP) • 🪙 ${profile.coins}</div>
              <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
            </div>
          </div>
          <div class="menu-grid">
            <button class="menu-btn play" data-action="play">⚔️ Play PvC</button>
            <button class="menu-btn" data-action="lab3d" style="border-color:#38bdf8;color:#7dd3fc">🧪 3D FPV Lab</button>
            <button class="menu-btn" data-action="garage">🔧 Garage</button>
            <button class="menu-btn" data-action="records">📊 Records</button>
            <button class="menu-btn" data-action="store">🛒 Store</button>
            <button class="menu-btn" data-action="collection">🎒 Collection</button>
            <button class="menu-btn" data-action="settings">⚙️ Settings</button>
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="play"]')?.addEventListener('click', () => this.show('MATCHMAKING'));
      this.root.querySelector('[data-action="lab3d"]')?.addEventListener('click', () => {
        this.show('LAB_3D');
        this.callbacks.onLaunch3DLab();
      });
      this.root.querySelector('[data-action="garage"]')?.addEventListener('click', () => this.show('GARAGE'));
      this.root.querySelector('[data-action="records"]')?.addEventListener('click', () => this.show('RECORDS'));
      this.root.querySelector('[data-action="store"]')?.addEventListener('click', () => this.show('STORE'));
      this.root.querySelector('[data-action="collection"]')?.addEventListener('click', () => this.show('COLLECTION'));
      this.root.querySelector('[data-action="settings"]')?.addEventListener('click', () => this.show('SETTINGS'));
      return;
    }

    if (this.screen === 'MATCHMAKING') {
      this.root.innerHTML = `
        <div class="menu-panel" style="text-align:center">
          <h2 style="margin:0 0 8px;color:#fde047">⚔️ Matchmaking</h2>
          <p style="margin:0 0 16px;font-size:15px;color:#cbd5e1">${this.matchStatusText}</p>
          <button class="btn compact" data-action="cancel">Cancel</button>
        </div>
      `;
      this.root.querySelector('[data-action="cancel"]')?.addEventListener('click', () => this.show('MENU'));
      return;
    }

    if (this.screen === 'BOT_SELECT') {
      const m = this.pendingMap;
      const lakesLabel = m.initialLakes.length === 1 ? '1 Lake' : `${m.initialLakes.length} Lakes`;
      const mostPlayedId = this.store.getMostPlayedBotId();
      this.root.innerHTML = `
        <div class="menu-panel wide">
          <div class="menu-header">
            <h2>🤖 Choose Your Robot</h2>
            <div class="menu-header-right">
              <span class="coin-pill" data-el="pick-timer">⏱ ${this.botSelectSec}s</span>
              <button class="btn compact" data-action="garage">🔧 Garage</button>
              <button class="btn compact" data-action="back">Back</button>
            </div>
          </div>

          <div class="map-preview-card" style="background:linear-gradient(135deg, ${m.skyTop}, ${m.skyMid}, ${m.terrainTopColor})">
            <div>
              <div class="map-preview-label">BATTLEFIELD FOUND</div>
              <div class="map-preview-name">${m.name}</div>
            </div>
            <div class="map-preview-meta">${lakesLabel} • Auto-picks default on 0s</div>
          </div>

          <div class="items-grid">
            ${profile.blueprints
              .map((bp) => {
                const stats = calculateBotStats(bp, profile.partUpgrades);
                const st = profile.botStats[bp.id];
                const wr =
                  st && st.matches > 0
                    ? `${Math.round((st.wins / st.matches) * 100)}% WR (${st.matches})`
                    : '0 matches';
                const isDefault = bp.id === mostPlayedId;
                const desc =
                  bp.parts.length === 0
                    ? `Empty (Solo Fight) • ${wr}`
                    : `❤️ ${stats.hp} • ⚔️ ${stats.damage} • 🚀 ${stats.speed} • ${wr}`;
                return `
                  <div class="skin-card">
                    <div class="skin-info">
                      <div class="skin-name">${bp.name} ${isDefault ? '⭐ Default' : ''}</div>
                      <div class="skin-desc">${desc}</div>
                    </div>
                    <button class="btn primary compact" data-fight="${bp.id}">FIGHT!</button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => this.show('MENU'));
      this.root.querySelector('[data-action="garage"]')?.addEventListener('click', () => this.show('GARAGE'));
      this.root.querySelectorAll<HTMLElement>('[data-fight]').forEach((el) => {
        el.addEventListener('click', () => {
          const id = el.dataset.fight!;
          this.store.setActiveBot(id);
          this.show('GAME');
          this.callbacks.onPlay(id, this.pendingMap.id);
        });
      });
      return;
    }

    if (this.screen === 'RECORDS') {
      this.root.innerHTML = `
        <div class="menu-panel wide">
          <div class="menu-header">
            <h2>📊 Records & Bot Stats</h2>
            <div class="menu-header-right">
              <span class="coin-pill">Lv.${profile.level} • W ${profile.wins} / L ${profile.losses}</span>
              <button class="btn compact" data-action="back">Back</button>
            </div>
          </div>
          <div class="records-section">
            <h3>Robot Win Rates</h3>
            <div class="items-grid">
              ${profile.blueprints
                .map((bp) => {
                  const st = profile.botStats[bp.id] ?? { wins: 0, losses: 0, draws: 0, matches: 0 };
                  const wr = st.matches > 0 ? Math.round((st.wins / st.matches) * 100) : 0;
                  return `
                    <div class="skin-card">
                      <div class="skin-info">
                        <div class="skin-name">${bp.name}</div>
                        <div class="skin-desc">${st.wins}W / ${st.losses}L / ${st.draws}D (${wr}% Win Rate)</div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <h3 style="margin-top:12px">Recent Matches (Last 20)</h3>
            <div class="history-list">
              ${
                profile.matchHistory.length === 0
                  ? `<div class="empty-msg">No matches played yet.</div>`
                  : profile.matchHistory
                      .map(
                        (m) => `
                          <div class="history-row ${m.result}">
                            <span><strong>${m.result.toUpperCase()}</strong> • ${m.botName} • ${m.mapName}</span>
                            <span>DMG ${m.damageDealt} • ${m.coinDelta >= 0 ? `+${m.coinDelta}` : m.coinDelta} 🪙 • +${m.xpGain} XP</span>
                          </div>
                        `
                      )
                      .join('')
              }
            </div>
          </div>
        </div>
      `;

      this.root.querySelector('[data-action="back"]')?.addEventListener('click', () => this.show('MENU'));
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
              <button class="btn compact" data-action="back">Back</button>
            </div>
          </div>
          <div class="tab-row">${this.renderCategoryTabs(this.storeTab)}</div>
          <div class="items-grid">
            ${items
              .map((item) => {
                const owned = profile.ownedSkins.includes(item.id);
                const canAfford = profile.coins >= item.price;
                return `
                  <div class="skin-card">
                    <div class="skin-preview">${this.renderSkinIconSvg(item.id)}</div>
                    <div class="skin-info">
                      <div class="skin-name">${item.name}</div>
                      <div class="skin-desc">${item.description}</div>
                    </div>
                    <button
                      class="btn compact ${owned ? '' : canAfford ? 'primary' : ''}"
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
          this.store.buySkin(el.dataset.buy!);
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
              <button class="btn compact" data-action="back">Back</button>
            </div>
          </div>
          <div class="tab-row">${this.renderCategoryTabs(this.collectionTab)}</div>
          <div class="items-grid">
            ${
              items.length === 0
                ? `<div class="empty-msg">No items owned in this category yet. Visit the Store!</div>`
                : items
                    .map((item) => {
                      const isEquipped = equippedId === item.id;
                      return `
                        <div class="skin-card">
                          <div class="skin-preview">${this.renderSkinIconSvg(item.id)}</div>
                          <div class="skin-info">
                            <div class="skin-name">${item.name}</div>
                            <div class="skin-desc">${item.description}</div>
                          </div>
                          <button class="btn compact ${isEquipped ? 'active' : 'primary'}" data-equip="${item.id}">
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
            <button class="btn compact" data-action="back">Back</button>
          </div>
          <div class="settings-list">
            <div class="setting-row">
              <span>Show Aim Trajectory</span>
              <button class="btn compact ${profile.settings.showTrajectory ? 'primary' : ''}" data-action="toggle-traj">
                ${profile.settings.showTrajectory ? 'ON' : 'OFF'}
              </button>
            </div>
            <div class="setting-row">
              <span>Turn Timer</span>
              <div class="btn-group">
                ${[15, 20, 30]
                  .map(
                    (sec) =>
                      `<button class="btn compact ${profile.settings.turnTimeSec === sec ? 'active' : ''}" data-turntime="${sec}">${sec}s</button>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="setting-row">
              <span>Developer Mode (Test Everything)</span>
              <button class="btn compact primary" data-action="dev-mode">🛠️ +99,999 🪙 & Lv.20</button>
            </div>
            <div class="setting-row">
              <span>Reset Coins & Skins</span>
              <button class="btn compact warn" data-action="reset">Reset Profile</button>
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
      this.root.querySelector('[data-action="dev-mode"]')?.addEventListener('click', () => {
        this.store.enableDevMode();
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
          `<button class="btn compact ${active === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
      )
      .join('');
  }

  private renderSkinIconSvg(id: string): string {
    switch (id) {
      case 'hat_cap':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><path d="M9 22a11 11 0 0 1 22 0z" fill="#f59e0b"/><rect x="16" y="20" width="18" height="5" rx="2" fill="#d97706"/></svg>`;
      case 'hat_bandana':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="7" y="16" width="26" height="8" rx="2" fill="#dc2626"/><path d="M8 18L2 12l3 8z" fill="#b91c1c"/></svg>`;
      case 'hat_ushanka':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="8" y="10" width="24" height="14" rx="4" fill="#92400e"/><rect x="8" y="20" width="6" height="12" rx="2" fill="#78350f"/><rect x="26" y="20" width="6" height="12" rx="2" fill="#78350f"/></svg>`;
      case 'hat_helmet':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><path d="M7 24a13 13 0 0 1 26 0z" fill="#64748b" stroke="#334155" stroke-width="2"/><rect x="6" y="23" width="28" height="4" rx="2" fill="#475569"/></svg>`;
      case 'hat_crown':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><polygon points="6,29 6,13 14,20 20,9 26,20 34,13 34,29" fill="#eab308" stroke="#fef08a" stroke-width="1.5"/></svg>`;
      case 'acc_mustache':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><path d="M6 23c3-6 9-6 14-1 5-5 11-5 14 1-4 4-9 4-14 0-5 4-10 4-14 0z" fill="#78350f"/></svg>`;
      case 'acc_shades':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="5" y="16" width="12" height="8" rx="2" fill="#020617" stroke="#94a3b8" stroke-width="1.5"/><rect x="23" y="16" width="12" height="8" rx="2" fill="#020617" stroke="#94a3b8" stroke-width="1.5"/><line x1="17" y1="19" x2="23" y2="19" stroke="#94a3b8" stroke-width="2"/></svg>`;
      case 'acc_visor':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="6" y="15" width="28" height="10" rx="3" fill="#06b6d4" stroke="#cffafe" stroke-width="2"/></svg>`;
      case 'acc_cape':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><path d="M13 8h14l6 25H7z" fill="#e11d48" stroke="#fda4af" stroke-width="1.5"/></svg>`;
      case 'outfit_camo':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="10" y="7" width="20" height="26" rx="4" fill="#4d7c0f"/><rect x="13" y="11" width="6" height="6" fill="#1a2e05"/><rect x="21" y="20" width="6" height="7" fill="#365314"/></svg>`;
      case 'outfit_ninja':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="10" y="7" width="20" height="26" rx="4" fill="#1e293b" stroke="#475569" stroke-width="1.5"/><rect x="10" y="21" width="20" height="4" fill="#dc2626"/></svg>`;
      case 'outfit_gold':
        return `<svg viewBox="0 0 40 40" width="36" height="36"><rect x="10" y="7" width="20" height="26" rx="4" fill="#eab308" stroke="#fef08a" stroke-width="2"/><rect x="14" y="11" width="12" height="18" fill="none" stroke="#fef9c3" stroke-width="1.5"/></svg>`;
      default:
        return `<svg viewBox="0 0 40 40" width="36" height="36"><circle cx="20" cy="20" r="10" fill="#94a3b8"/></svg>`;
    }
  }
}
