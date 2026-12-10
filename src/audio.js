(function (global) {
  "use strict";

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.bgmRunning = false;
      this.bgmTimer = null;
      this.nextNoteTime = 0;
      this.stepIndex = 0;
      this.pendingTimeouts = new Set();
      this.activeNodes = new Set();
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
        this.sfxGain.gain.value = 0.85;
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

    _trackNode(node, stopTime) {
      this.activeNodes.add(node);
      node.onended = () => this.activeNodes.delete(node);
      try {
        node.stop(stopTime);
      } catch (_) {}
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

    // ==================== 130 BPM PHONK / HYPER-CASUAL BGM ====================
    startBgm() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.stopBgm();
      this.bgmRunning = true;
      this.stepIndex = 0;
      this.nextNoteTime = ctx.currentTime + 0.04;

      const stepDuration = 60 / 130 / 4; // 16th note at 130 BPM (~0.11538s)
      const lookaheadSec = 0.14;

      this.bgmTimer = setInterval(() => {
        if (!this.bgmRunning || !this.ctx) return;
        while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
          this._playBgmStep(this.stepIndex, this.nextNoteTime, stepDuration);
          this.nextNoteTime += stepDuration;
          this.stepIndex = (this.stepIndex + 1) % 16;
        }
      }, 25);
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
      // Punchy 4-on-the-floor + hyper-casual kick on 0, 4, 8, 12 + syncopation on 14
      if (step === 0 || step === 4 || step === 8 || step === 12 || step === 14) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.105);
        gain.gain.setValueAtTime(0.95, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        this._trackNode(osc, t + 0.15);
      }

      // Crisp off-beat hi-hats (plus 16th roll on 15)
      if (step % 2 === 1 || step === 14) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(6800, t);
        const gain = ctx.createGain();
        const level = step % 4 === 2 ? 0.26 : 0.16;
        gain.gain.setValueAtTime(level, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        src.connect(hp);
        hp.connect(gain);
        gain.connect(this.bgmGain);
        src.start(t);
        this._trackNode(src, t + 0.05);
      }

      // Snappy Phonk clap/snare on beats 2 & 4 (steps 4 & 12)
      if (step === 4 || step === 12) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1900, t);
        bp.Q.value = 1.4;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(this.bgmGain);
        src.start(t);
        this._trackNode(src, t + 0.10);
      }

      // Phonk / Hyper-casual sawtooth bassline groove (F1=43.65, Ab1=51.91, C2=65.41, Db2=69.30, Eb2=77.78)
      const bassPattern = [
        43.65, 0, 43.65, 51.91,
        43.65, 0, 65.41, 0,
        43.65, 0, 43.65, 51.91,
        69.30, 0, 65.41, 51.91
      ];
      const freq = bassPattern[step];
      if (freq > 0) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, t);

        filter.type = "lowpass";
        filter.Q.setValueAtTime(4.2, t);
        filter.frequency.setValueAtTime(620, t);
        filter.frequency.exponentialRampToValueAtTime(160, t + stepDur * 1.3);

        gain.gain.setValueAtTime(0.42, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.45);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmGain);
        osc.start(t);
        this._trackNode(osc, t + stepDur * 1.5);
      }

      // Subtle Phonk cowbell melody hook on bars
      const cowbell = [0, 0, 587.33, 0, 0, 698.46, 0, 587.33, 0, 0, 523.25, 0, 622.25, 0, 587.33, 0];
      const cf = cowbell[step];
      if (cf > 0) {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc1.type = "triangle";
        osc2.type = "square";
        osc1.frequency.setValueAtTime(cf, t);
        osc2.frequency.setValueAtTime(cf * 1.48, t);
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1100, t);
        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc1.connect(bp);
        osc2.connect(bp);
        bp.connect(gain);
        gain.connect(this.bgmGain);
        osc1.start(t);
        osc2.start(t);
        this._trackNode(osc1, t + 0.12);
        this._trackNode(osc2, t + 0.12);
      }
    }

    // ==================== SFX ====================
    playStartChime() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        const start = t + idx * 0.055;
        osc.frequency.setValueAtTime(f, start);
        gain.gain.setValueAtTime(0.24, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(start);
        this._trackNode(osc, start + 0.24);
      });
    }

    playRedGate(comboStreak = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      // +1 semitone per consecutive Red Gate hit
      const shift = Math.pow(2, comboStreak / 12);
      const arp = [523.25, 659.25, 783.99, 1046.5];
      arp.forEach((base, idx) => {
        const start = t + idx * 0.048;
        const freq = base * shift;

        const sine = ctx.createOscillator();
        const tri = ctx.createOscillator();
        const gain = ctx.createGain();

        sine.type = "sine";
        tri.type = "triangle";
        sine.frequency.setValueAtTime(freq, start);
        tri.frequency.setValueAtTime(freq * 2, start);

        gain.gain.setValueAtTime(0.28, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

        sine.connect(gain);
        tri.connect(gain);
        gain.connect(this.sfxGain);

        sine.start(start);
        tri.start(start);
        this._trackNode(sine, start + 0.30);
        this._trackNode(tri, start + 0.30);
      });
    }

    playGreenGate() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      // Rapid crunchy noise bursts
      for (let i = 0; i < 4; i++) {
        const start = t + i * 0.05;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1250 + i * 240, start);
        bp.Q.value = 2.0;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.45, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.042);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(this.sfxGain);
        src.start(start);
        this._trackNode(src, start + 0.046);
      }

      // Descending comedic "womp/bruh" sawtooth slide (220Hz -> 90Hz)
      const slideStart = t + 0.16;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, slideStart);
      osc.frequency.exponentialRampToValueAtTime(90, slideStart + 0.36);

      lp.type = "lowpass";
      lp.frequency.setValueAtTime(750, slideStart);
      lp.frequency.exponentialRampToValueAtTime(240, slideStart + 0.36);

      gain.gain.setValueAtTime(0.35, slideStart);
      gain.gain.exponentialRampToValueAtTime(0.001, slideStart + 0.40);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(slideStart);
      this._trackNode(osc, slideStart + 0.42);
    }

    playSpikeHit() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      // Sharp metallic clang partials
      [1480, 2190, 3120].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.16);
        gain.gain.setValueAtTime(0.22 / (i + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        this._trackNode(osc, t + 0.19);
      });

      // Short low square wave buzzer (110Hz, 180ms)
      const buz = ctx.createOscillator();
      const buzGain = ctx.createGain();
      buz.type = "square";
      buz.frequency.setValueAtTime(110, t);
      buzGain.gain.setValueAtTime(0.32, t);
      buzGain.gain.setValueAtTime(0.28, t + 0.14);
      buzGain.gain.exponentialRampToValueAtTime(0.001, t + 0.185);
      buz.connect(buzGain);
      buzGain.connect(this.sfxGain);
      buz.start(t);
      this._trackNode(buz, t + 0.19);
    }

    playBossFightSequence() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.clearScheduled();
      const offsetsMs = [0, 310, 620, 910, 1240, 1580, 1940];
      offsetsMs.forEach((ms, idx) => {
        this._scheduleTimeout(() => {
          this._playCartoonPunch(idx);
        }, ms);
      });
    }

    _playCartoonPunch(index) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;

      // Whoosh noise sweep
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(520 + (index % 3) * 180, t);
      bp.frequency.exponentialRampToValueAtTime(1900, t + 0.08);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.28, t);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
      whoosh.connect(bp);
      bp.connect(wg);
      wg.connect(this.sfxGain);
      whoosh.start(t);
      this._trackNode(whoosh, t + 0.11);

      // Punch thud
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = "sine";
      const startFreq = 195 + (index % 2) * 35;
      thud.frequency.setValueAtTime(startFreq, t + 0.03);
      thud.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      tg.gain.setValueAtTime(0.55, t + 0.03);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      thud.connect(tg);
      tg.connect(this.sfxGain);
      thud.start(t + 0.03);
      this._trackNode(thud, t + 0.20);
    }

    playWin() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      // Bright major triumph jingle (C5 - E5 - G5 - C6 fanfare)
      const melody = [
        { f: 523.25, dt: 0.0, dur: 0.14 },
        { f: 659.25, dt: 0.11, dur: 0.14 },
        { f: 783.99, dt: 0.22, dur: 0.14 },
        { f: 1046.5, dt: 0.34, dur: 0.55 }
      ];
      melody.forEach((n) => {
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc2.type = "sine";
        osc.frequency.setValueAtTime(n.f, t + n.dt);
        osc2.frequency.setValueAtTime(n.f * 0.5, t + n.dt);
        gain.gain.setValueAtTime(0.32, t + n.dt);
        gain.gain.exponentialRampToValueAtTime(0.001, t + n.dt + n.dur);
        osc.connect(gain);
        osc2.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t + n.dt);
        osc2.start(t + n.dt);
        this._trackNode(osc, t + n.dt + n.dur + 0.02);
        this._trackNode(osc2, t + n.dt + n.dur + 0.02);
      });

      // Harmony chord swell
      [523.25, 659.25, 783.99].forEach((f) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, t + 0.34);
        gain.gain.setValueAtTime(0.14, t + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t + 0.34);
        this._trackNode(osc, t + 1.28);
      });

      // Synthesized crowd cheer swell (bandpass filtered noise)
      const crowd = ctx.createBufferSource();
      crowd.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1050, t);
      bp.frequency.linearRampToValueAtTime(1650, t + 0.6);
      bp.frequency.linearRampToValueAtTime(1150, t + 1.5);
      bp.Q.value = 0.7;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, t);
      cg.gain.linearRampToValueAtTime(0.28, t + 0.35);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 1.55);

      crowd.connect(bp);
      bp.connect(cg);
      cg.connect(this.sfxGain);
      crowd.start(t);
      this._trackNode(crowd, t + 1.6);
    }

    playLose() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      // Descending "wah-wah-wah-waaaah" trombone synth
      const notes = [
        { f: 311.13, dt: 0.0, dur: 0.22, slideTo: 298 },
        { f: 293.66, dt: 0.24, dur: 0.22, slideTo: 282 },
        { f: 277.18, dt: 0.48, dur: 0.22, slideTo: 266 },
        { f: 261.63, dt: 0.72, dur: 0.65, slideTo: 222 }
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(n.f, t + n.dt);
        osc.frequency.linearRampToValueAtTime(n.slideTo, t + n.dt + n.dur);

        lp.type = "lowpass";
        lp.frequency.setValueAtTime(920, t + n.dt);
        lp.frequency.linearRampToValueAtTime(420, t + n.dt + n.dur);

        gain.gain.setValueAtTime(0.28, t + n.dt);
        gain.gain.exponentialRampToValueAtTime(0.001, t + n.dt + n.dur);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t + n.dt);
        this._trackNode(osc, t + n.dt + n.dur + 0.03);
      });

      // Rapid staccato high-pitched "mocking laugh" synth notes when meme dog slides up (~0.65s)
      const laughStart = 0.68;
      const laughNotes = [740, 880, 740, 880, 780, 930, 780];
      laughNotes.forEach((f, idx) => {
        const st = t + laughStart + idx * 0.095;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, st);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, st + 0.075);
        gain.gain.setValueAtTime(0.24, st);
        gain.gain.exponentialRampToValueAtTime(0.001, st + 0.08);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(st);
        this._trackNode(osc, st + 0.085);
      });
    }
  }

  global.AudioEngine = AudioEngine;
})(window);
