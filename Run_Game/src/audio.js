(function (global) {
  "use strict";

  const AUDIO_MANIFEST = {
    game_start: "assets/audio/start/game_start.wav",
    good_gate_01: "assets/audio/gates/good_gate_01.wav",
    good_gate_02: "assets/audio/gates/good_gate_02.wav",
    good_gate_03: "assets/audio/gates/good_gate_03.wav",
    good_voice_wow: "assets/audio/gates/good_voice_wow.wav",
    bad_gate_crunch: "assets/audio/gates/bad_gate_crunch.wav",
    bad_gate_womp: "assets/audio/gates/bad_gate_womp.wav",
    bad_voice_shit: "assets/audio/gates/bad_voice_shit.wav",
    metallic_impact: "assets/audio/hazards/metallic_impact.wav",
    error_buzzer: "assets/audio/hazards/error_buzzer.wav",
    subscribe_meme: "assets/audio/meme/subscribe_meme.wav",
    boss_impact: "assets/audio/boss_fight/boss_impact.wav",
    punch_01: "assets/audio/boss_fight/punch_01.wav",
    punch_02: "assets/audio/boss_fight/punch_02.wav",
    punch_03: "assets/audio/boss_fight/punch_03.wav",
    punch_04: "assets/audio/boss_fight/punch_04.wav",
    whoosh_01: "assets/audio/boss_fight/whoosh_01.wav",
    whoosh_02: "assets/audio/boss_fight/whoosh_02.wav",
    fight_grunt_01: "assets/audio/boss_fight/fight_grunt_01.wav",
    fight_grunt_02: "assets/audio/boss_fight/fight_grunt_02.wav",
    final_impact: "assets/audio/boss_fight/final_impact.wav",
    confetti_pop: "assets/audio/results/confetti_pop.wav",
    crowd_cheer: "assets/audio/results/crowd_cheer.wav",
    victory_fanfare: "assets/audio/results/victory_fanfare.wav",
    win_voice_you_win: "assets/audio/results/win_voice_you_win.wav",
    lose_buzzer: "assets/audio/results/lose_buzzer.wav",
    sad_trombone: "assets/audio/results/sad_trombone.wav"
  };

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.limiter = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.sfxGain = null;
      this.recDest = null;
      this.noiseBuffer = null;

      this.muted = false;
      this.bgmEnabled = false; // Gameplay runs SFX-only (no background music)
      this.bgmVolume = 0.40;
      this.sfxVolume = 1.00;
      this.masterBoost = 1.45;

      this.rawArrays = new Map();
      this.buffers = new Map();
      this.failedKeys = [];
      this.preloadPromise = null;

      this.bgmSource = null;
      this.bgmRunning = false;
      this.roundToken = 0;
      this.activeSources = new Set();
      this.pendingTimeouts = new Set();
      this.lastPlayedAt = new Map();
      this.duckRestoreTimer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -1.0;
        this.limiter.knee.value = 3;
        this.limiter.ratio.value = 8;
        this.limiter.attack.value = 0.002;
        this.limiter.release.value = 0.07;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterBoost;
        this.masterGain.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume;
        this.bgmGain.connect(this.masterGain);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        this.noiseBuffer = this._createNoiseBuffer(1.5);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this._decodeCachedArrays();
      return this.ctx;
    }

    unlock() {
      return this.ensureContext();
    }

    getAudioContext() {
      return this.ensureContext();
    }

    getMediaStream() {
      const ctx = this.ensureContext();
      if (!ctx) return null;
      if (!this.recDest) {
        this.recDest = ctx.createMediaStreamDestination();
        this.limiter.connect(this.recDest);
        // Inaudible 16 Hz keep-alive oscillator ensures non-zero PCM packets immediately for MP4 A/V sync
        try {
          const osc = ctx.createOscillator();
          osc.frequency.value = 16;
          const g = ctx.createGain();
          g.gain.value = 0.00025;
          osc.connect(g);
          g.connect(this.recDest);
          osc.start();
        } catch (_) {}
      }
      return this.recDest.stream;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterBoost, this.ctx.currentTime, 0.02);
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    isMuted() {
      return this.muted;
    }

    setBgmVolume(vol) {
      this.bgmVolume = Math.max(0, Math.min(1, vol));
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.04);
      }
    }

    setSfxVolume(vol) {
      this.sfxVolume = Math.max(0, Math.min(1, vol));
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
      }
    }

    preloadAll(onProgress) {
      if (this.preloadPromise) return this.preloadPromise;
      const keys = Object.keys(AUDIO_MANIFEST);
      const total = keys.length;
      let loaded = 0;
      this.failedKeys = [];

      const jobs = keys.map(async (key) => {
        try {
          const res = await fetch(AUDIO_MANIFEST[key]);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const ab = await res.arrayBuffer();
          this.rawArrays.set(key, ab);
          if (this.ctx) {
            await this._decodeSingle(key, ab);
          }
        } catch (err) {
          this.failedKeys.push(key);
          console.warn(`Audio preload warning [${key}]:`, err && err.message ? err.message : err);
        } finally {
          loaded += 1;
          if (onProgress) onProgress(loaded, total, key);
        }
      });

      this.preloadPromise = Promise.all(jobs);
      return this.preloadPromise;
    }

    async _decodeSingle(key, arrayBuf) {
      if (!this.ctx || this.buffers.has(key)) return;
      try {
        const cloned = arrayBuf.slice(0);
        const decoded = await this.ctx.decodeAudioData(cloned);
        this.buffers.set(key, decoded);
      } catch (err) {
        if (!this.failedKeys.includes(key)) this.failedKeys.push(key);
        console.warn(`Audio decode warning [${key}]:`, err && err.message ? err.message : err);
      }
    }

    _decodeCachedArrays() {
      if (!this.ctx || !this.rawArrays.size) return;
      for (const [key, ab] of this.rawArrays.entries()) {
        if (!this.buffers.has(key)) {
          this._decodeSingle(key, ab);
        }
      }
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
      const token = this.roundToken;
      const id = setTimeout(() => {
        this.pendingTimeouts.delete(id);
        if (token !== this.roundToken) return;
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
      if (this.duckRestoreTimer) {
        clearTimeout(this.duckRestoreTimer);
        this.duckRestoreTimer = null;
      }
    }

    stopAll() {
      this.roundToken += 1;
      this.clearScheduled();
      this.stopBgm();
      for (const src of Array.from(this.activeSources)) {
        try { src.stop(); } catch (_) {}
      }
      this.activeSources.clear();
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.02);
      }
    }

    _duckBgm(durationMs = 360, factor = 0.45) {
      if (!this.bgmRunning || !this.bgmGain || !this.ctx) return;
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume * factor, now, 0.02);
      clearTimeout(this.duckRestoreTimer);
      const token = this.roundToken;
      this.duckRestoreTimer = setTimeout(() => {
        if (token !== this.roundToken || !this.bgmRunning || !this.bgmGain || !this.ctx) return;
        this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.12);
      }, durationMs);
    }

    _playBuffer(key, opts = {}) {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const buf = this.buffers.get(key);
      if (!buf) return false;

      const minGapMs = opts.minGapMs || 0;
      if (minGapMs > 0) {
        const nowMs = performance.now();
        const prev = this.lastPlayedAt.get(key) || 0;
        if (nowMs - prev < minGapMs) return true;
        this.lastPlayedAt.set(key, nowMs);
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts.rate || 1.0;

      const g = ctx.createGain();
      g.gain.value = opts.gain != null ? opts.gain : 1.0;
      src.connect(g);
      g.connect(opts.bus || this.sfxGain);

      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
      };
      src.start(ctx.currentTime + (opts.delaySec || 0));
      return true;
    }

    // ==================== BGM ====================
    startBgm() {
      if (!this.bgmEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();

      this.bgmRunning = true;
      const buf = this.buffers.get("bgm_phonk");
      if (!buf) {
        this._decodeCachedArrays();
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.bgmGain);
      this.bgmGain.gain.setValueAtTime(this.bgmVolume, ctx.currentTime);
      src.start(ctx.currentTime);
      this.bgmSource = src;
    }

    stopBgm() {
      this.bgmRunning = false;
      clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
      if (this.bgmSource) {
        try { this.bgmSource.stop(); } catch (_) {}
        try { this.bgmSource.disconnect(); } catch (_) {}
        this.bgmSource = null;
      }
    }

    // ==================== GAME START ====================
    playStart() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopAll();
      if (!this._playBuffer("game_start", { gain: 1.0 })) {
        this._synthStartFallback();
      }
      if (this.bgmEnabled) {
        this._scheduleTimeout(() => {
          this.startBgm();
        }, 360);
      }
    }

    playStartChime() {
      this.playStart();
    }

    // ==================== GATE COLLISIONS ====================
    playPositiveGate(streak = 0, suppressVoice = false) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this._duckBgm(320, 0.55);

      const idx = Math.min(3, Math.max(1, (streak % 3) + 1));
      const key = `good_gate_0${idx}`;
      const rate = Math.min(1.28, 1.0 + Math.min(streak, 6) * 0.055);
      if (!this._playBuffer(key, { gain: 0.78, rate, minGapMs: 80 })) {
        this._synthPositiveFallback(streak);
      }

      if (!suppressVoice) {
        this._playBuffer("good_voice_wow", { gain: 1.25, rate: 1.0, delaySec: 0.03, minGapMs: 260 });
      }
    }

    playSubscribeMeme() {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      return this._playBuffer("subscribe_meme", { gain: 1.0 });
    }

    playNegativeGate() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this._duckBgm(580, 0.40);

      const playedCrunch = this._playBuffer("bad_gate_crunch", { gain: 0.94, minGapMs: 120 });
      const playedWomp = this._playBuffer("bad_gate_womp", { gain: 0.92, delaySec: 0.14, minGapMs: 120 });
      this._playBuffer("bad_voice_shit", { gain: 1.0, rate: 1.0, delaySec: 0.08, minGapMs: 180 });
      if (!playedCrunch || !playedWomp) {
        this._synthNegativeFallback();
      }
    }

    // ==================== HAZARD COLLISION ====================
    playHazardHit() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this._duckBgm(500, 0.42);

      const p1 = this._playBuffer("metallic_impact", { gain: 0.98, minGapMs: 250 });
      const p2 = this._playBuffer("error_buzzer", { gain: 0.90, delaySec: 0.04, minGapMs: 250 });
      if (!p1 || !p2) {
        this._synthHazardFallback();
      }
    }

    // ==================== BOSS FIGHT ====================
    playBossChargeCue() {
      // Stop normal running BGM as soon as boss encounter begins
      this.stopBgm();
    }

    playBossCollision() {
      this.stopBgm();
      if (!this._playBuffer("boss_impact", { gain: 1.0 })) {
        this._synthImpactFallback(0);
      }
    }

    playBossFightSequence(dustDurationSec = 1.18) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();
      this.clearScheduled();

      // Immediate impact when dust cloud appears
      this.playBossCollision();

      const punches = ["punch_01", "punch_02", "punch_03", "punch_04"];
      const whooshes = ["whoosh_01", "whoosh_02"];
      const grunts = ["fight_grunt_01", "fight_grunt_02"];

      // Rapid choreographed dust-cloud impacts scaled cleanly to fight duration
      const punchOffsetsMs = dustDurationSec <= 1.5
        ? [140, 320, 510, 710]
        : [210, 460, 720, 1000, 1290, 1580, 1840];
      const leadOutMs = dustDurationSec <= 1.5 ? 190 : 280;
      punchOffsetsMs.forEach((ms, i) => {
        if (ms > dustDurationSec * 1000 - leadOutMs) return;
        this._scheduleTimeout(() => {
          const wKey = whooshes[i % whooshes.length];
          const pKey = punches[(i * 3 + 1) % punches.length];
          const rate = 0.94 + ((i % 3) * 0.07);
          this._playBuffer(wKey, { gain: 0.72, rate });
          if (!this._playBuffer(pKey, { gain: 0.96, delaySec: 0.035, rate })) {
            this._synthImpactFallback(i + 1);
          }
          if (i % 2 === 1) {
            const gKey = grunts[Math.floor(i / 2) % grunts.length];
            this._playBuffer(gKey, { gain: 0.85, delaySec: 0.05 });
          }
        }, ms);
      });

      // Heavy knockout smash right before dust cloud clears
      const finalMs = Math.max(300, Math.round(dustDurationSec * 1000 - (dustDurationSec <= 1.5 ? 240 : 330)));
      this._scheduleTimeout(() => {
        if (!this._playBuffer("final_impact", { gain: 1.0 })) {
          this._synthImpactFallback(9);
        }
      }, finalMs);
    }

    // ==================== WIN & LOSE RESULTS ====================
    playVictorySequence() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();
      this.clearScheduled();

      const ok1 = this._playBuffer("confetti_pop", { gain: 0.85 });
      const ok2 = this._playBuffer("crowd_cheer", { gain: 0.68, delaySec: 0.08 });
      const ok3 = this._playBuffer("victory_fanfare", { gain: 0.78, delaySec: 0.35 });
      this._playBuffer("win_voice_you_win", { gain: 1.35, rate: 1.0, delaySec: 0.04 });
      if (!ok1 || !ok2 || !ok3) {
        this._synthWinFallback();
      }
    }

    playWin() {
      this.playVictorySequence();
    }

    playDefeatSequence() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();
      this.clearScheduled();

      // Synchronized heavy buzzer with giant Red X flash, then descending sad trombone.
      // Never plays mocking laugh unless a meme character is displayed.
      const ok1 = this._playBuffer("lose_buzzer", { gain: 0.98 });
      const ok2 = this._playBuffer("sad_trombone", { gain: 0.94, delaySec: 0.50 });
      if (!ok1 || !ok2) {
        this._synthLoseFallback();
      }
    }

    playLose() {
      this.playDefeatSequence();
    }

    // ==================== SYNTHESIS FALLBACKS (IF FILE FETCH UNAVAILABLE) ====================
    _synthStartFallback() {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        const st = t + idx * 0.055;
        osc.frequency.setValueAtTime(f, st);
        gain.gain.setValueAtTime(0.24, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(st);
        osc.stop(st + 0.24);
      });
    }

    _synthPositiveFallback(streak) {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const shift = Math.pow(2, Math.min(streak, 6) / 12);
      [587.33, 739.99, 880.0, 1174.66].forEach((base, idx) => {
        const st = t + idx * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(base * shift, st);
        g.gain.setValueAtTime(0.24, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(st);
        osc.stop(st + 0.26);
      });
    }

    _synthNegativeFallback() {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(210, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.54);
      g.gain.setValueAtTime(0.30, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t + 0.14);
      osc.stop(t + 0.58);
    }

    _synthHazardFallback() {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const buz = ctx.createOscillator();
      const bg = ctx.createGain();
      buz.type = "square";
      buz.frequency.setValueAtTime(125, t);
      bg.gain.setValueAtTime(0.28, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      buz.connect(bg);
      bg.connect(this.sfxGain);
      buz.start(t);
      buz.stop(t + 0.25);
    }

    _synthImpactFallback(idx) {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(190 + (idx % 3) * 35, t);
      thud.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      tg.gain.setValueAtTime(0.50, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      thud.connect(tg);
      tg.connect(this.sfxGain);
      thud.start(t);
      thud.stop(t + 0.19);
    }

    _synthWinFallback() {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, t + idx * 0.11);
        g.gain.setValueAtTime(0.28, t + idx * 0.11);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.11 + 0.35);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t + idx * 0.11);
        osc.stop(t + idx * 0.11 + 0.37);
      });
    }

    _synthLoseFallback() {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      [311.13, 293.66, 277.18, 261.63].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(f, t + idx * 0.24);
        osc.frequency.linearRampToValueAtTime(f * 0.90, t + idx * 0.24 + 0.22);
        g.gain.setValueAtTime(0.25, t + idx * 0.24);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.24 + 0.24);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(t + idx * 0.24);
        osc.stop(t + idx * 0.24 + 0.26);
      });
    }
  }

  global.AUDIO_MANIFEST = AUDIO_MANIFEST;
  global.AudioEngine = AudioEngine;
})(window);
