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

---

## 2. Difficulty Scaling Philosophy

### Local Relative Difficulty vs. Global Complexity Trend
Levels use **two orthogonal difficulty dimensions**:
1. **Global Complexity Trend (Level 1 → Level 10):** Grid dimensions (`14×14` → `28×28`), color count (`3` → `7`), Active Slot count (`1` → `3`), and garage width (`2×2` → `5×2`) trend upward across the progression. For example, a late-game `Easy` level can have more colors and a larger board than an early-game `Hard` level.
2. **Local Relative Difficulty Badge (`difficulty`):** Each level carries a relative difficulty rating (`🟢 Easy`, `🟡 Medium`, `🔥 Hard`, `💀 Boss`) shown on the **Level Map** and **Pre-Level Preview** before starting, allowing breather levels (e.g., Lv.6 `Mushroom House` as `Easy`) between tougher tactical puzzles (e.g., Lv.3–4 `Hard`, Lv.10 `Christmas Tree` as `Boss`).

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

- **Main Menu:** Displays completion progress (`X / 10 Levels Completed`), **`▶ PLAY`** (opens Level Map), and **`⚙️ SETTINGS`**.
- **Winding Level Map:** Candy Crush / Chess.com-style S-curve path showing all 10 levels, lock/completion states, and difficulty icon badges (`🟢`, `🟡`, `🔥`, `💀`). Tapping any unlocked node opens a **Pre-Level Preview** with difficulty badge and grid/slot specs.
- **Settings Menu:**
  - **Audio:** Volume slider (`0%–100%`), `Test` SFX button, and Mute toggle.
  - **Developer & Testing (Temporary):** `Developer Mode` toggle (unlocks all levels on the map and shows the in-game `#dev-bar` level switcher) and `Reset Progress`.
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
