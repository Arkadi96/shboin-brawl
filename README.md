# Magnet Sweep (Playable Demo)

A portrait `9:16` 2D casual puzzle game built with **TypeScript**, **HTML5 Canvas**, and **Vite** (designed for mobile touchscreens and future Unity porting).

---

## 1. Core Gameplay Architecture

### Deterministic Grid & Whole-Picture Row Drops (`MagnetGame.ts`)
- **No `Rigidbody2D` bead physics:** The board is a deterministic `grid[col][row]` array where `row = 0` is the bottom-most row directly above the magnet rail.
- **Lowest-Bead Column Pulls:** Magnets pull the lowest remaining bead in any column (`getLowestBeadInColumn(col)`), leaving cleared cells empty (`null`) instead of dropping individual columns.
- **Whole-Picture Shift:** `collapseEmptyBottomRows()` shifts the entire picture down by 1 row only when the entire bottom row (`row = 0`) is empty.

### Fill-All-Slots Simultaneous Wave Turns
- **Wave Launch:** Picking magnets from the garage places them into Active Slots. Once all Active Slots are filled (or only 1 magnet remains in the garage, which is auto-filled via `autoFillSingleRemainingIfReady()`), `startWaveTurn()` launches all slotted magnets onto the rail simultaneously from spread-out starting positions.
- **Active Column Bounds (`[minCol, maxCol]`):** `getActiveColumnBounds()` tracks the leftmost and rightmost non-empty columns so magnets sweep only across the active figure width, skipping empty side padding.
- **Chaotic Early Ejection:** Magnets sweep across `[minCol, maxCol]` and look 1–4 columns ahead for early bead ejection with varied Bezier flight durations (`0.14s–0.34s`) that home into the moving magnet.
- **Partial First-Pass Guarantee (`partialFirstPass`):** Magnets starting in the middle of `[minCol, maxCol]` reverse once if their first half-pass pulls `0` beads so every magnet inspects the full active width before parking.

### Dynamic `garageCols × 2` Vertical-Filling Garage
- Each level defines `garageCols` (`2` to `5` columns) with **2 visible rows**:
  - **Upper Row:** Selectable magnets (`queueTopRects`).
  - **Lower Row:** Inactive preview magnets (`queueBottomRects`) showing what is queued next in each column.
- Removing a magnet from column `c` shifts that column vertically upward (`colShiftAnim[c]`), pulling the next magnet in that column into the upper row.
- **Queue Count Badge:** Each garage column with hidden queued magnets (`colQueue.length > 2`) displays a 2.5D white circular badge at its top-right corner showing how many invisible magnets remain waiting behind the 2 visible rows, and disappears when none are hidden.

---

## 2. Difficulty Scaling Philosophy

### Local Relative Difficulty vs. Global Complexity Trend
Levels use **two orthogonal difficulty dimensions**:
1. **Global Complexity Trend (Level 1 → Level 20):** Grid dimensions (`14×14` → `30×30`), color count (`3` → `7`), Active Slot count (`1` → `3`), and garage width (`2×2` → `5×2`) trend upward across the progression. For example, a late-game `Easy` level can have more colors and a larger board than an early-game `Hard` level.
2. **Local Relative Difficulty Badge (`difficulty`):** Each level carries a relative difficulty rating (`🟢 Easy`, `🟡 Medium`, `🔥 Hard`, `💀 Boss`) shown on the **Level Map** and **Pre-Level Preview** before starting, allowing breather levels (e.g., Lv.6 `Mushroom House`, Lv.14 `Cupcake` as `Easy`) between tougher tactical puzzles (e.g., Lv.10 `Christmas Tree` and Lv.20 `Grand Castle` as `Boss`).

### Wooden Crates & Easy Intro / Occasional Pacing (Level 11+)
- **Wooden Crates (`kind: 'crate'`, `'X'` in level art):** Introduced on **Level 11 (`Anchor`, 16×16 Easy)** right after the clean Chapter 1 Boss (**Level 10 `Christmas Tree`**). Crates block their column (they cannot be pulled directly by magnets) and shatter automatically when any orthogonally adjacent bead (`left`, `right`, `up`, `down`) is pulled (`+25` score).
- **Easy Intro & Occasional Pacing Rule:** Every new obstruction or bonus is introduced on an **Easy, simple-drawing level** with a tutorial, followed by mandatory use on the next couple of levels (Levels 11–13: `Anchor`, `Owl`, `Lighthouse`), then mixed occasionally with clean breather levels (Levels 14–20: crates on `Knight Shield`, `Royal Crown`, `Octopus`, `Grand Castle`; clean on `Cupcake`, `Desert Cactus`, `Hot Air Balloon`).
- **First-Move Tutorial System:** Levels with `tutorialId` display a compact 2.5D tutorial banner (`seenTutorials` persisted in `localStorage`) explaining the new item, glowing the crates on the board, and highlighting the suggested first garage magnet (`👆 PICK`) until the player taps a magnet.

### Why `slotCount < colorCount` Matters
Every level has strictly fewer Active Slots than colors (`slotCount < colorCount`). Picking buried colors or oversized capacities too early fills the limited slots with parked magnets and causes **Slot Deadlock**.

---

## 3. Solvability & Capacity Generation (`levels.ts`)

1. **Varied Capacities (`variedCap`):** Magnets are split around `splitSize` using a multiplier cycle (`[1.28, 0.82, 1.12, 0.74, 1.18, 0.88]`) with consecutive-chunk differentiation so players must choose between distinct capacities rather than identical chunks.
2. **Order-Independent Layer Clearing (`generateExactMagnetQueue`):** At each step, the generator selects an exposed color and emits varied-capacity chunks summing to its entire currently reachable layer (`targetLayer = fullReachable`) before moving to the next uncovered color. This prevents leftover beads from blocking deeper layers under chaotic early-ejection sweeps.
3. **Dynamic End-Game Full Capacities:**
   - In `generateExactMagnetQueue`, when `<= 2` unallocated colors remain, remaining beads of each color are emitted as full-capacity magnets instead of cropped chunks.
   - At runtime, `consolidateEndGameQueue()` merges duplicate queued magnets of the same color whenever `<= 2` colors remain on the board and enough free slots exist.

---

## 4. Menus, Persistence & Settings (`main.ts`, `SoundFX.ts`)

- **Main Menu:** Displays total Stars/Coins, **`▶ PLAY`**, **`🗺️ LEVELS`**, **`🛍️ SHOP`**, **`🚫 NO ADS`**, and **`⚙️`** Settings.
- **2.5D Winding Level Map:** Bottom-to-top S-curve path showing all 20 levels with Chapter 1 (`Level 10`) & Chapter 2 (`Level 20`) milestone banners, lock/completion states, and difficulty badges (`🟢`, `🟡`, `🔥`, `💀`). Tapping any unlocked node opens a **Pre-Level Preview** with difficulty badge, feature tag (e.g. `📦 Wood Crates`), and grid/slot specs.
- **Settings Menu:**
  - **Audio:** Volume slider (`0%–100%`), `Test` SFX button, and Mute toggle.
  - **Developer & Testing (Temporary):** `Developer Mode` toggle (unlocks all levels on the map, shows the in-game `#dev-bar` level switcher, and enables **`🛠️ Edit Level`** in Pause to paint/erase beads, toggle Wooden Crates or Ice Freeze, adjust Slots/Garage/Grid Size, regenerate magnet logic with `🔄`, edit individual queued magnets in the expandable **`🧲 Queue`** window, **`💾 Save`** custom levels to `localStorage`, reset, or copy ASCII art) and `Reset Progress`.
- **Persistence:** Stored in `localStorage` under key `magnet_sweep_state_v1` (`completedLevels`, `volume`, `muted`, `devMode`).

---

## 5. Development & Deployment

```bash
cd /home/arkadih/workspace/shboin-brawl
npm install
npm run dev              # Local dev server
npx tsc --noEmit         # TypeScript strict typecheck
npm run build            # Production build -> dist/
```

Deploy to GitHub Pages by committing and pushing to `main` (GitHub Actions workflow builds and publishes `dist/`).
