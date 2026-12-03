# TOKEN RUNNER — Game Design Document (AI Hackathon Edition)

## 1. High Concept
**Token Runner** is a neon cyber-arcade maze game where you pilot **Agent-0**, an autonomous AI model racing through live neural server clusters to harvest **Training Tokens** while evading four distinct **Rogue AI Bugs**. Collecting corner **GPU Super-Prompts** triggers **Alignment Mode**, turning the tables so you can debug the rogue agents for escalating combo multipliers.

---

## 2. Core Gameplay Loop
1. **Harvest**: Navigate grid-aligned neural corridors (`WASD`, Arrow keys, swipe, or D-pad) with input-buffered cornering to collect all Training Tokens (`10 pts`).
2. **Align & Counter-Attack**: Grab any of the 4 corner GPU Super-Prompts (`50 pts`) to flip Rogue Bugs into vulnerable **Alignment Mode** (`200 → 400 → 800 → 1600 pts` combo chain).
3. **Capitalize on Drops**: Twice per stage (at 35% and 70% completion), a stage-themed hackathon bonus item spawns in the central lane for 10 seconds.
4. **Converge & Scale**: Clear every token to converge the model and advance through 5 distinct architectures, unlocking **Endless Overclock Mode** after Stage 05.

---

## 3. Enemy AI Architecture (`src/entities.js`)
Each Rogue Bug runs a 4-state FSM (`house` → `exiting` → `active [scatter/chase]` ↔ `frightened` → `eaten`) synchronized to a per-stage Scatter/Chase wave schedule:

| Agent | Color | Role | Chase Heuristic | Scatter Corner |
| :--- | :--- | :--- | :--- | :--- |
| **Hallucinator** | Crimson (`#ff3366`) | Aggressive Chaser | Targets Agent-0's exact current tile | Top-Right `(19, 1)` |
| **LoopBot** | Cyan (`#00f0ff`) | Predictive Ambusher | Targets 4 tiles ahead of Agent-0's heading | Top-Left `(1, 1)` |
| **Overfit** | Amber (`#ffaa00`) | Vector Flanker | Reflects Hallucinator's position across 2 tiles ahead of Agent-0 | Bottom-Right `(19, 21)` |
| **Dropout** | Violet (`#b84dff`) | Erratic Roamer | Chases Agent-0 when >7 tiles away; retreats to scatter corner when close | Bottom-Left `(1, 21)` |

---

## 4. Level Progression & Topologies (`src/levels.js`)
All 5 stages use validated `21 × 23` tilemaps with zero dead-ends and 100% token reachability:

1. **Stage 01 — Localhost Sandbox** (`#00f0ff` Neon Cyan)
   - *Design*: Balanced single-tunnel starter lab; generous `7.5s` Alignment window.
   - *Bonus*: Espresso Shot ☕ (`100 pts`)
2. **Stage 02 — Training Cluster** (`#a855f7` Neural Violet)
   - *Design*: Dual horizontal warp buses linking distributed compute rack loops.
   - *Bonus*: RTX Cluster ⚡ (`300 pts`)
3. **Stage 03 — Attention Matrix** (`#10b981` Tensor Emerald)
   - *Design*: Open central cross-attention plaza with fast vertical flank corridors.
   - *Bonus*: LoRA Adapter 💎 (`500 pts`)
4. **Stage 04 — Latent Labyrinth** (`#f59e0b` Embedding Gold)
   - *Design*: Tight multi-loop embedding maze with twin escape tunnels and shorter `4.5s` Alignment window.
   - *Bonus*: Clean Dataset 📦 (`700 pts`)
5. **Stage 05 — Demo Day Finals** (`#ff3366` Overclock Crimson)
   - *Design*: High-speed production grid with rapid scatter/chase wave transitions and `3.8s` Alignment window.
   - *Bonus*: Hackathon Trophy 🏆 (`1000 pts`)

---

## 5. Procedural Sound Design (`src/audio.js`)
Built entirely with the **Web Audio API** (zero external MP3/WAV dependencies):
- **Token Chomp**: Alternating dual-pitch filtered triangle waka-synth.
- **GPU Super-Prompt**: 6-note rising sawtooth arpeggio.
- **Bug Debugged**: Ascending FM square/triangle zap scaled by combo multiplier (`200 → 1600`).
- **Bonus Item**: Sparkling 4-note harmonic sine triad.
- **Adaptive Bassline / Siren**: Background pulse that accelerates when `<25%` tokens remain, and shifts to a shimmering warble during Alignment Mode.
- **Boot / Converged / Crash**: Custom cyber-arcade fanfares and descending glitch pitch-drop on context overflow.

---

## 6. Running Locally
Because the game uses ES Modules (`<script type="module">`), serve the directory over any local static HTTP server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.
