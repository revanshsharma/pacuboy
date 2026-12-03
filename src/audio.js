/**
 * TOKEN RUNNER — Procedural Web Audio Synthesizer
 * Zero external audio assets required. Generates retro-cyber arcade SFX
 * and an adaptive ambient siren/bassline pulse via Web Audio API.
 */

const MUTE_KEY = "token_runner_muted";

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = localStorage.getItem(MUTE_KEY) === "true";
    this.chompToggle = false;
    this.lastChompTime = 0;

    // Adaptive ambient pulse timer
    this.pulseInterval = null;
    this.pulseStep = 0;
    this.pulseMode = "off"; // 'off' | 'normal' | 'fright' | 'fast'
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.35;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    localStorage.setItem(MUTE_KEY, String(this.muted));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : 0.35,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _tone({
    freq = 440,
    endFreq = null,
    type = "triangle",
    duration = 0.1,
    volume = 0.25,
    delay = 0,
    filterFreq = 2600,
  }) {
    if (this.muted) return;
    this.init();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterFreq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playChomp() {
    const nowMs = performance.now();
    if (nowMs - this.lastChompTime < 65) return;
    this.lastChompTime = nowMs;

    this.chompToggle = !this.chompToggle;
    const f1 = this.chompToggle ? 310 : 250;
    const f2 = this.chompToggle ? 460 : 370;
    this._tone({
      freq: f1,
      endFreq: f2,
      type: "triangle",
      duration: 0.065,
      volume: 0.18,
      filterFreq: 1800,
    });
  }

  playPowerUp() {
    const notes = [330, 440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, idx) => {
      this._tone({
        freq: n,
        endFreq: n * 1.06,
        type: "sawtooth",
        duration: 0.09,
        volume: 0.2,
        delay: idx * 0.045,
        filterFreq: 3200,
      });
    });
  }

  playGhostEaten(comboIndex = 0) {
    const base = 320 * Math.pow(1.25, Math.min(comboIndex, 4));
    this._tone({
      freq: base,
      endFreq: base * 2.4,
      type: "square",
      duration: 0.18,
      volume: 0.26,
      filterFreq: 2800,
    });
    this._tone({
      freq: base * 1.5,
      endFreq: base * 3.0,
      type: "triangle",
      duration: 0.14,
      volume: 0.2,
      delay: 0.05,
      filterFreq: 3600,
    });
  }

  playBonus() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      this._tone({
        freq,
        type: "sine",
        duration: 0.16,
        volume: 0.22,
        delay: i * 0.05,
        filterFreq: 4200,
      });
    });
  }

  playDeath() {
    this.stopPulse();
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const f = 620 - i * 58;
      this._tone({
        freq: f,
        endFreq: Math.max(55, f - 90),
        type: i % 2 === 0 ? "sawtooth" : "square",
        duration: 0.11,
        volume: 0.24,
        delay: i * 0.085,
        filterFreq: 1600 - i * 120,
      });
    }
  }

  playLevelStart() {
    const melody = [
      { f: 392.0, d: 0.11, t: 0.0 },
      { f: 523.25, d: 0.11, t: 0.12 },
      { f: 659.25, d: 0.11, t: 0.24 },
      { f: 783.99, d: 0.16, t: 0.36 },
      { f: 659.25, d: 0.11, t: 0.54 },
      { f: 1046.5, d: 0.28, t: 0.66 },
    ];
    for (const note of melody) {
      this._tone({
        freq: note.f,
        type: "triangle",
        duration: note.d,
        volume: 0.24,
        delay: note.t,
        filterFreq: 3500,
      });
    }
  }

  playLevelClear() {
    this.stopPulse();
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((freq, i) => {
      this._tone({
        freq,
        type: "triangle",
        duration: i === notes.length - 1 ? 0.42 : 0.14,
        volume: 0.25,
        delay: i * 0.09,
        filterFreq: 4500,
      });
    });
  }

  playUiClick() {
    this._tone({
      freq: 720,
      endFreq: 960,
      type: "sine",
      duration: 0.045,
      volume: 0.14,
      filterFreq: 3000,
    });
  }

  setPulseMode(mode) {
    if (this.pulseMode === mode) return;
    this.stopPulse();
    this.pulseMode = mode;
    if (mode === "off") return;

    const intervalMs =
      mode === "fright" ? 190 : mode === "fast" ? 210 : 310;

    this.pulseInterval = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      this.pulseStep = (this.pulseStep + 1) % 4;

      if (mode === "fright") {
        const frightNotes = [240, 320, 270, 360];
        this._tone({
          freq: frightNotes[this.pulseStep],
          endFreq: frightNotes[(this.pulseStep + 1) % 4],
          type: "sine",
          duration: 0.14,
          volume: 0.085,
          filterFreq: 1400,
        });
      } else {
        const bassNotes = mode === "fast" ? [98, 110, 130.8, 110] : [82.4, 82.4, 98, 73.4];
        this._tone({
          freq: bassNotes[this.pulseStep],
          type: "triangle",
          duration: 0.16,
          volume: 0.09,
          filterFreq: 650,
        });
      }
    }, intervalMs);
  }

  stopPulse() {
    if (this.pulseInterval !== null) {
      clearInterval(this.pulseInterval);
      this.pulseInterval = null;
    }
    this.pulseMode = "off";
  }
}
