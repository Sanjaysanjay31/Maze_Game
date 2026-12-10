(function (global) {
  "use strict";

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.sfxGain = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.bgmRunning = false;
      this.bgmMode = "run"; // "run" | "boss"
      this.bgmTimer = null;
      this.nextNoteTime = 0;
      this.stepIndex = 0;
      this.pendingTimeouts = new Set();
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.85;
        this.masterGain.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = 0.42;
        this.bgmGain.connect(this.masterGain);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.86;
        this.sfxGain.connect(this.masterGain);

        this.noiseBuffer = this._createNoiseBuffer(1.8);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      this.ensureContext();
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    isMuted() {
      return this.muted;
    }

    _createNoiseBuffer(durationSec) {
      const length = Math.floor(this.ctx.sampleRate * durationSec);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    _scheduleTimeout(fn, delayMs) {
      const id = setTimeout(() => {
        this.pendingTimeouts.delete(id);
        fn();
      }, delayMs);
      this.pendingTimeouts.add(id);
      return id;
    }

    clearScheduled() {
      for (const id of this.pendingTimeouts) {
        clearTimeout(id);
      }
      this.pendingTimeouts.clear();
    }

    // ==================== UPBEAT ELECTRONIC / PHONK BGM ====================
    startBgm(mode = "run") {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();
      this.bgmMode = mode;
      this.bgmRunning = true;
      this.stepIndex = 0;
      this.nextNoteTime = ctx.currentTime + 0.04;

      const lookaheadSec = 0.14;
      this.bgmTimer = setInterval(() => {
        if (!this.bgmRunning || !this.ctx) return;
        const bpm = this.bgmMode === "boss" ? 142 : 130;
        const stepDur = 60 / bpm / 4;
        while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
          this._playBgmStep(this.stepIndex, this.nextNoteTime, stepDur);
          this.nextNoteTime += stepDur;
          this.stepIndex = (this.stepIndex + 1) % 16;
        }
      }, 24);
    }

    setBgmMode(mode) {
      this.bgmMode = mode;
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(mode === "boss" ? 0.50 : 0.42, this.ctx.currentTime, 0.08);
      }
    }

    stopBgm() {
      this.bgmRunning = false;
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    _playBgmStep(step, t, stepDur) {
      const ctx = this.ctx;
      const isBoss = this.bgmMode === "boss";

      // Bass-heavy kick
      const kickSteps = isBoss ? (step % 2 === 0 && step !== 6 && step !== 10) : (step === 0 || step === 4 || step === 8 || step === 12 || step === 14);
      if (kickSteps) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(isBoss ? 160 : 145, t);
        osc.frequency.exponentialRampToValueAtTime(40, t + 0.105);
        gain.gain.setValueAtTime(0.95, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + 0.15);
      }

      // Crisp hi-hats
      if (step % 2 === 1 || (isBoss && step % 4 === 2)) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(6800, t);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(isBoss ? 0.24 : 0.17, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
        src.connect(hp);
        hp.connect(gain);
        gain.connect(this.bgmGain);
        src.start(t);
        src.stop(t + 0.05);
      }

      // Snare / Clap on 4 & 12
      if (step === 4 || step === 12) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1950, t);
        bp.Q.value = 1.4;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(isBoss ? 0.38 : 0.30, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(this.bgmGain);
        src.start(t);
        src.stop(t + 0.10);
      }

      // Phonk bassline groove
      const bassPattern = isBoss
        ? [43.65, 43.65, 51.91, 43.65, 65.41, 0, 69.30, 65.41, 43.65, 43.65, 51.91, 58.27, 69.30, 65.41, 51.91, 43.65]
        : [43.65, 0, 43.65, 51.91, 43.65, 0, 65.41, 0, 43.65, 0, 43.65, 51.91, 69.30, 0, 65.41, 51.91];
      const freq = bassPattern[step];
      if (freq > 0) {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, t);
        lp.type = "lowpass";
        lp.Q.setValueAtTime(4.0, t);
        lp.frequency.setValueAtTime(isBoss ? 780 : 600, t);
        lp.frequency.exponentialRampToValueAtTime(165, t + stepDur * 1.25);
        gain.gain.setValueAtTime(0.42, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.4);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        osc.stop(t + stepDur * 1.45);
      }
    }

    // ==================== SFX ====================
    playStartChime() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        const st = t + idx * 0.05;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.24, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.20);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(st);
        osc.stop(st + 0.22);
      });
    }

    playPositiveGate(streak = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const shift = Math.pow(2, streak / 12);
      [523.25, 659.25, 783.99, 1046.5].forEach((base, idx) => {
        const st = t + idx * 0.045;
        const freq = base * shift;
        const s = ctx.createOscillator();
        const tr = ctx.createOscillator();
        const g = ctx.createGain();
        s.type = "sine";
        tr.type = "triangle";
        s.frequency.setValueAtTime(freq, st);
        tr.frequency.setValueAtTime(freq * 2, st);
        g.gain.setValueAtTime(0.26, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.25);
        s.connect(g);
        tr.connect(g);
        g.connect(this.sfxGain);
        s.start(st);
        tr.start(st);
        s.stop(st + 0.27);
        tr.stop(st + 0.27);
      });
    }

    playNegativeGate() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      // Crunching noise bursts
      for (let i = 0; i < 4; i++) {
        const st = t + i * 0.048;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1250 + i * 240, st);
        bp.Q.value = 1.9;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.42, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.04);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxGain);
        src.start(st);
        src.stop(st + 0.045);
      }
      // Comedic low-pitched "bruh/womp" slide
      const st = t + 0.15;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, st);
      osc.frequency.exponentialRampToValueAtTime(88, st + 0.36);
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(750, st);
      lp.frequency.exponentialRampToValueAtTime(220, st + 0.36);
      g.gain.setValueAtTime(0.35, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.40);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(st);
      osc.stop(st + 0.42);
    }

    playHazardHit() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      // Sharp metallic clang
      [1520, 2240, 3180].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.16);
        g.gain.setValueAtTime(0.24 / (i + 1), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.19);
      });
      // Warning buzzer
      const buz = ctx.createOscillator();
      const bg = ctx.createGain();
      buz.type = "square";
      buz.frequency.setValueAtTime(115, t);
      bg.gain.setValueAtTime(0.30, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      buz.connect(bg);
      bg.connect(this.sfxGain);
      buz.start(t);
      buz.stop(t + 0.19);
    }

    playBossFightSequence() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.clearScheduled();
      const offsets = [0, 280, 560, 860, 1180, 1520, 1860, 2140];
      offsets.forEach((ms, idx) => {
        this._scheduleTimeout(() => this._playPunchAndGrunt(idx), ms);
      });
    }

    _playPunchAndGrunt(idx) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;

      // Whoosh
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(520 + (idx % 3) * 200, t);
      bp.frequency.exponentialRampToValueAtTime(1850, t + 0.08);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.28, t);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
      src.connect(bp);
      bp.connect(wg);
      wg.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.11);

      // Punch thud
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(200 + (idx % 2) * 40, t + 0.03);
      thud.frequency.exponentialRampToValueAtTime(46, t + 0.16);
      tg.gain.setValueAtTime(0.56, t + 0.03);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      thud.connect(tg);
      tg.connect(this.sfxGain);
      thud.start(t + 0.03);
      thud.stop(t + 0.20);

      // Cartoon grunt on every other punch
      if (idx % 2 === 1) {
        const grunt = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gg = ctx.createGain();
        grunt.type = "sawtooth";
        grunt.frequency.setValueAtTime(idx % 4 === 1 ? 140 : 105, t + 0.04);
        grunt.frequency.exponentialRampToValueAtTime(75, t + 0.14);
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(480, t + 0.04);
        gg.gain.setValueAtTime(0.20, t + 0.04);
        gg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        grunt.connect(lp);
        lp.connect(gg);
        gg.connect(this.sfxGain);
        grunt.start(t + 0.04);
        grunt.stop(t + 0.16);
      }
    }

    playWin() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = [
        { f: 523.25, dt: 0.0, dur: 0.14 },
        { f: 659.25, dt: 0.11, dur: 0.14 },
        { f: 783.99, dt: 0.22, dur: 0.14 },
        { f: 1046.5, dt: 0.34, dur: 0.60 }
      ];
      notes.forEach((n) => {
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const g = ctx.createGain();
        o1.type = "triangle";
        o2.type = "sine";
        o1.frequency.setValueAtTime(n.f, t + n.dt);
        o2.frequency.setValueAtTime(n.f * 0.5, t + n.dt);
        g.gain.setValueAtTime(0.30, t + n.dt);
        g.gain.exponentialRampToValueAtTime(0.001, t + n.dt + n.dur);
        o1.connect(g);
        o2.connect(g);
        g.connect(this.sfxGain);
        o1.start(t + n.dt);
        o2.start(t + n.dt);
        o1.stop(t + n.dt + n.dur + 0.02);
        o2.stop(t + n.dt + n.dur + 0.02);
      });

      // Crowd cheering swell
      const crowd = ctx.createBufferSource();
      crowd.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1000, t);
      bp.frequency.linearRampToValueAtTime(1700, t + 0.6);
      bp.frequency.linearRampToValueAtTime(1150, t + 1.55);
      bp.Q.value = 0.7;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, t);
      cg.gain.linearRampToValueAtTime(0.30, t + 0.35);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
      crowd.connect(bp);
      bp.connect(cg);
      cg.connect(this.sfxGain);
      crowd.start(t);
      crowd.stop(t + 1.65);
    }

    playLose() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      // Sad trombone
      const notes = [
        { f: 311.13, dt: 0.0, dur: 0.22, to: 298 },
        { f: 293.66, dt: 0.24, dur: 0.22, to: 282 },
        { f: 277.18, dt: 0.48, dur: 0.22, to: 266 },
        { f: 261.63, dt: 0.72, dur: 0.65, to: 218 }
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(n.f, t + n.dt);
        osc.frequency.linearRampToValueAtTime(n.to, t + n.dt + n.dur);
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(900, t + n.dt);
        lp.frequency.linearRampToValueAtTime(420, t + n.dt + n.dur);
        g.gain.setValueAtTime(0.28, t + n.dt);
        g.gain.exponentialRampToValueAtTime(0.001, t + n.dt + n.dur);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.sfxGain);
        osc.start(t + n.dt);
        osc.stop(t + n.dt + n.dur + 0.02);
      });

      // Comedic mocking laugh notes
      [740, 880, 740, 880, 780, 940].forEach((f, idx) => {
        const st = t + 0.72 + idx * 0.10;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, st);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, st + 0.08);
        g.gain.setValueAtTime(0.22, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.085);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(st);
        osc.stop(st + 0.09);
      });
    }
  }

  global.AudioEngine = AudioEngine;
})(window);
