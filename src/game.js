/**
 * TOKEN RUNNER — AI Hackathon Arcade Engine
 * Manages state transitions, collision physics, particles, HUD sync, and Canvas rendering.
 */

import { LEVELS, GRID_COLS, GRID_ROWS } from "./levels.js";
import { SoundEngine } from "./audio.js";
import { Player, RogueBot, BUG_ROSTER, DIRS, wrapCol } from "./entities.js";

const TILE_SIZE = 28;
const CANVAS_W = GRID_COLS * TILE_SIZE;
const CANVAS_H = GRID_ROWS * TILE_SIZE;
const HIGH_SCORE_KEY = "token_runner_high_score";

export class TokenRunnerGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;

    this.sound = new SoundEngine();

    // DOM references
    this.ui = {
      score: document.getElementById("hud-score"),
      highScore: document.getElementById("hud-high-score"),
      level: document.getElementById("hud-level"),
      levelName: document.getElementById("hud-level-name"),
      tokensLeft: document.getElementById("hud-tokens"),
      lives: document.getElementById("hud-lives"),
      modeBadge: document.getElementById("hud-mode"),
      overlay: document.getElementById("game-overlay"),
      overlayTag: document.getElementById("overlay-tag"),
      overlayTitle: document.getElementById("overlay-title"),
      overlayDesc: document.getElementById("overlay-desc"),
      overlayStats: document.getElementById("overlay-stats"),
      startBtn: document.getElementById("btn-start"),
      levelSelect: document.getElementById("level-select"),
      muteBtn: document.getElementById("btn-mute"),
      pauseBtn: document.getElementById("btn-pause"),
      crtBtn: document.getElementById("btn-crt"),
      helpBtn: document.getElementById("btn-help"),
      helpModal: document.getElementById("help-modal"),
      closeHelpBtn: document.getElementById("btn-close-help"),
      stageBanner: document.getElementById("stage-banner"),
    };

    // Persistent high score
    this.highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);

    // Game state
    this.state = "title"; // 'title' | 'ready' | 'playing' | 'paused' | 'dying' | 'level_clear' | 'gameover' | 'victory'
    this.levelIndex = 0;
    this.loopCount = 0; // Increments when wrapping past Level 5
    this.score = 0;
    this.lives = 3;
    this.bugsDebugged = 0;
    this.frightCombo = 0;
    this.stateTimer = 0;

    // Wave schedule state
    this.waveIndex = 0;
    this.waveTimer = 0;
    this.globalMode = "scatter";

    // Bonus collectible state
    this.bonusActive = false;
    this.bonusTimer = 0;
    this.bonusSpawnedMilestones = new Set();

    // Visual FX
    this.particles = [];
    this.floatingTexts = [];
    this.elapsed = 0;
    this.lastFrameTime = performance.now();

    // Active map & entities
    this.grid = [];
    this.totalTokens = 0;
    this.remainingTokens = 0;
    this.playerSpawn = { x: 10, y: 16 };
    this.bonusSpawn = { x: 10, y: 12 };
    this.gatePos = { x: 10, y: 9 };
    this.houseCenter = { x: 10, y: 10 };
    this.player = new Player(this.playerSpawn);
    this.bots = [];

    this._initUI();
    this.loadLevel(0);
    this._syncHUD();
    this._showTitleOverlay();

    requestAnimationFrame((t) => this._loop(t));
  }

  _initUI() {
    // Populate level selector pills on title overlay
    if (this.ui.levelSelect) {
      this.ui.levelSelect.innerHTML = "";
      LEVELS.forEach((lvl, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `stage-pill${idx === 0 ? " active" : ""}`;
        btn.textContent = `0${lvl.id} ${lvl.name.split(" ")[0]}`;
        btn.title = `Start at Stage ${lvl.id}: ${lvl.name}`;
        btn.addEventListener("click", () => {
          this.sound.playUiClick();
          this.levelIndex = idx;
          document
            .querySelectorAll(".stage-pill")
            .forEach((el, i) => el.classList.toggle("active", i === idx));
          this.loadLevel(idx);
          this._syncHUD();
        });
        this.ui.levelSelect.appendChild(btn);
      });
    }

    // Start / Restart button
    this.ui.startBtn.addEventListener("click", () => {
      this.sound.init();
      this.sound.playUiClick();
      if (this.state === "paused") {
        this.togglePause();
        return;
      }
      if (this.state === "victory") {
        // Endless Overclock Mode continuation
        this.loopCount += 1;
        this.levelIndex = 0;
        this.beginStage();
        return;
      }
      this.startNewGame(this.levelIndex);
    });

    // Mute toggle
    this._updateMuteBtn();
    this.ui.muteBtn.addEventListener("click", () => {
      this.sound.init();
      this.sound.toggleMute();
      this._updateMuteBtn();
    });

    // Pause toggle
    this.ui.pauseBtn.addEventListener("click", () => {
      this.sound.init();
      this.sound.playUiClick();
      this.togglePause();
    });

    // CRT toggle
    this.ui.crtBtn.addEventListener("click", () => {
      this.sound.init();
      this.sound.playUiClick();
      document.body.classList.toggle("crt-off");
      const off = document.body.classList.contains("crt-off");
      this.ui.crtBtn.textContent = off ? "CRT: OFF" : "CRT: ON";
    });

    // Help / AI Dossier modal
    this.ui.helpBtn.addEventListener("click", () => {
      this.sound.init();
      this.sound.playUiClick();
      if (this.state === "playing") this.togglePause();
      this.ui.helpModal.classList.remove("hidden");
    });

    this.ui.closeHelpBtn.addEventListener("click", () => {
      this.sound.playUiClick();
      this.ui.helpModal.classList.add("hidden");
    });

    // Keyboard controls
    window.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
        e.preventDefault();
      }
      this.sound.init();

      if (e.key === "m" || e.key === "M") {
        this.sound.toggleMute();
        this._updateMuteBtn();
        return;
      }

      if (e.key === "Escape" && !this.ui.helpModal.classList.contains("hidden")) {
        this.ui.helpModal.classList.add("hidden");
        return;
      }

      if (e.key === " " || e.key === "p" || e.key === "P") {
        if (this.state === "playing" || this.state === "paused") {
          this.togglePause();
        } else if (this.state === "title" || this.state === "gameover") {
          this.startNewGame(this.levelIndex);
        }
        return;
      }

      if (e.key === "Enter" && (this.state === "title" || this.state === "gameover" || this.state === "victory")) {
        this.ui.startBtn.click();
        return;
      }

      const keyMap = {
        ArrowUp: "up",
        w: "up",
        W: "up",
        ArrowDown: "down",
        s: "down",
        S: "down",
        ArrowLeft: "left",
        a: "left",
        A: "left",
        ArrowRight: "right",
        d: "right",
        D: "right",
      };
      const dir = keyMap[e.key];
      if (dir) {
        this.player.setNextDir(dir);
      }
    });

    // Mobile / Touch D-pad buttons
    document.querySelectorAll("[data-dir]").forEach((btn) => {
      const handleInput = (ev) => {
        ev.preventDefault();
        this.sound.init();
        this.player.setNextDir(btn.dataset.dir);
      };
      btn.addEventListener("touchstart", handleInput, { passive: false });
      btn.addEventListener("mousedown", handleInput);
    });

    // Swipe support on canvas
    let touchStart = null;
    this.canvas.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length > 0) {
          this.sound.init();
          touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
      },
      { passive: true }
    );
    this.canvas.addEventListener(
      "touchend",
      (e) => {
        if (!touchStart || e.changedTouches.length === 0) return;
        const dx = e.changedTouches[0].clientX - touchStart.x;
        const dy = e.changedTouches[0].clientY - touchStart.y;
        if (Math.hypot(dx, dy) > 20) {
          if (Math.abs(dx) > Math.abs(dy)) {
            this.player.setNextDir(dx > 0 ? "right" : "left");
          } else {
            this.player.setNextDir(dy > 0 ? "down" : "up");
          }
        }
        touchStart = null;
      },
      { passive: true }
    );
  }

  _updateMuteBtn() {
    this.ui.muteBtn.textContent = this.sound.muted ? "AUDIO: MUTED" : "AUDIO: ON";
    this.ui.muteBtn.classList.toggle("muted", this.sound.muted);
  }

  get currentLevel() {
    return LEVELS[this.levelIndex];
  }

  getSpeedConfig() {
    const lvl = this.currentLevel;
    const boost = 1 + this.loopCount * 0.08;
    return {
      player: lvl.playerSpeed * boost,
      ghost: lvl.ghostSpeed * boost,
      fright: lvl.frightSpeed,
      eaten: lvl.eatenSpeed,
    };
  }

  loadLevel(index) {
    this.levelIndex = index;
    const lvl = this.currentLevel;
    this.grid = lvl.map.map((row) => row.split(""));

    let tokenCount = 0;
    let gate = null;
    const houseTiles = [];

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const ch = this.grid[y][x];
        if (ch === "." || ch === "o") tokenCount++;
        if (ch === "P") this.playerSpawn = { x, y };
        if (ch === "B") this.bonusSpawn = { x, y };
        if (ch === "=" && !gate) gate = { x, y };
        if (ch === "G") houseTiles.push({ x, y });
      }
    }

    this.totalTokens = tokenCount;
    this.remainingTokens = tokenCount;
    this.gatePos = gate || { x: 10, y: 9 };

    if (houseTiles.length > 0) {
      const avgX = Math.round(houseTiles.reduce((s, t) => s + t.x, 0) / houseTiles.length);
      const avgY = Math.round(houseTiles.reduce((s, t) => s + t.y, 0) / houseTiles.length);
      this.houseCenter = { x: avgX, y: avgY };
    } else {
      this.houseCenter = { x: this.gatePos.x, y: this.gatePos.y + 1 };
    }

    this.player = new Player(this.playerSpawn);
    this.bots = BUG_ROSTER.map(
      (profile) => new RogueBot(profile, this.gatePos, this.houseCenter)
    );

    this.bonusActive = false;
    this.bonusTimer = 0;
    this.bonusSpawnedMilestones.clear();
    this.particles = [];
    this.floatingTexts = [];
    this._resetWaves();
  }

  _resetWaves() {
    this.waveIndex = 0;
    this.waveTimer = 0;
    this.globalMode = this.currentLevel.waveSchedule[0]?.mode || "scatter";
  }

  startNewGame(startLevel = 0) {
    this.score = 0;
    this.lives = 3;
    this.bugsDebugged = 0;
    this.loopCount = 0;
    this.levelIndex = startLevel;
    this.beginStage();
  }

  beginStage() {
    this.loadLevel(this.levelIndex);
    this.state = "ready";
    this.stateTimer = 1.65;
    this.ui.overlay.classList.add("hidden");
    this.sound.playLevelStart();
    this._showStageBanner(
      `STAGE 0${this.currentLevel.id + this.loopCount * LEVELS.length}: ${this.currentLevel.name}`
    );
    this._syncHUD();
  }

  _showStageBanner(text) {
    if (!this.ui.stageBanner) return;
    this.ui.stageBanner.textContent = text;
    this.ui.stageBanner.classList.remove("hidden");
    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => {
      this.ui.stageBanner.classList.add("hidden");
    }, 2200);
  }

  togglePause() {
    if (this.state === "playing") {
      this.state = "paused";
      this.sound.stopPulse();
      this.ui.overlayTag.textContent = "EXECUTION SUSPENDED";
      this.ui.overlayTitle.textContent = "PAUSED";
      this.ui.overlayDesc.textContent = "Press SPACE, P, or Resume to continue inference.";
      this.ui.overlayStats.innerHTML = "";
      this.ui.levelSelect.classList.add("hidden");
      this.ui.startBtn.textContent = "RESUME RUN";
      this.ui.overlay.classList.remove("hidden");
      this._syncHUD();
    } else if (this.state === "paused") {
      this.state = "playing";
      this.ui.overlay.classList.add("hidden");
      this.ui.levelSelect.classList.remove("hidden");
      this._syncHUD();
    }
  }

  _showTitleOverlay() {
    this.ui.overlayTag.textContent = "AI HACKATHON ARCADE EDITION";
    this.ui.overlayTitle.textContent = "TOKEN RUNNER";
    this.ui.overlayDesc.textContent = this.currentLevel.lore;
    this.ui.overlayStats.innerHTML = `
      <div class="stat-chip"><span>CONTROLS</span><strong>WASD / ARROWS</strong></div>
      <div class="stat-chip"><span>STAGES</span><strong>5 LABYRINTHS</strong></div>
      <div class="stat-chip"><span>ROGUE AI</span><strong>4 BEHAVIORS</strong></div>
    `;
    this.ui.levelSelect.classList.remove("hidden");
    this.ui.startBtn.textContent = "INITIALIZE RUN";
    this.ui.overlay.classList.remove("hidden");
  }

  _showEndOverlay(isVictory) {
    this.sound.stopPulse();
    this.ui.levelSelect.classList.remove("hidden");
    if (isVictory) {
      this.ui.overlayTag.textContent = "ALL 5 STAGES CONVERGED";
      this.ui.overlayTitle.textContent = "DEMO DAY CHAMPION";
      this.ui.overlayDesc.textContent =
        "Agent-0 cleared every rogue bug and shipped to production! Continue into Endless Overclock Mode?";
      this.ui.startBtn.textContent = "OVERCLOCK LOOP +1";
    } else {
      this.ui.overlayTag.textContent = "FATAL: CONTEXT_WINDOW_OVERFLOW";
      this.ui.overlayTitle.textContent = "RUN TERMINATED";
      this.ui.overlayDesc.textContent =
        "Rogue bugs crashed your inference pipeline. Select a stage or reboot from Stage 01.";
      this.ui.startBtn.textContent = "REBOOT AGENT-0";
    }

    this.ui.overlayStats.innerHTML = `
      <div class="stat-chip"><span>FINAL SCORE</span><strong>${this.score.toLocaleString()}</strong></div>
      <div class="stat-chip"><span>HIGH SCORE</span><strong>${this.highScore.toLocaleString()}</strong></div>
      <div class="stat-chip"><span>BUGS DEBUGGED</span><strong>${this.bugsDebugged}</strong></div>
    `;
    this.ui.overlay.classList.remove("hidden");
  }

  _addScore(pts, worldX = null, worldY = null, label = null, color = "#ffd166") {
    this.score += pts;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
    }
    if (worldX !== null && worldY !== null) {
      this.floatingTexts.push({
        x: (worldX + 0.5) * TILE_SIZE,
        y: (worldY + 0.25) * TILE_SIZE,
        text: label || `+${pts}`,
        color,
        life: 0.95,
        maxLife: 0.95,
      });
    }
  }

  _spawnParticles(gx, gy, color, count = 12) {
    const cx = (gx + 0.5) * TILE_SIZE;
    const cy = (gy + 0.5) * TILE_SIZE;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 50 + Math.random() * 130;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2 + Math.random() * 2.6,
        color,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
      });
    }
  }

  _loop(now) {
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.elapsed += dt;

    this._update(dt);
    this._render();

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    // Update FX particles & floating labels in all non-paused states
    if (this.state !== "paused") {
      this.particles = this.particles.filter((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        return p.life > 0;
      });

      this.floatingTexts = this.floatingTexts.filter((ft) => {
        ft.y -= 28 * dt;
        ft.life -= dt;
        return ft.life > 0;
      });
    }

    if (this.state === "ready") {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = "playing";
        this._syncHUD();
      }
      return;
    }

    if (this.state === "dying") {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.lives -= 1;
        if (this.lives <= 0) {
          this.state = "gameover";
          this._showEndOverlay(false);
        } else {
          this.player.reset();
          this.bots.forEach((b) => b.reset());
          this._resetWaves();
          this.state = "ready";
          this.stateTimer = 1.25;
        }
        this._syncHUD();
      }
      return;
    }

    if (this.state === "level_clear") {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (this.levelIndex + 1 < LEVELS.length) {
          this.levelIndex += 1;
          this.beginStage();
        } else {
          this.state = "victory";
          this._showEndOverlay(true);
        }
        this._syncHUD();
      }
      return;
    }

    if (this.state !== "playing") return;

    // Advance global Scatter / Chase wave schedule (paused while any bot is frightened)
    const anyFrightened = this.bots.some((b) => b.state === "frightened");
    if (!anyFrightened) {
      const schedule = this.currentLevel.waveSchedule;
      const currentWave = schedule[this.waveIndex];
      if (currentWave && Number.isFinite(currentWave.duration)) {
        this.waveTimer += dt;
        if (this.waveTimer >= currentWave.duration) {
          this.waveTimer = 0;
          this.waveIndex = Math.min(this.waveIndex + 1, schedule.length - 1);
          const nextMode = schedule[this.waveIndex].mode;
          if (nextMode !== this.globalMode) {
            this.globalMode = nextMode;
            this.bots.forEach((b) => b.reverseIfActive());
          }
        }
      }
    }

    // Update audio background pulse
    if (anyFrightened) {
      this.sound.setPulseMode("fright");
    } else if (this.remainingTokens <= Math.ceil(this.totalTokens * 0.25)) {
      this.sound.setPulseMode("fast");
    } else {
      this.sound.setPulseMode("normal");
    }

    // Update Player
    const speeds = this.getSpeedConfig();
    this.player.update(dt, speeds.player, this.grid);

    // Subtle movement trail
    if (this.player.moving && Math.random() < 0.28) {
      this.particles.push({
        x: (this.player.x + 0.5) * TILE_SIZE,
        y: (this.player.y + 0.5) * TILE_SIZE,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.5) * 16,
        radius: 1.8,
        color: this.currentLevel.theme.wallColor,
        life: 0.22,
        maxLife: 0.22,
      });
    }

    // Check pellet / power-up collection at player's tile
    const px = wrapCol(Math.round(this.player.x));
    const py = Math.round(this.player.y);
    if (py >= 0 && py < GRID_ROWS) {
      const tile = this.grid[py][px];
      if (tile === ".") {
        this.grid[py][px] = " ";
        this.remainingTokens -= 1;
        this._addScore(10);
        this.sound.playChomp();
        this._checkBonusMilestone();
      } else if (tile === "o") {
        this.grid[py][px] = " ";
        this.remainingTokens -= 1;
        this._addScore(50, px, py, "ALIGN +50", this.currentLevel.theme.powerColor);
        this.frightCombo = 0;
        const dur = Math.max(2.5, this.currentLevel.frightDuration - this.loopCount * 0.6);
        this.bots.forEach((b) => b.enterFrightened(dur));
        this.sound.playPowerUp();
        this._spawnParticles(px, py, this.currentLevel.theme.powerColor, 16);
        this._checkBonusMilestone();
      }
    }

    // Bonus item timer & pickup
    if (this.bonusActive) {
      this.bonusTimer -= dt;
      if (this.bonusTimer <= 0) {
        this.bonusActive = false;
      } else if (
        Math.hypot(this.player.x - this.bonusSpawn.x, this.player.y - this.bonusSpawn.y) < 0.65
      ) {
        const bonus = this.currentLevel.bonusItem;
        this.bonusActive = false;
        this._addScore(
          bonus.points,
          this.bonusSpawn.x,
          this.bonusSpawn.y,
          `${bonus.icon} +${bonus.points}`,
          "#00ffaa"
        );
        this.sound.playBonus();
        this._spawnParticles(this.bonusSpawn.x, this.bonusSpawn.y, "#00ffaa", 18);
      }
    }

    // Check Stage Clear
    if (this.remainingTokens <= 0) {
      this.state = "level_clear";
      this.stateTimer = 2.0;
      this.sound.playLevelClear();
      this._addScore(500 * this.currentLevel.id, this.player.x, this.player.y, "CONVERGED!", "#00ffaa");
      this._syncHUD();
      return;
    }

    // Update Rogue Bots & check collisions
    const hallucinator = this.bots.find((b) => b.id === "hallucinator");
    for (const bot of this.bots) {
      bot.update(dt, speeds, this.grid, this.player, this.globalMode, hallucinator);

      const dist = Math.hypot(bot.x - this.player.x, bot.y - this.player.y);
      if (dist < 0.62) {
        if (bot.state === "frightened") {
          bot.state = "eaten";
          const pts = 200 * Math.pow(2, this.frightCombo);
          this.frightCombo = Math.min(this.frightCombo + 1, 3);
          this.bugsDebugged += 1;
          this._addScore(pts, bot.x, bot.y, `DEBUG +${pts}`, "#00f0ff");
          this.sound.playGhostEaten(this.frightCombo - 1);
          this._spawnParticles(bot.x, bot.y, "#00f0ff", 18);
        } else if (bot.state === "active") {
          this.state = "dying";
          this.stateTimer = 1.25;
          this.sound.playDeath();
          this._spawnParticles(this.player.x, this.player.y, "#ff3366", 26);
          break;
        }
      }
    }

    this._syncHUD();
  }

  _checkBonusMilestone() {
    const clearedRatio = 1 - this.remainingTokens / Math.max(1, this.totalTokens);
    if (clearedRatio >= 0.35 && !this.bonusSpawnedMilestones.has(1)) {
      this.bonusSpawnedMilestones.add(1);
      this.bonusActive = true;
      this.bonusTimer = 10.0;
    } else if (clearedRatio >= 0.7 && !this.bonusSpawnedMilestones.has(2)) {
      this.bonusSpawnedMilestones.add(2);
      this.bonusActive = true;
      this.bonusTimer = 10.0;
    }
  }

  _syncHUD() {
    const lvl = this.currentLevel;
    this.ui.score.textContent = this.score.toLocaleString();
    this.ui.highScore.textContent = this.highScore.toLocaleString();
    this.ui.level.textContent = `0${lvl.id + this.loopCount * LEVELS.length}`;
    this.ui.levelName.textContent = lvl.name;
    this.ui.tokensLeft.textContent = String(this.remainingTokens);

    // Lives pips
    this.ui.lives.innerHTML = "";
    for (let i = 0; i < Math.max(0, this.lives); i++) {
      const pip = document.createElement("span");
      pip.className = "life-pip";
      this.ui.lives.appendChild(pip);
    }

    // AI Mode badge
    const anyFrightened = this.bots.some((b) => b.state === "frightened");
    if (this.state === "paused") {
      this.ui.modeBadge.textContent = "PAUSED";
      this.ui.modeBadge.className = "mode-badge paused";
    } else if (anyFrightened) {
      this.ui.modeBadge.textContent = "ALIGNMENT MODE";
      this.ui.modeBadge.className = "mode-badge align";
    } else if (this.globalMode === "scatter") {
      this.ui.modeBadge.textContent = "SCATTER WAVE";
      this.ui.modeBadge.className = "mode-badge scatter";
    } else {
      this.ui.modeBadge.textContent = "CHASE WAVE";
      this.ui.modeBadge.className = "mode-badge chase";
    }

    this.ui.pauseBtn.textContent = this.state === "paused" ? "RESUME" : "PAUSE";
  }

  _render() {
    const ctx = this.ctx;
    const theme = this.currentLevel.theme;

    // Background fill
    ctx.fillStyle = theme.bgTint;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle cyber grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.025)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= GRID_COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * TILE_SIZE, 0);
      ctx.lineTo(x * TILE_SIZE, CANVAS_H);
      ctx.stroke();
    }
    for (let y = 0; y <= GRID_ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * TILE_SIZE);
      ctx.lineTo(CANVAS_W, y * TILE_SIZE);
      ctx.stroke();
    }

    // Level Clear flash modulation
    const flashWalls =
      this.state === "level_clear" && Math.floor(this.elapsed * 10) % 2 === 0;

    this._renderMaze(ctx, theme, flashWalls);
    this._renderCollectibles(ctx, theme);
    this._renderBonus(ctx);

    if (this.state !== "dying" || Math.floor(this.elapsed * 18) % 2 === 0) {
      this._renderPlayer(ctx, theme);
    }
    this._renderBots(ctx);
    this._renderParticles(ctx);
    this._renderFloatingTexts(ctx);

    if (this.state === "ready") {
      this._renderReadyPrompt(ctx, theme);
    }
  }

  _renderMaze(ctx, theme, flash) {
    const wallColor = flash ? "#ffffff" : theme.wallColor;
    const wallGlow = flash ? "rgba(255,255,255,0.8)" : theme.wallGlow;

    ctx.save();
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const ch = this.grid[y][x];
        if (ch === "#") {
          const px = x * TILE_SIZE;
          const py = y * TILE_SIZE;

          // Inner fill
          ctx.fillStyle = theme.wallInner;
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);

          // Draw neon outer edges only where adjacent to non-wall
          ctx.strokeStyle = wallColor;
          ctx.lineWidth = 2.2;
          ctx.shadowColor = wallGlow;
          ctx.shadowBlur = 8;

          const top = y > 0 && this.grid[y - 1][x] === "#";
          const bottom = y < GRID_ROWS - 1 && this.grid[y + 1][x] === "#";
          const left = x > 0 && this.grid[y][x - 1] === "#";
          const right = x < GRID_COLS - 1 && this.grid[y][x + 1] === "#";

          ctx.beginPath();
          if (!top) {
            ctx.moveTo(px + 2, py + 3);
            ctx.lineTo(px + TILE_SIZE - 2, py + 3);
          }
          if (!bottom) {
            ctx.moveTo(px + 2, py + TILE_SIZE - 3);
            ctx.lineTo(px + TILE_SIZE - 2, py + TILE_SIZE - 3);
          }
          if (!left) {
            ctx.moveTo(px + 3, py + 2);
            ctx.lineTo(px + 3, py + TILE_SIZE - 2);
          }
          if (!right) {
            ctx.moveTo(px + TILE_SIZE - 3, py + 2);
            ctx.lineTo(px + TILE_SIZE - 3, py + TILE_SIZE - 2);
          }
          ctx.stroke();
        } else if (ch === "=") {
          // Firewall gate
          const px = x * TILE_SIZE;
          const py = y * TILE_SIZE + TILE_SIZE / 2;
          ctx.strokeStyle = "#f472b6";
          ctx.shadowColor = "rgba(244, 114, 182, 0.8)";
          ctx.shadowBlur = 10;
          ctx.lineWidth = 3;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(px + 2, py);
          ctx.lineTo(px + TILE_SIZE - 2, py);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }

  _renderCollectibles(ctx, theme) {
    const pulse = 0.8 + 0.25 * Math.sin(this.elapsed * 6);
    ctx.save();

    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        const ch = this.grid[y][x];
        const cx = (x + 0.5) * TILE_SIZE;
        const cy = (y + 0.5) * TILE_SIZE;

        if (ch === ".") {
          ctx.fillStyle = theme.pelletColor;
          ctx.shadowColor = theme.pelletColor;
          ctx.shadowBlur = 5;
          ctx.beginPath();
          ctx.arc(cx, cy, 3.1, 0, Math.PI * 2);
          ctx.fill();
        } else if (ch === "o") {
          ctx.fillStyle = theme.powerColor;
          ctx.shadowColor = theme.powerColor;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(cx, cy, 7.2 * pulse, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx, cy, 9.5 * pulse, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  _renderBonus(ctx) {
    if (!this.bonusActive) return;
    const cx = (this.bonusSpawn.x + 0.5) * TILE_SIZE;
    const cy = (this.bonusSpawn.y + 0.5) * TILE_SIZE + Math.sin(this.elapsed * 5) * 2.5;
    const blink = this.bonusTimer < 2.5 && Math.floor(this.elapsed * 10) % 2 === 0;
    if (blink) return;

    ctx.save();
    ctx.shadowColor = "#00ffaa";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(0, 255, 170, 0.18)";
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.currentLevel.bonusItem.icon, cx, cy + 1);
    ctx.restore();
  }

  _renderPlayer(ctx, theme) {
    const cx = (this.player.x + 0.5) * TILE_SIZE;
    const cy = (this.player.y + 0.5) * TILE_SIZE;
    const radius = TILE_SIZE * 0.42;

    const mouthOpen =
      this.state === "dying"
        ? Math.min(Math.PI * 0.95, (1.25 - this.stateTimer) * 2.4)
        : 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(this.player.mouthPhase));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.player.facingAngle);

    // Outer cyber aura
    ctx.shadowColor = "#ffd166";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ffd166";

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, mouthOpen, Math.PI * 2 - mouthOpen);
    ctx.closePath();
    ctx.fill();

    // Agent-0 glowing neural visor eye
    ctx.shadowBlur = 0;
    ctx.fillStyle = theme.wallColor;
    ctx.beginPath();
    ctx.arc(radius * 0.2, -radius * 0.44, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _renderBots(ctx) {
    for (const bot of this.bots) {
      const cx = (bot.x + 0.5) * TILE_SIZE;
      const cy =
        (bot.y + 0.5) * TILE_SIZE +
        (bot.state === "house" ? Math.sin(bot.bobPhase) * 2.5 : 0);
      const r = TILE_SIZE * 0.41;

      ctx.save();
      ctx.translate(cx, cy);

      if (bot.state !== "eaten") {
        let bodyColor = bot.color;
        if (bot.state === "frightened") {
          const flashing = bot.frightTimer < 2.2 && Math.floor(this.elapsed * 12) % 2 === 0;
          bodyColor = flashing ? "#e2e8f0" : "#2563eb";
        }

        ctx.shadowColor = bodyColor;
        ctx.shadowBlur = 12;
        ctx.fillStyle = bodyColor;

        // Dome head + wavy cyber skirt
        ctx.beginPath();
        ctx.arc(0, -1, r, Math.PI, 0, false);
        ctx.lineTo(r, r * 0.85);
        const wave = Math.sin(this.elapsed * 12 + bot.bobPhase) * 2;
        ctx.lineTo(r * 0.5, r * 0.55 + wave);
        ctx.lineTo(0, r * 0.88 - wave);
        ctx.lineTo(-r * 0.5, r * 0.55 + wave);
        ctx.lineTo(-r, r * 0.85);
        ctx.closePath();
        ctx.fill();
      }

      // Eyes
      ctx.shadowBlur = 0;
      const d = DIRS[bot.dir] || DIRS.left;
      const lookX = d.x * 2.1;
      const lookY = d.y * 2.1;

      if (bot.state === "frightened") {
        // Glitch frightened face
        ctx.fillStyle = bot.frightTimer < 2.2 && Math.floor(this.elapsed * 12) % 2 === 0 ? "#0f172a" : "#ffffff";
        ctx.fillRect(-5, -4, 3, 3);
        ctx.fillRect(2, -4, 3, 3);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-6, 4);
        ctx.lineTo(-3, 2);
        ctx.lineTo(0, 4);
        ctx.lineTo(3, 2);
        ctx.lineTo(6, 4);
        ctx.stroke();
      } else {
        // Expressive directional eyes
        for (const ex of [-4.2, 4.2]) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(ex, -2, 3.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#090d16";
          ctx.beginPath();
          ctx.arc(ex + lookX, -2 + lookY, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  _renderParticles(ctx) {
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _renderFloatingTexts(ctx) {
    ctx.save();
    ctx.font = "bold 12px 'JetBrains Mono', 'Consolas', monospace";
    ctx.textAlign = "center";
    for (const ft of this.floatingTexts) {
      ctx.globalAlpha = Math.min(1, ft.life / ft.maxLife + 0.2);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 4;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  _renderReadyPrompt(ctx, theme) {
    ctx.save();
    ctx.fillStyle = "rgba(6, 11, 22, 0.72)";
    ctx.fillRect(CANVAS_W / 2 - 125, CANVAS_H / 2 - 22, 250, 44);
    ctx.strokeStyle = theme.wallColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(CANVAS_W / 2 - 125, CANVAS_H / 2 - 22, 250, 44);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px 'JetBrains Mono', 'Consolas', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("BOOTING AGENT-0...", CANVAS_W / 2, CANVAS_H / 2);
    ctx.restore();
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__TOKEN_RUNNER__ = new TokenRunnerGame();
});
