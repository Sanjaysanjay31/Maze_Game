(function (global) {
  "use strict";

  const LOGICAL_WIDTH = 720;
  const LOGICAL_HEIGHT = 1280;
  const VANISHING_X = 360;
  const VANISHING_Y = 260;
  const PLAYER_Y = 1040;
  const TRACK_HALF_WIDTH_AT_PLAYER = 305;

  const STATES = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    BOSS_FIGHT: "BOSS_FIGHT",
    RESULT_WIN: "RESULT_WIN",
    RESULT_LOSE: "RESULT_LOSE"
  };

  class FatLionGame {
    constructor(canvas, assets, audio) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.assets = assets;
      this.audio = audio;
      this.vfx = new global.VFXEngine(LOGICAL_WIDTH, LOGICAL_HEIGHT, VANISHING_X, VANISHING_Y);

      this.state = STATES.TITLE;
      this.playCount = 0;
      this.rafId = null;
      this.lastTimestamp = 0;

      // Global idle clock (always advances at 60fps-normalized dt)
      this.clock = 0;
      this.trackScroll = 0;

      // Mute button bounds in logical coords
      this.muteBtn = { x: 644, y: 22, w: 54, h: 54 };
      // Start & Restart CTA buttons in logical coords
      this.startBtn = { x: 180, y: 1110, w: 360, h: 92 };
      this.restartBtn = { x: 190, y: 1138, w: 340, h: 86 };

      // Input state
      this.isDragging = false;
      this.activePointerId = null;
      this.lastPointerLogicalX = 0;

      this._initRunState();
      this._bindInput();
    }

    _initRunState() {
      this.stage = 1;
      this.redStreak = 0;
      this.runTime = 0;
      this.stateTime = 0;

      // Player position in normalized track coords [-0.68 .. +0.68], lanes at -0.50 / +0.50
      this.playerNormX = 0.0;
      this.targetNormX = 0.0;
      this.prevPlayerNormX = 0.0;
      this.playerVelX = 0;

      // Animation timers
      this.spritePopTimer = 0;
      this.spriteSquashTimer = 0;
      this.damageFlashTimer = 0;
      this.spikeInvulnTimer = 0;

      // HUD 5 slots
      this.hudSlots = Array.from({ length: 5 }, () => ({
        icon: "icon_question",
        popTimer: 0
      }));

      // Level timeline
      this.timeline = global.buildLevelTimeline(this.playCount);
      this.vfx.reset();
    }

    startLoop() {
      if (this.rafId !== null) return;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        // Clamp dt to prevent giant jumps on tab switch while supporting 60/120/144Hz identically
        const dt = Math.min(0.05, Math.max(0.0001, rawDt));
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    destroy() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.audio.stopBgm();
      this.audio.clearScheduled();
    }

    // ==================== INPUT HANDLING ====================
    _toLogicalPoint(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = LOGICAL_WIDTH / Math.max(1, rect.width);
      const scaleY = LOGICAL_HEIGHT / Math.max(1, rect.height);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    }

    _hitBox(pt, box) {
      return pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
    }

    _bindInput() {
      this.canvas.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.audio.unlock();
        const pt = this._toLogicalPoint(e.clientX, e.clientY);

        if (this._hitBox(pt, this.muteBtn)) {
          this.audio.toggleMute();
          return;
        }

        if (this.state === STATES.TITLE) {
          this.startGame();
          return;
        }

        if ((this.state === STATES.RESULT_WIN || this.state === STATES.RESULT_LOSE) && this.stateTime > 0.35) {
          if (this._hitBox(pt, this.restartBtn)) {
            this.restartGame();
          }
          return;
        }

        if (this.state === STATES.PLAYING) {
          this.isDragging = true;
          this.activePointerId = e.pointerId;
          this.lastPointerLogicalX = pt.x;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (!this.isDragging || e.pointerId !== this.activePointerId) return;
        if (this.state !== STATES.PLAYING) return;
        const pt = this._toLogicalPoint(e.clientX, e.clientY);
        const dx = pt.x - this.lastPointerLogicalX;
        this.lastPointerLogicalX = pt.x;
        const normDelta = dx / (TRACK_HALF_WIDTH_AT_PLAYER * 0.92);
        this.targetNormX = Math.max(-0.68, Math.min(0.68, this.targetNormX + normDelta));
      });

      const endDrag = (e) => {
        if (e.pointerId === this.activePointerId) {
          this.isDragging = false;
          this.activePointerId = null;
        }
      };
      this.canvas.addEventListener("pointerup", endDrag);
      this.canvas.addEventListener("pointercancel", endDrag);

      window.addEventListener("keydown", (e) => {
        if (["ArrowLeft", "ArrowRight", "Space", " "].includes(e.key)) {
          e.preventDefault();
        }
        this.audio.unlock();

        if (e.key === "m" || e.key === "M") {
          this.audio.toggleMute();
          return;
        }

        if (this.state === STATES.TITLE && (e.key === " " || e.key === "Enter")) {
          this.startGame();
          return;
        }

        if ((this.state === STATES.RESULT_WIN || this.state === STATES.RESULT_LOSE) &&
            this.stateTime > 0.35 && (e.key === " " || e.key === "Enter")) {
          this.restartGame();
          return;
        }

        if (this.state === STATES.PLAYING) {
          if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
            this.targetNormX = -0.50;
          } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
            this.targetNormX = 0.50;
          }
        }
      });
    }

    // ==================== STATE TRANSITIONS ====================
    startGame() {
      this.audio.unlock();
      this._initRunState();
      this.state = STATES.PLAYING;
      this.audio.playStartChime();
      this.audio.startBgm();
    }

    restartGame() {
      this.playCount += 1;
      this.audio.stopBgm();
      this.audio.clearScheduled();
      this._initRunState();
      this.state = STATES.PLAYING;
      this.audio.playStartChime();
      this.audio.startBgm();
    }

    _enterBossFight() {
      this.state = STATES.BOSS_FIGHT;
      this.stateTime = 0;
      this.isDragging = false;
      this.audio.stopBgm();
      this.audio.playBossFightSequence();
      this.vfx.initBossFightStars(VANISHING_X, 920);
    }

    _enterResultScreen() {
      this.stateTime = 0;
      this.vfx.fightStars.length = 0;
      if (this.stage === 5) {
        this.state = STATES.RESULT_WIN;
        this.vfx.spawnWinConfetti(140);
        this.audio.playWin();
      } else {
        this.state = STATES.RESULT_LOSE;
        this.vfx.triggerShake(0.35, 14);
        this.audio.playLose();
      }
    }

    // ==================== PROJECTION HELPERS ====================
    projectZ(z) {
      const clampedZ = Math.max(0, Math.min(1.15, z));
      const perspective = Math.pow(clampedZ, 2.2);
      const y = VANISHING_Y + perspective * (PLAYER_Y - VANISHING_Y);
      const scale = 0.15 + 0.85 * perspective;
      const trackHalfW = TRACK_HALF_WIDTH_AT_PLAYER * scale;
      return { z: clampedZ, perspective, y, scale, trackHalfW };
    }

    // ==================== UPDATE LOOP ====================
    update(dt) {
      this.clock += dt;
      this.stateTime += dt;

      // Update slot pop animations
      for (let i = 0; i < this.hudSlots.length; i++) {
        if (this.hudSlots[i].popTimer > 0) {
          this.hudSlots[i].popTimer = Math.max(0, this.hudSlots[i].popTimer - dt);
        }
      }

      if (this.spritePopTimer > 0) this.spritePopTimer = Math.max(0, this.spritePopTimer - dt);
      if (this.spriteSquashTimer > 0) this.spriteSquashTimer = Math.max(0, this.spriteSquashTimer - dt);
      if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.spikeInvulnTimer > 0) this.spikeInvulnTimer = Math.max(0, this.spikeInvulnTimer - dt);

      if (this.state === STATES.TITLE) {
        this.trackScroll = (this.trackScroll + dt * 0.65) % 1;
        this.vfx.update(dt, 0.35);
        return;
      }

      if (this.state === STATES.PLAYING) {
        this.runTime += dt;
        const speedMult = this.runTime < 1.5 ? 0.65 + (this.runTime / 1.5) * 0.95 : 1.60;
        this.trackScroll = (this.trackScroll + dt * speedMult) % 1;
        this.vfx.update(dt, this.runTime < 1.5 ? 0.4 + (this.runTime / 1.5) * 0.6 : 1.0);

        // Smooth delta-time-independent horizontal interpolation (0.18 per 60Hz frame)
        const lerpAlpha = 1 - Math.pow(1 - 0.18, dt * 60);
        this.prevPlayerNormX = this.playerNormX;
        this.playerNormX += (this.targetNormX - this.playerNormX) * lerpAlpha;
        this.playerNormX = Math.max(-0.68, Math.min(0.68, this.playerNormX));
        this.playerVelX = (this.playerNormX - this.prevPlayerNormX) / dt;

        // Check gate and spike collisions
        this._updateObstaclesAndCollisions();

        // Transition to Boss Fight at exact 15.5s timeline mark
        if (this.runTime >= this.timeline.bossFightStart) {
          this._enterBossFight();
        }
        return;
      }

      if (this.state === STATES.BOSS_FIGHT) {
        this.runTime += dt;
        this.vfx.update(dt, 0.3);
        const bossDuration = this.timeline.resultStart - this.timeline.bossFightStart; // 2.5s
        // Continuous punch shake during dust fight
        if (this.stateTime >= 0.28) {
          this.vfx.triggerShake(0.08, 10);
        }
        if (this.stateTime >= bossDuration) {
          this._enterResultScreen();
        }
        return;
      }

      if (this.state === STATES.RESULT_WIN || this.state === STATES.RESULT_LOSE) {
        this.runTime = Math.min(this.timeline.totalDuration, this.runTime + dt);
        this.vfx.update(dt, 0.0);
      }
    }

    _updateObstaclesAndCollisions() {
      const items = this.timeline.items;
      const playerScreenX = VANISHING_X + this.playerNormX * TRACK_HALF_WIDTH_AT_PLAYER;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.triggered) continue;
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);

        if (item.type === "gate_pair") {
          if (z >= 0.92) {
            item.triggered = true;
            const chosenSide = this.playerNormX < 0 ? "left" : "right";
            const hitRed = chosenSide === item.redSide;

            if (hitRed) {
              this.stage = Math.min(5, this.stage + 1);
              this.redStreak += 1;
              this.hudSlots[item.slotIndex] = { icon: "icon_treadmill", popTimer: 0.32 };
              this.spritePopTimer = 0.18;
              this.audio.playRedGate(this.redStreak - 1);
              this.vfx.spawnFloatingText("+1 💪", playerScreenX, PLAYER_Y - 170, "#4ade80", "#052e16");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 80, ["#fde047", "#4ade80", "#ef4444", "#ffffff"], 20);
            } else {
              this.stage = Math.max(1, this.stage - 1);
              this.redStreak = 0;
              this.hudSlots[item.slotIndex] = { icon: "icon_junkfood", popTimer: 0.32 };
              this.spriteSquashTimer = 0.24;
              this.audio.playGreenGate();
              this.vfx.spawnFloatingText("-1 🍔", playerScreenX, PLAYER_Y - 170, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 80, ["#f97316", "#facc15", "#22c55e", "#ef4444"], 16);
            }
          }
        } else if (item.type === "spikes") {
          // Forgiving spike hitbox: 80% of visual width centered at lane (-0.50 or +0.50)
          if (z >= 0.92 && z <= 1.04 && this.spikeInvulnTimer <= 0) {
            const laneCenter = item.lane === "left" ? -0.50 : 0.50;
            const forgivingHalfWidth = 0.42 * 0.80; // 0.336 normalized track units
            if (Math.abs(this.playerNormX - laneCenter) <= forgivingHalfWidth) {
              item.triggered = true;
              this.stage = Math.max(1, this.stage - 1);
              this.redStreak = 0;
              this.damageFlashTimer = 0.25;
              this.spikeInvulnTimer = 0.50;
              this.vfx.triggerShake(0.30, 14);
              this.audio.playSpikeHit();
              this.vfx.spawnFloatingText("OUCH! -1", playerScreenX, PLAYER_Y - 180, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 30, ["#ef4444", "#cbd5e1", "#f97316"], 18);
            }
          }
        }
      }
    }

    // ==================== RENDERING ====================
    render() {
      const ctx = this.ctx;
      ctx.save();

      // Apply camera shake offset
      const shake = this.vfx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Bright clean sky-blue gradient + distant clouds + horizon
      this._drawBackground(ctx);

      // 2. 3D-style pseudo-perspective conveyor/runway track
      this._drawTrack(ctx);

      // 3. Approaching gates, spikes & Gorilla boss
      if (this.state === STATES.PLAYING) {
        this._drawWorldEntities(ctx);
      }

      // 4. Player / Boss Fight / Result center stage characters
      if (this.state === STATES.TITLE) {
        this._drawLion(ctx, VANISHING_X, PLAYER_Y, 1.0);
      } else if (this.state === STATES.PLAYING) {
        const px = VANISHING_X + this.playerNormX * TRACK_HALF_WIDTH_AT_PLAYER;
        this._drawLion(ctx, px, PLAYER_Y, 1.0);
      } else if (this.state === STATES.BOSS_FIGHT) {
        this._drawBossFight(ctx);
      } else if (this.state === STATES.RESULT_WIN) {
        this._drawWinStage(ctx);
      } else if (this.state === STATES.RESULT_LOSE) {
        this._drawLoseStage(ctx);
      }

      // 5. Anime speed lines along outer edges (active in Title gently, strong in Playing/Boss)
      if (this.state === STATES.TITLE) {
        this.vfx.drawSpeedLines(ctx, 0.28);
      } else if (this.state === STATES.PLAYING || this.state === STATES.BOSS_FIGHT) {
        const ramp = this.state === STATES.PLAYING ? Math.min(1, 0.45 + this.runTime * 0.45) : 0.7;
        this.vfx.drawSpeedLines(ctx, ramp);
      }

      // 6. Burst particles & floating combat text
      this.vfx.drawParticles(ctx);
      this.vfx.drawFloatingTexts(ctx);

      // 7. Win confetti rain
      if (this.state === STATES.RESULT_WIN) {
        this.vfx.drawConfetti(ctx);
      }

      // 8. Top HUD (always drawn cleanly above horizon y=260!)
      this._drawTopHUD(ctx);

      // 9. Overlay UI banners & buttons (Title / Win / Lose)
      if (this.state === STATES.TITLE) {
        this._drawTitleOverlay(ctx);
      } else if (this.state === STATES.RESULT_WIN) {
        this._drawResultOverlay(ctx, true);
      } else if (this.state === STATES.RESULT_LOSE) {
        this._drawResultOverlay(ctx, false);
      }

      ctx.restore();
    }

    _drawBackground(ctx) {
      // Bright sky-blue gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, VANISHING_Y + 20);
      skyGrad.addColorStop(0, "#38bdf8");
      skyGrad.addColorStop(0.65, "#bae6fd");
      skyGrad.addColorStop(1, "#e0f2fe");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-20, -20, LOGICAL_WIDTH + 40, VANISHING_Y + 40);

      // Lower side ground / turf beside the trapezoidal track
      const turfGrad = ctx.createLinearGradient(0, VANISHING_Y, 0, LOGICAL_HEIGHT + 20);
      turfGrad.addColorStop(0, "#7dd3fc");
      turfGrad.addColorStop(0.15, "#60a5fa");
      turfGrad.addColorStop(1, "#3b82f6");
      ctx.fillStyle = turfGrad;
      ctx.fillRect(-20, VANISHING_Y, LOGICAL_WIDTH + 40, LOGICAL_HEIGHT - VANISHING_Y + 40);

      // Subtle drifting distant cartoon clouds above horizon
      const drift = (this.clock * 14) % (LOGICAL_WIDTH + 220);
      const drawCloud = (cx, cy, s) => {
        ctx.save();
        ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
        ctx.beginPath();
        ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
        ctx.arc(cx + 22 * s, cy - 8 * s, 28 * s, 0, Math.PI * 2);
        ctx.arc(cx + 46 * s, cy, 22 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawCloud((110 + drift * 0.4) % (LOGICAL_WIDTH + 160) - 80, 178, 0.9);
      drawCloud((470 + drift * 0.25) % (LOGICAL_WIDTH + 160) - 80, 152, 1.05);
      drawCloud((290 + drift * 0.32) % (LOGICAL_WIDTH + 160) - 80, 212, 0.7);

      // Clean bright horizon band
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.fillRect(-20, VANISHING_Y - 3, LOGICAL_WIDTH + 40, 6);
    }

    _drawTrack(ctx) {
      const topHalf = TRACK_HALF_WIDTH_AT_PLAYER * 0.15;
      const botPerspective = (LOGICAL_HEIGHT - VANISHING_Y) / (PLAYER_Y - VANISHING_Y);
      const botScale = 0.15 + 0.85 * botPerspective;
      const botHalf = TRACK_HALF_WIDTH_AT_PLAYER * botScale;

      // Trapezoidal grey runway
      const roadGrad = ctx.createLinearGradient(0, VANISHING_Y, 0, LOGICAL_HEIGHT);
      roadGrad.addColorStop(0, "#94a3b8");
      roadGrad.addColorStop(0.45, "#788292");
      roadGrad.addColorStop(1, "#5c6473");

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(VANISHING_X - topHalf, VANISHING_Y);
      ctx.lineTo(VANISHING_X + topHalf, VANISHING_Y);
      ctx.lineTo(VANISHING_X + botHalf, LOGICAL_HEIGHT);
      ctx.lineTo(VANISHING_X - botHalf, LOGICAL_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = roadGrad;
      ctx.fill();

      // Clip inside runway for scrolling conveyor slats & dashed lane divider
      ctx.clip();

      // Scrolling horizontal conveyor slats (accelerating visually via z^2.2)
      const slatCount = 11;
      for (let i = 0; i < slatCount; i++) {
        const z = (i + this.trackScroll) / slatCount;
        const p = Math.pow(z, 2.2) * botPerspective;
        const y = VANISHING_Y + p * (PLAYER_Y - VANISHING_Y);
        const halfW = TRACK_HALF_WIDTH_AT_PLAYER * (0.15 + 0.85 * p);
        const lineH = Math.max(1.5, 5.5 * (0.15 + 0.85 * p));
        ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
        ctx.fillRect(VANISHING_X - halfW, y - lineH * 0.5, halfW * 2, lineH);
      }

      // Animated scrolling white dashed center lane divider
      const dashCount = 10;
      for (let i = 0; i < dashCount; i++) {
        const z0 = (i + this.trackScroll) / dashCount;
        const z1 = Math.min(1.15, z0 + 0.42 / dashCount);
        const p0 = Math.pow(z0, 2.2) * botPerspective;
        const p1 = Math.pow(z1, 2.2) * botPerspective;
        const y0 = VANISHING_Y + p0 * (PLAYER_Y - VANISHING_Y);
        const y1 = VANISHING_Y + p1 * (PLAYER_Y - VANISHING_Y);
        const w0 = 3 + 12 * p0;
        const w1 = 3 + 12 * p1;
        ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
        ctx.beginPath();
        ctx.moveTo(VANISHING_X - w0 * 0.5, y0);
        ctx.lineTo(VANISHING_X + w0 * 0.5, y0);
        ctx.lineTo(VANISHING_X + w1 * 0.5, y1);
        ctx.lineTo(VANISHING_X - w1 * 0.5, y1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Bright red/white striped side guardrails along both track edges
      const railSegs = 14;
      for (let i = 0; i < railSegs; i++) {
        const z0 = (i + this.trackScroll) / railSegs;
        const z1 = (i + 1 + this.trackScroll) / railSegs;
        const p0 = Math.pow(Math.min(1.18, z0), 2.2) * botPerspective;
        const p1 = Math.pow(Math.min(1.18, z1), 2.2) * botPerspective;
        const y0 = VANISHING_Y + p0 * (PLAYER_Y - VANISHING_Y);
        const y1 = VANISHING_Y + p1 * (PLAYER_Y - VANISHING_Y);
        const s0 = 0.15 + 0.85 * p0;
        const s1 = 0.15 + 0.85 * p1;
        const hw0 = TRACK_HALF_WIDTH_AT_PLAYER * s0;
        const hw1 = TRACK_HALF_WIDTH_AT_PLAYER * s1;
        const rw0 = 4 + 16 * s0;
        const rw1 = 4 + 16 * s1;

        const isRed = i % 2 === 0;
        ctx.fillStyle = isRed ? "#ef4444" : "#f8fafc";

        // Left guardrail segment
        ctx.beginPath();
        ctx.moveTo(VANISHING_X - hw0 - rw0, y0);
        ctx.lineTo(VANISHING_X - hw0 + rw0 * 0.2, y0);
        ctx.lineTo(VANISHING_X - hw1 + rw1 * 0.2, y1);
        ctx.lineTo(VANISHING_X - hw1 - rw1, y1);
        ctx.closePath();
        ctx.fill();

        // Right guardrail segment
        ctx.beginPath();
        ctx.moveTo(VANISHING_X + hw0 - rw0 * 0.2, y0);
        ctx.lineTo(VANISHING_X + hw0 + rw0, y0);
        ctx.lineTo(VANISHING_X + hw1 + rw1, y1);
        ctx.lineTo(VANISHING_X + hw1 - rw1 * 0.2, y1);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawWorldEntities(ctx) {
      const drawList = [];

      // Collect approaching Gorilla Boss behind Gate 5 (spawns at t=13.2s -> reaches z=0.86 at t=15.5s)
      if (this.runTime >= 13.2) {
        const gZ = Math.min(0.86, ((this.runTime - 13.2) / (this.timeline.bossFightStart - 13.2)) * 0.86);
        drawList.push({ kind: "gorilla", z: gZ });
      }

      // Collect active gates & spikes
      const items = this.timeline.items;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);
        if (z < 0 || z > 1.12) continue;
        if (item.type === "gate_pair" && item.triggered && z > 1.03) continue;
        drawList.push({ kind: item.type, z, item });
      }

      // Painter's algorithm: draw furthest objects first
      drawList.sort((a, b) => a.z - b.z);

      for (let i = 0; i < drawList.length; i++) {
        const entry = drawList[i];
        const proj = this.projectZ(entry.z);
        if (entry.kind === "gorilla") {
          const aspect = this.assets.getAspect("gorilla_boss", 0.92);
          const gh = 300 * proj.scale;
          const gw = gh * aspect;
          // Subtle running bob
          const bob = Math.abs(Math.sin(this.clock * 11)) * 12 * proj.scale;
          this._drawGroundShadow(ctx, VANISHING_X, proj.y, gw * 0.36, 14 * proj.scale, 0.34);
          this.assets.draw(ctx, "gorilla_boss", VANISHING_X - gw * 0.5, proj.y - gh - bob, gw, gh);
        } else if (entry.kind === "gate_pair") {
          const item = entry.item;
          const leftKey = item.redSide === "left" ? "gate_red_treadmill" : "gate_green_junkfood";
          const rightKey = item.redSide === "right" ? "gate_red_treadmill" : "gate_green_junkfood";
          const gw = proj.trackHalfW * 0.94;
          const aspect = this.assets.getAspect(leftKey, 1.13);
          const gh = gw / aspect;
          const leftX = VANISHING_X - proj.trackHalfW * 0.50;
          const rightX = VANISHING_X + proj.trackHalfW * 0.50;

          ctx.save();
          if (item.triggered) {
            ctx.globalAlpha = Math.max(0, 1 - (entry.z - 0.92) / 0.12);
          }
          this._drawGroundShadow(ctx, leftX, proj.y, gw * 0.45, 14 * proj.scale, 0.25);
          this._drawGroundShadow(ctx, rightX, proj.y, gw * 0.45, 14 * proj.scale, 0.25);
          this.assets.draw(ctx, leftKey, leftX - gw * 0.5, proj.y - gh, gw, gh);
          this.assets.draw(ctx, rightKey, rightX - gw * 0.5, proj.y - gh, gw, gh);
          ctx.restore();
        } else if (entry.kind === "spikes") {
          const item = entry.item;
          const laneNorm = item.lane === "left" ? -0.50 : 0.50;
          const sx = VANISHING_X + laneNorm * proj.trackHalfW;
          const sw = proj.trackHalfW * 0.84;
          const aspect = this.assets.getAspect("hazard_spikes", 2.23);
          const sh = sw / aspect;
          this._drawGroundShadow(ctx, sx, proj.y + 4 * proj.scale, sw * 0.46, 12 * proj.scale, 0.35);
          this.assets.draw(ctx, "hazard_spikes", sx - sw * 0.5, proj.y - sh * 0.88, sw, sh);
        }
      }
    }

    _drawGroundShadow(ctx, cx, y, rx, ry, alpha = 0.32) {
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, y, Math.max(4, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawLion(ctx, cx, bottomY, baseScale = 1.0, stageOverride = null) {
      const stage = stageOverride || this.stage;
      const key = `lion_stage${stage}`;
      const aspect = this.assets.getAspect(key, stage <= 2 ? 1.0 : 0.72);

      // Visual sizing calibrated per stage so obese Stage 1 looks wide & heavy and Stage 4/5 look tall & heroic
      const baseHeights = { 1: 280, 2: 274, 3: 294, 4: 314, 5: 326 };
      const h = baseHeights[stage] * baseScale;
      const w = h * aspect;

      // Pop scale on Red Gate hit (1.0 -> 1.25 -> 1.0 over 180ms)
      let popScale = 1.0;
      if (this.spritePopTimer > 0) {
        const t = 1 - this.spritePopTimer / 0.18;
        popScale = 1.0 + 0.25 * Math.sin(t * Math.PI);
      }

      // Squash scale on Green Gate hit
      let squashX = 1.0;
      let squashY = 1.0;
      if (this.spriteSquashTimer > 0) {
        const t = 1 - this.spriteSquashTimer / 0.24;
        const wobbled = Math.sin(t * Math.PI * 2) * (1 - t);
        squashX = 1.0 + 0.18 * wobbled;
        squashY = 1.0 - 0.14 * wobbled;
      }

      // Fast slide tilt & squash/stretch
      const slideNorm = Math.max(-1, Math.min(1, this.playerVelX / 3.5));
      const tilt = this.state === STATES.PLAYING ? slideNorm * 0.14 : 0;
      const slideSX = 1.0 + Math.abs(slideNorm) * 0.05;
      const slideSY = 1.0 - Math.abs(slideNorm) * 0.04;

      // Running bounce when PLAYING
      const runBob = this.state === STATES.PLAYING ? Math.abs(Math.sin(this.clock * 12)) * 12 : 0;
      // Invulnerability blink after spike hit
      const invulnAlpha = (this.spikeInvulnTimer > 0 && Math.floor(this.spikeInvulnTimer * 24) % 2 === 0) ? 0.65 : 1.0;

      this._drawGroundShadow(ctx, cx, bottomY + 6, w * 0.36, 18 * baseScale, 0.32);

      ctx.save();
      ctx.globalAlpha = invulnAlpha;
      ctx.translate(cx, bottomY - runBob);
      ctx.rotate(tilt);
      ctx.scale(popScale * squashX * slideSX, popScale * squashY * slideSY);
      this.assets.draw(ctx, key, -w * 0.5, -h, w, h);

      // 250ms red damage flash on Lion when hit by floor spikes
      if (this.damageFlashTimer > 0) {
        const flashAlpha = (this.damageFlashTimer / 0.25) * 0.58;
        ctx.fillStyle = `rgba(239, 68, 68, ${flashAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, -h * 0.5, w * 0.44, h * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBossFight(ctx) {
      const t = this.stateTime;
      if (t < 0.35) {
        // Convergence dash to center!
        const p = t / 0.35;
        const lionStartX = VANISHING_X + this.playerNormX * TRACK_HALF_WIDTH_AT_PLAYER;
        const lionX = lionStartX + (VANISHING_X - lionStartX) * p;
        const gProj = this.projectZ(0.86 + 0.12 * p);
        const gh = 300 * gProj.scale;
        const gw = gh * this.assets.getAspect("gorilla_boss", 0.92);
        this.assets.draw(ctx, "gorilla_boss", VANISHING_X - gw * 0.5, gProj.y - gh, gw, gh);
        this._drawLion(ctx, lionX, PLAYER_Y, 1.0);
      } else {
        // Dust cloud brawl in center track for remaining ~2.15s
        const cloudT = t - 0.35;
        const pulse = 1.0 + 0.14 * Math.sin(cloudT * 18);
        const wobbleAngle = Math.sin(cloudT * 24) * 0.12;
        const jx = Math.sin(cloudT * 43) * 14;
        const jy = Math.cos(cloudT * 37) * 10;

        const aspect = this.assets.getAspect("vfx_dust_cloud", 1.11);
        const ch = 360 * pulse;
        const cw = ch * aspect;

        this._drawGroundShadow(ctx, VANISHING_X, 1020, 170, 26, 0.36);

        ctx.save();
        ctx.translate(VANISHING_X + jx, 905 + jy);
        ctx.rotate(wobbleAngle);
        this.assets.draw(ctx, "vfx_dust_cloud", -cw * 0.5, -ch * 0.5, cw, ch);
        ctx.restore();

        this.vfx.drawFightStars(ctx, cloudT);
      }
    }

    _drawWinStage(ctx) {
      // Celebratory golden aura behind Stage 5 muscular lion
      const auraPulse = 1 + 0.08 * Math.sin(this.stateTime * 6);
      ctx.save();
      const grad = ctx.createRadialGradient(VANISHING_X, 820, 20, VANISHING_X, 820, 270 * auraPulse);
      grad.addColorStop(0, "rgba(250, 204, 21, 0.65)");
      grad.addColorStop(0.6, "rgba(34, 197, 94, 0.25)");
      grad.addColorStop(1, "rgba(34, 197, 94, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(VANISHING_X, 820, 270 * auraPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const bounce = Math.abs(Math.sin(this.stateTime * 4.5)) * 18;
      this._drawLion(ctx, VANISHING_X, PLAYER_Y - bounce, 1.12, 5);
    }

    _drawLoseStage(ctx) {
      // Gorilla stands victorious in center
      const aspect = this.assets.getAspect("gorilla_boss", 0.92);
      const gh = 355;
      const gw = gh * aspect;
      const chestBeat = 1.0 + 0.04 * Math.sin(this.stateTime * 6);
      this._drawGroundShadow(ctx, VANISHING_X, PLAYER_Y + 6, gw * 0.42, 20, 0.38);

      ctx.save();
      ctx.translate(VANISHING_X, PLAYER_Y);
      ctx.scale(chestBeat, 2.0 - chestBeat);
      this.assets.draw(ctx, "gorilla_boss", -gw * 0.5, -gh, gw, gh);
      ctx.restore();

      // Flash vfx_red_x.png 3 times in center (scale 0.5 -> 1.1)
      const flashDur = 0.34;
      const flashIndex = Math.floor(this.stateTime / flashDur);
      if (flashIndex < 3) {
        const localT = (this.stateTime % flashDur) / flashDur;
        const scale = 0.5 + 0.6 * Math.sin(localT * Math.PI);
        const alpha = Math.sin(localT * Math.PI);
        const xSize = 270 * scale;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        this.assets.draw(ctx, "vfx_red_x", VANISHING_X - xSize * 0.5, 670 - xSize * 0.5, xSize, xSize);
        ctx.restore();
      } else {
        // Keep subtle translucent red X pulsing gently behind banner or fade cleanly
      }

      // Slide meme_dog.png up from bottom edge starting at ~0.68s with slight cheeky wobble
      if (this.stateTime >= 0.65) {
        const dogT = Math.min(1, (this.stateTime - 0.65) / 0.42);
        // Ease out back
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const easeOut = 1 + c3 * Math.pow(dogT - 1, 3) + c1 * Math.pow(dogT - 1, 2);
        const dAspect = this.assets.getAspect("meme_dog", 0.81);
        const dh = 310;
        const dw = dh * dAspect;
        // Position laughing dog on bottom-right/center edge cleanly below Gorilla & above/beside button
        const startY = LOGICAL_HEIGHT + dh + 10;
        const endY = LOGICAL_HEIGHT - 6;
        const curBottomY = startY + (endY - startY) * easeOut;
        const wobble = Math.sin((this.stateTime - 0.65) * 11) * 0.06;

        ctx.save();
        ctx.translate(555, curBottomY);
        ctx.rotate(wobble);
        this.assets.draw(ctx, "meme_dog", -dw * 0.5, -dh, dw, dh);
        ctx.restore();
      }
    }

    // ==================== TOP HUD (NEVER OVERLAPS GATES!) ====================
    _drawTopHUD(ctx) {
      // Top-Center: 5 square slots starting as icon_question.png
      const slotSize = 68;
      const gap = 14;
      const totalW = slotSize * 5 + gap * 4;
      const startX = (LOGICAL_WIDTH - totalW) * 0.5;
      const slotY = 24;

      // Subtle translucent pill backing behind the 5 boxes
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
      ctx.beginPath();
      ctx.roundRect(startX - 12, slotY - 8, totalW + 24, slotSize + 16, 18);
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < 5; i++) {
        const slot = this.hudSlots[i];
        const sx = startX + i * (slotSize + gap);
        let pop = 1.0;
        if (slot.popTimer > 0) {
          const p = 1 - slot.popTimer / 0.32;
          pop = p < 0.45 ? 0.55 + (p / 0.45) * 0.72 : 1.27 - ((p - 0.45) / 0.55) * 0.27;
        }
        ctx.save();
        ctx.translate(sx + slotSize * 0.5, slotY + slotSize * 0.5);
        ctx.scale(pop, pop);
        this.assets.draw(ctx, slot.icon, -slotSize * 0.5, -slotSize * 0.5, slotSize, slotSize);
        ctx.restore();
      }

      // Slim 20s timeline progress bar neatly above horizon (y = 114, clear of y = 260!)
      const barW = 280;
      const barH = 12;
      const barX = (LOGICAL_WIDTH - barW) * 0.5;
      const barY = 114;
      const pct = Math.max(0, Math.min(1, this.runTime / this.timeline.totalDuration));

      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 6);
      ctx.fill();

      const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      barGrad.addColorStop(0, "#ef4444");
      barGrad.addColorStop(0.5, "#facc15");
      barGrad.addColorStop(1, "#22c55e");
      ctx.fillStyle = barGrad;
      if (pct > 0.01) {
        ctx.beginPath();
        ctx.roundRect(barX + 2, barY + 2, Math.max(8, (barW - 4) * pct), barH - 4, 4);
        ctx.fill();
      }
      ctx.restore();

      // Top-Left: hud_gorilla.png with sinusoidal idle bounce (±4px)
      const gorBounce = Math.sin(this.clock * 3.8) * 4;
      const gorH = 134;
      const gorW = gorH * this.assets.getAspect("hud_gorilla", 0.92);
      this.assets.draw(ctx, "hud_gorilla", 22, 114 + gorBounce, gorW, gorH);

      // Top-Right: hud_baby_lion.png with sinusoidal idle bounce (±4px)
      const babyBounce = Math.sin(this.clock * 3.8 + Math.PI * 0.65) * 4;
      const babyH = 134;
      const babyW = babyH * this.assets.getAspect("hud_baby_lion", 0.84);
      this.assets.draw(ctx, "hud_baby_lion", LOGICAL_WIDTH - 22 - babyW, 114 + babyBounce, babyW, babyH);

      // Top-Right Corner: Small Audio Mute/Unmute icon button
      this._drawMuteButton(ctx);
    }

    _drawMuteButton(ctx) {
      const { x, y, w, h } = this.muteBtn;
      const muted = this.audio.isMuted();
      ctx.save();
      ctx.fillStyle = muted ? "rgba(239, 68, 68, 0.88)" : "rgba(15, 23, 42, 0.62)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();

      // Crisp vector speaker glyph
      const cx = x + w * 0.42;
      const cy = y + h * 0.5;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 6);
      ctx.lineTo(cx - 3, cy - 6);
      ctx.lineTo(cx + 6, cy - 13);
      ctx.lineTo(cx + 6, cy + 13);
      ctx.lineTo(cx - 3, cy + 6);
      ctx.lineTo(cx - 10, cy + 6);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      if (!muted) {
        ctx.beginPath();
        ctx.arc(cx + 7, cy, 8, -0.7, 0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 8, cy, 14, -0.7, 0.7);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx + 10, cy - 8);
        ctx.lineTo(cx + 21, cy + 8);
        ctx.moveTo(cx + 21, cy - 8);
        ctx.lineTo(cx + 10, cy + 8);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ==================== TITLE & RESULT OVERLAYS ====================
    _drawTitleOverlay(ctx) {
      // Title banner at upper middle (below HUD mascots, around y = 340..470)
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Title pill
      ctx.fillStyle = "rgba(15, 23, 42, 0.76)";
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(80, 326, 560, 126, 28);
      ctx.fill();
      ctx.stroke();

      ctx.font = "900 42px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#0f172a";
      ctx.strokeText("FAT LION vs", VANISHING_X, 368);
      ctx.fillStyle = "#fde047";
      ctx.fillText("FAT LION vs", VANISHING_X, 368);

      ctx.strokeText("STRONG GORILLA", VANISHING_X, 418);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("STRONG GORILLA", VANISHING_X, 418);

      // Brief visual cue hint
      ctx.font = "800 22px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#0f172a";
      ctx.fillText("DRAG OR USE ◀ ▶ — HIT RED GATES TO GET BUFF!", VANISHING_X, 492);

      // Pulsing TAP TO START button
      const pulse = 1.0 + 0.055 * Math.sin(this.clock * 5.2);
      const { x, y, w, h } = this.startBtn;
      const bx = x + w * 0.5;
      const by = y + h * 0.5;

      ctx.translate(bx, by);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;

      const btnGrad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
      btnGrad.addColorStop(0, "#4ade80");
      btnGrad.addColorStop(1, "#16a34a");
      ctx.fillStyle = btnGrad;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 46);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = "900 38px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#052e16";
      ctx.strokeText("TAP TO START", 0, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("TAP TO START", 0, 2);
      ctx.restore();
    }

    _drawResultOverlay(ctx, isWin) {
      const pop = Math.min(1, this.stateTime / 0.25);
      const scale = pop < 1 ? 0.6 + 0.45 * Math.sin(pop * Math.PI * 0.75) : 1.0;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Result Banner at y = 345
      ctx.save();
      ctx.translate(VANISHING_X, 378);
      ctx.scale(scale, scale);

      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 8;

      const grad = ctx.createLinearGradient(0, -56, 0, 56);
      if (isWin) {
        grad.addColorStop(0, "#4ade80");
        grad.addColorStop(1, "#15803d");
      } else {
        grad.addColorStop(0, "#f87171");
        grad.addColorStop(1, "#b91c1c");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-240, -58, 480, 116, 30);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = "900 62px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 9;
      ctx.strokeStyle = isWin ? "#052e16" : "#450a0a";
      const label = isWin ? "YOU WIN!" : "YOU LOSE!";
      ctx.strokeText(label, 0, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, 0, 2);
      ctx.restore();

      // Subtitle feedback
      ctx.font = "900 25px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#0f172a";
      const sub = isWin
        ? "STAGE 5 GIGACHAD LION CRUSHED THE GORILLA!"
        : `REACHED STAGE ${this.stage}/5 — NEED STAGE 5 TO WIN!`;
      ctx.strokeText(sub, VANISHING_X, 472);
      ctx.fillStyle = isWin ? "#fde047" : "#fecaca";
      ctx.fillText(sub, VANISHING_X, 472);

      // Instant PLAY AGAIN button (aligned cleanly at left/center-left when meme dog sits at bottom-right so neither overlaps!)
      const btnPulse = 1.0 + 0.04 * Math.sin(this.stateTime * 5.0);
      const bx = isWin ? VANISHING_X : 230;
      const by = this.restartBtn.y + this.restartBtn.h * 0.5;
      // Update clickable hit box dynamically to match visual position
      this.restartBtn.x = bx - this.restartBtn.w * 0.5;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(btnPulse, btnPulse);
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;

      const btnGrad = ctx.createLinearGradient(0, -43, 0, 43);
      btnGrad.addColorStop(0, "#facc15");
      btnGrad.addColorStop(1, "#eab308");
      ctx.fillStyle = btnGrad;
      ctx.beginPath();
      ctx.roundRect(-this.restartBtn.w * 0.5, -this.restartBtn.h * 0.5, this.restartBtn.w, this.restartBtn.h, 43);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = "900 34px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#422006";
      ctx.strokeText("PLAY AGAIN", 0, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("PLAY AGAIN", 0, 2);
      ctx.restore();

      ctx.restore();
    }
  }

  global.GAME_STATES = STATES;
  global.FatLionGame = FatLionGame;
})(window);
