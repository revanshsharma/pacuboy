/**
 * TOKEN RUNNER — Entities & AI Pathfinding
 * Implements smooth grid-aligned movement with input buffering for Agent-0,
 * and 4 distinct Rogue AI Bug behaviors (Chase / Scatter / Frightened / Eaten).
 */

import { GRID_COLS, GRID_ROWS } from "./levels.js";

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  none: { x: 0, y: 0 },
};

export const OPPOSITE_DIR = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
  none: "none",
};

export const DIR_ORDER = ["up", "left", "down", "right"];

export function wrapCol(col) {
  return ((col % GRID_COLS) + GRID_COLS) % GRID_COLS;
}

export function isTileWalkable(grid, col, row, { allowGate = false, allowHouse = false } = {}) {
  if (row < 0 || row >= GRID_ROWS) return false;
  const wc = wrapCol(col);
  const ch = grid[row][wc];
  if (ch === "#") return false;
  if (ch === "=" && !allowGate) return false;
  if (ch === "G" && !allowHouse) return false;
  return true;
}

export const BUG_ROSTER = [
  {
    id: "hallucinator",
    name: "HALLUCINATOR",
    role: "Aggressive Chaser",
    color: "#ff3366",
    scatterTarget: { x: GRID_COLS - 2, y: 1 },
    releaseDelay: 0.4,
    houseOffset: { x: 0, y: -1 }, // starts right outside or ready at gate
  },
  {
    id: "loopbot",
    name: "LOOPBOT",
    role: "Predictive Ambusher",
    color: "#00f0ff",
    scatterTarget: { x: 1, y: 1 },
    releaseDelay: 2.2,
    houseOffset: { x: -1, y: 0 },
  },
  {
    id: "overfit",
    name: "OVERFIT",
    role: "Vector Flanker",
    color: "#ffaa00",
    scatterTarget: { x: GRID_COLS - 2, y: GRID_ROWS - 2 },
    releaseDelay: 4.5,
    houseOffset: { x: 0, y: 0 },
  },
  {
    id: "dropout",
    name: "DROPOUT",
    role: "Erratic Roamer",
    color: "#b84dff",
    scatterTarget: { x: 1, y: GRID_ROWS - 2 },
    releaseDelay: 7.0,
    houseOffset: { x: 1, y: 0 },
  },
];

export class Player {
  constructor(spawn) {
    this.spawn = { ...spawn };
    this.reset();
  }

  reset() {
    this.x = this.spawn.x;
    this.y = this.spawn.y;
    this.dir = "left";
    this.nextDir = "left";
    this.facingAngle = Math.PI;
    this.mouthPhase = 0;
    this.moving = false;
  }

  setNextDir(dir) {
    if (DIRS[dir]) {
      this.nextDir = dir;
    }
  }

  update(dt, speed, grid) {
    const step = speed * dt;
    this.moving = false;

    // Instant 180-degree reversal is always allowed mid-corridor
    if (
      this.nextDir !== "none" &&
      this.nextDir === OPPOSITE_DIR[this.dir] &&
      this.dir !== "none"
    ) {
      this.dir = this.nextDir;
    }

    const cx = Math.round(this.x);
    const cy = Math.round(this.y);
    const distToCenter = Math.abs(this.x - cx) + Math.abs(this.y - cy);

    // Check buffered turn near tile center
    if (this.nextDir !== "none" && this.nextDir !== this.dir) {
      const nd = DIRS[this.nextDir];
      if (
        distToCenter <= Math.max(0.24, step * 1.35) &&
        isTileWalkable(grid, cx + nd.x, cy + nd.y)
      ) {
        this.x = wrapCol(cx);
        this.y = cy;
        this.dir = this.nextDir;
      }
    }

    if (this.dir === "none") return;

    const d = DIRS[this.dir];
    const nextX = this.x + d.x * step;
    const nextY = this.y + d.y * step;

    // Check if we would cross or hit an unwalkable tile ahead
    const targetTileX = cx + d.x;
    const targetTileY = cy + d.y;
    const aheadOpen = isTileWalkable(grid, targetTileX, targetTileY);

    if (!aheadOpen) {
      // Stop cleanly at center of current tile
      if (d.x > 0 && nextX >= cx) {
        this.x = cx;
        this.y = cy;
        return;
      }
      if (d.x < 0 && nextX <= cx) {
        this.x = cx;
        this.y = cy;
        return;
      }
      if (d.y > 0 && nextY >= cy) {
        this.x = cx;
        this.y = cy;
        return;
      }
      if (d.y < 0 && nextY <= cy) {
        this.x = cx;
        this.y = cy;
        return;
      }
    }

    this.x = nextX;
    this.y = nextY;
    this.moving = true;

    // Keep perpendicular axis locked cleanly to grid line
    if (d.x !== 0) this.y = cy;
    if (d.y !== 0) this.x = wrapCol(Math.round(this.x));

    // Horizontal tunnel wrapping
    if (this.x < -0.5) this.x += GRID_COLS;
    if (this.x >= GRID_COLS - 0.5) this.x -= GRID_COLS;

    // Update animation & facing
    this.mouthPhase += dt * 14;
    if (this.dir === "right") this.facingAngle = 0;
    else if (this.dir === "down") this.facingAngle = Math.PI / 2;
    else if (this.dir === "left") this.facingAngle = Math.PI;
    else if (this.dir === "up") this.facingAngle = -Math.PI / 2;
  }
}

export class RogueBot {
  constructor(profile, gatePos, houseCenter) {
    this.profile = profile;
    this.id = profile.id;
    this.name = profile.name;
    this.color = profile.color;
    this.scatterTarget = profile.scatterTarget;
    this.gatePos = { ...gatePos };
    this.houseCenter = { ...houseCenter };
    this.reset();
  }

  reset() {
    this.x = this.houseCenter.x + this.profile.houseOffset.x;
    this.y = this.houseCenter.y + this.profile.houseOffset.y;
    // Hallucinator starts just above the firewall gate
    if (this.id === "hallucinator") {
      this.x = this.gatePos.x;
      this.y = this.gatePos.y - 1;
      this.state = "active";
      this.dir = "left";
    } else {
      this.state = "house";
      this.dir = "up";
    }
    this.releaseTimer = this.profile.releaseDelay;
    this.frightTimer = 0;
    this.lastDecisionKey = "";
    this.bobPhase = Math.random() * Math.PI * 2;
  }

  enterFrightened(duration) {
    if (this.state === "eaten" || this.state === "house" || this.state === "exiting") {
      return;
    }
    if (this.state === "active") {
      this.dir = OPPOSITE_DIR[this.dir] || this.dir;
      this.lastDecisionKey = "";
    }
    this.state = "frightened";
    this.frightTimer = duration;
  }

  reverseIfActive() {
    if (this.state === "active") {
      this.dir = OPPOSITE_DIR[this.dir] || this.dir;
      this.lastDecisionKey = "";
    }
  }

  getChaseTarget(player, hallucinator) {
    const px = Math.round(player.x);
    const py = Math.round(player.y);
    const pd = DIRS[player.dir] || DIRS.left;

    switch (this.id) {
      case "hallucinator":
        return { x: px, y: py };

      case "loopbot":
        return { x: px + pd.x * 4, y: py + pd.y * 4 };

      case "overfit": {
        const aheadX = px + pd.x * 2;
        const aheadY = py + pd.y * 2;
        const hx = hallucinator ? Math.round(hallucinator.x) : px;
        const hy = hallucinator ? Math.round(hallucinator.y) : py;
        return {
          x: aheadX + (aheadX - hx),
          y: aheadY + (aheadY - hy),
        };
      }

      case "dropout": {
        const distSq = (this.x - px) ** 2 + (this.y - py) ** 2;
        if (distSq > 49) {
          return { x: px, y: py };
        }
        return this.scatterTarget;
      }

      default:
        return { x: px, y: py };
    }
  }

  update(dt, speeds, grid, player, globalMode, hallucinator) {
    this.bobPhase += dt * 8;

    // 1. Inside spawn house waiting to deploy
    if (this.state === "house") {
      this.releaseTimer -= dt;
      if (this.releaseTimer <= 0) {
        this.state = "exiting";
      }
      return;
    }

    // 2. Exiting through the firewall gate
    if (this.state === "exiting") {
      const targetX = this.gatePos.x;
      const targetY = this.gatePos.y - 1;
      const speed = speeds.ghost * 0.75;
      const step = speed * dt;

      if (Math.abs(this.x - targetX) > 0.05) {
        this.x += Math.sign(targetX - this.x) * Math.min(step, Math.abs(targetX - this.x));
      } else {
        this.x = targetX;
        if (this.y > targetY) {
          this.y -= Math.min(step, this.y - targetY);
        } else {
          this.y = targetY;
          this.state = "active";
          this.dir = Math.random() < 0.5 ? "left" : "right";
          this.lastDecisionKey = "";
        }
      }
      return;
    }

    // 3. Frightened countdown
    if (this.state === "frightened") {
      this.frightTimer -= dt;
      if (this.frightTimer <= 0) {
        this.state = "active";
        this.lastDecisionKey = "";
      }
    }

    // 4. Eaten eyes returning to gate
    if (this.state === "eaten") {
      const dx = this.x - this.gatePos.x;
      const dy = this.y - (this.gatePos.y - 1);
      if (Math.hypot(dx, dy) < 0.35) {
        // Drop back into house and immediately exit
        this.x = this.gatePos.x;
        this.y = this.houseCenter.y;
        this.state = "exiting";
        this.lastDecisionKey = "";
        return;
      }
    }

    // Determine movement speed
    let speed = speeds.ghost;
    if (this.state === "frightened") speed = speeds.fright;
    else if (this.state === "eaten") speed = speeds.eaten;

    const step = speed * dt;
    const d = DIRS[this.dir] || DIRS.left;

    const prevX = this.x;
    const prevY = this.y;
    const nextX = prevX + d.x * step;
    const nextY = prevY + d.y * step;

    const tileX = wrapCol(Math.round(prevX));
    const tileY = Math.round(prevY);

    // Detect crossing or reaching tile center
    const crossedCenter =
      (d.x > 0 && prevX <= tileX && nextX >= tileX) ||
      (d.x < 0 && prevX >= tileX && nextX <= tileX) ||
      (d.y > 0 && prevY <= tileY && nextY >= tileY) ||
      (d.y < 0 && prevY >= tileY && nextY <= tileY) ||
      (Math.abs(prevX - tileX) < 0.04 && Math.abs(prevY - tileY) < 0.04);

    if (crossedCenter) {
      const key = `${tileX},${tileY}`;
      if (this.lastDecisionKey !== key) {
        this.lastDecisionKey = key;
        this.x = tileX;
        this.y = tileY;

        const allowGate = this.state === "eaten";
        const target =
          this.state === "eaten"
            ? { x: this.gatePos.x, y: this.gatePos.y - 1 }
            : this.state === "frightened"
              ? null
              : globalMode === "scatter"
                ? this.scatterTarget
                : this.getChaseTarget(player, hallucinator);

        this.dir = this.chooseNextDir(grid, tileX, tileY, target, allowGate);
        const nd = DIRS[this.dir];
        this.x += nd.x * (step * 0.25);
        this.y += nd.y * (step * 0.25);
        return;
      }
    }

    // Safety check if blocked ahead
    const aheadX = wrapCol(Math.round(this.x) + d.x);
    const aheadY = Math.round(this.y) + d.y;
    const allowGate = this.state === "eaten";
    if (!isTileWalkable(grid, aheadX, aheadY, { allowGate, allowHouse: allowGate })) {
      const cx = wrapCol(Math.round(this.x));
      const cy = Math.round(this.y);
      if (
        (d.x > 0 && nextX >= cx) ||
        (d.x < 0 && nextX <= cx) ||
        (d.y > 0 && nextY >= cy) ||
        (d.y < 0 && nextY <= cy)
      ) {
        this.x = cx;
        this.y = cy;
        this.dir = this.chooseNextDir(grid, cx, cy, this.scatterTarget, allowGate);
        return;
      }
    }

    this.x = nextX;
    this.y = nextY;

    if (this.x < -0.5) this.x += GRID_COLS;
    if (this.x >= GRID_COLS - 0.5) this.x -= GRID_COLS;
  }

  chooseNextDir(grid, cx, cy, target, allowGate) {
    const opp = OPPOSITE_DIR[this.dir];
    const candidates = [];

    for (const dirName of DIR_ORDER) {
      if (dirName === opp) continue;
      const d = DIRS[dirName];
      if (isTileWalkable(grid, cx + d.x, cy + d.y, { allowGate, allowHouse: allowGate })) {
        candidates.push(dirName);
      }
    }

    // Fallback: allow reversing only if truly dead-ended
    if (candidates.length === 0) {
      if (opp && opp !== "none") {
        const od = DIRS[opp];
        if (isTileWalkable(grid, cx + od.x, cy + od.y, { allowGate, allowHouse: allowGate })) {
          return opp;
        }
      }
      return this.dir;
    }

    if (this.state === "frightened" || !target) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    let bestDir = candidates[0];
    let bestDist = Infinity;

    for (const dirName of candidates) {
      const d = DIRS[dirName];
      const nx = cx + d.x;
      const ny = cy + d.y;
      const distSq = (nx - target.x) ** 2 + (ny - target.y) ** 2;
      if (distSq < bestDist) {
        bestDist = distSq;
        bestDir = dirName;
      }
    }
    return bestDir;
  }
}
