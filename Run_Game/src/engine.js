(function (global) {
  "use strict";

  const LOGICAL_WIDTH = 1080;
  const LOGICAL_HEIGHT = 1920;
  const VANISHING_X = 540;
  const VANISHING_Y = 455;
  const PLAYER_Y = 1560;
  const ROAD_HALF_WIDTH_AT_PLAYER = 445; // 890px wide two-lane road

  const STATES = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    BOSS_FIGHT: "BOSS_FIGHT",
    RESULT_WIN: "RESULT_WIN",
    RESULT_LOSE: "RESULT_LOSE"
  };

  class ModularRunnerEngine {
    constructor(canvas, theme, assets, audio) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.theme = theme;
      this.assets = assets;
      this.audio = audio;
      this.vfx = new global.VFXEngine(LOGICAL_WIDTH, LOGICAL_HEIGHT, VANISHING_X, VANISHING_Y);

      this.state = STATES.TITLE;
      this.playCount = 0;
      this.rafId = null;
      this.lastTimestamp = 0;

      this.clock = 0;
      this.trackScroll = 0;

      // Button bounds in 1080x1920 coords
      this.muteBtn = { x: 984, y: 42, w: 68, h: 68 };
      this.startBtn = { x: 260, y: 1660, w: 560, h: 132 };
      this.restartBtn = { x: 270, y: 1685, w: 540, h: 128 };

      // Input state (supports both drag AND left/right tap + Arrow/A/D keys)
      this.pointerDown = false;
      this.activePointerId = null;
      this.pointerStartX = 0;
      this.lastPointerX = 0;
      this.pointerMoved = false;

      this._initRunState();
      this._bindInput();
    }

    _initRunState() {
      this.stage = this.theme.startStage; // Default 0
      this.positiveStreak = 0;
      this.runTime = 0;
      this.stateTime = 0;
      this.decisionsCompleted = 0;

      this.playerNormX = 0.0;
      this.targetNormX = 0.0;
      this.prevPlayerNormX = 0.0;
      this.playerVelX = 0;

      this.spritePopTimer = 0;
      this.spriteSquashTimer = 0;
      this.damageFlashTimer = 0;
      this.hazardInvulnTimer = 0;

      this.hudSlots = Array.from({ length: 5 }, () => ({
        icon: "icon_question",
        popTimer: 0
      }));

      this.timeline = global.buildLevel2Timeline(this.playCount);
      this.vfx.reset();
    }

    startLoop() {
      if (this.rafId !== null) return;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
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

    // ==================== INPUT HANDLING (SECTION 10) ====================
    _toLogicalPoint(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left) * (LOGICAL_WIDTH / Math.max(1, rect.width)),
        y: (clientY - rect.top) * (LOGICAL_HEIGHT / Math.max(1, rect.height))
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
          this.pointerDown = true;
          this.activePointerId = e.pointerId;
          this.pointerStartX = pt.x;
          this.lastPointerX = pt.x;
          this.pointerMoved = false;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (!this.pointerDown || e.pointerId !== this.activePointerId) return;
        if (this.state !== STATES.PLAYING) return;
        const pt = this._toLogicalPoint(e.clientX, e.clientY);
        const dx = pt.x - this.lastPointerX;
        this.lastPointerX = pt.x;
        if (Math.abs(pt.x - this.pointerStartX) > 14) {
          this.pointerMoved = true;
        }
        const normDelta = dx / (ROAD_HALF_WIDTH_AT_PLAYER * 0.90);
        this.targetNormX = Math.max(-0.68, Math.min(0.68, this.targetNormX + normDelta));
      });

      const endPointer = (e) => {
        if (e.pointerId !== this.activePointerId) return;
        // Optional left/right screen-side tap when user taps without dragging (Section 10)
        if (this.state === STATES.PLAYING && this.pointerDown && !this.pointerMoved) {
          const pt = this._toLogicalPoint(e.clientX, e.clientY);
          this.targetNormX = pt.x < VANISHING_X ? -0.52 : 0.52;
        }
        this.pointerDown = false;
        this.activePointerId = null;
      };
      this.canvas.addEventListener("pointerup", endPointer);
      this.canvas.addEventListener("pointercancel", endPointer);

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
            this.targetNormX = -0.52;
          } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
            this.targetNormX = 0.52;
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
      this.audio.startBgm("run");
    }

    restartGame() {
      this.playCount += 1;
      this.audio.stopBgm();
      this.audio.clearScheduled();
      this._initRunState();
      this.state = STATES.PLAYING;
      this.audio.playStartChime();
      this.audio.startBgm("run");
    }

    _enterBossFight() {
      this.state = STATES.BOSS_FIGHT;
      this.stateTime = 0;
      this.pointerDown = false;
      this.audio.setBgmMode("boss");
      this.audio.playBossFightSequence();
      this.vfx.initBossFight(VANISHING_X, 1340);
    }

    _enterResultScreen() {
      this.stateTime = 0;
      this.vfx.fightStars.length = 0;
      this.vfx.fightPuffs.length = 0;
      this.audio.stopBgm();
      this.audio.clearScheduled();

      if (this.stage >= this.theme.winStage) {
        this.state = STATES.RESULT_WIN;
        this.vfx.spawnWinConfetti(155);
        this.audio.playWin();
      } else {
        this.state = STATES.RESULT_LOSE;
        this.vfx.triggerShake(0.35, 18);
        this.audio.playLose();
      }
    }

    // ==================== PERSPECTIVE PROJECTION ====================
    projectZ(z) {
      const clampedZ = Math.max(0, Math.min(1.18, z));
      const perspective = Math.pow(clampedZ, 2.2);
      const y = VANISHING_Y + perspective * (PLAYER_Y - VANISHING_Y);
      const scale = 0.16 + 0.84 * perspective;
      const trackHalfW = ROAD_HALF_WIDTH_AT_PLAYER * scale;
      return { z: clampedZ, perspective, y, scale, trackHalfW };
    }

    // ==================== UPDATE ====================
    update(dt) {
      this.clock += dt;
      this.stateTime += dt;

      for (let i = 0; i < this.hudSlots.length; i++) {
        if (this.hudSlots[i].popTimer > 0) {
          this.hudSlots[i].popTimer = Math.max(0, this.hudSlots[i].popTimer - dt);
        }
      }
      if (this.spritePopTimer > 0) this.spritePopTimer = Math.max(0, this.spritePopTimer - dt);
      if (this.spriteSquashTimer > 0) this.spriteSquashTimer = Math.max(0, this.spriteSquashTimer - dt);
      if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      if (this.hazardInvulnTimer > 0) this.hazardInvulnTimer = Math.max(0, this.hazardInvulnTimer - dt);

      if (this.state === STATES.TITLE) {
        this.trackScroll = (this.trackScroll + dt * 0.65) % 1;
        this.vfx.update(dt);
        return;
      }

      if (this.state === STATES.PLAYING) {
        this.runTime += dt;
        const speedMult = this.runTime < 1.2 ? 0.8 + (this.runTime / 1.2) * 0.75 : 1.55;
        this.trackScroll = (this.trackScroll + dt * speedMult) % 1;
        this.vfx.update(dt);

        // Smooth delta-time horizontal lane interpolation (never instantaneous teleport)
        const lerpAlpha = 1 - Math.pow(1 - 0.18, dt * 60);
        this.prevPlayerNormX = this.playerNormX;
        this.playerNormX += (this.targetNormX - this.playerNormX) * lerpAlpha;
        this.playerNormX = Math.max(-0.68, Math.min(0.68, this.playerNormX));
        this.playerVelX = (this.playerNormX - this.prevPlayerNormX) / dt;

        this._updateObstaclesAndCollisions();

        if (this.runTime >= this.timeline.bossFightStart) {
          this._enterBossFight();
        }
        return;
      }

      if (this.state === STATES.BOSS_FIGHT) {
        this.runTime += dt;
        this.vfx.update(dt);

        const chargeDur = this.timeline.bossChargeDuration;
        const dustDur = this.timeline.dustCloudDuration;
        if (this.stateTime >= chargeDur) {
          this.vfx.triggerShake(0.08, 12);
        }
        if (this.stateTime >= chargeDur + dustDur) {
          this._enterResultScreen();
        }
        return;
      }

      if (this.state === STATES.RESULT_WIN || this.state === STATES.RESULT_LOSE) {
        this.vfx.update(dt);
      }
    }

    _updateObstaclesAndCollisions() {
      const items = this.timeline.items;
      const playerScreenX = VANISHING_X + this.playerNormX * ROAD_HALF_WIDTH_AT_PLAYER;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.triggered) continue;
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);

        if (item.type === "gate_pair") {
          // Section 5: Narrow single-lane hitbox ensures one selection per pair, never double collision
          if (z >= 0.92) {
            item.triggered = true;
            this.decisionsCompleted += 1;
            const chosenSide = this.playerNormX < 0 ? "left" : "right";
            const hitGood = chosenSide === item.goodSide;

            if (hitGood) {
              this.stage = Math.min(this.theme.maxStage, this.stage + 1);
              this.positiveStreak += 1;
              this.hudSlots[item.slotIndex] = { icon: "icon_good", popTimer: 0.34 };
              this.spritePopTimer = 0.18; // 1.0 -> 1.2 -> 1.0
              this.audio.playPositiveGate(this.positiveStreak - 1);
              this.vfx.spawnFloatingText(this.theme.goodFloatText, playerScreenX, PLAYER_Y - 380, "#4ade80", "#052e16");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 190, ["#22c55e", "#fde047", "#ffffff"], 22);
            } else {
              this.stage = Math.max(this.theme.minStage, this.stage - 1);
              this.positiveStreak = 0;
              this.hudSlots[item.slotIndex] = { icon: "icon_bad", popTimer: 0.34 };
              this.spriteSquashTimer = 0.24;
              this.audio.playNegativeGate();
              this.vfx.spawnFloatingText(this.theme.badFloatText, playerScreenX, PLAYER_Y - 380, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 190, ["#ef4444", "#f97316", "#facc15"], 18);
            }
          }
        } else if (item.type === "hazard") {
          if (z >= 0.92 && z <= 1.04 && this.hazardInvulnTimer <= 0) {
            const laneCenter = item.lane === "left" ? -0.52 : 0.52;
            // Forgiving 75% width hitbox
            if (Math.abs(this.playerNormX - laneCenter) <= 0.32) {
              item.triggered = true;
              this.stage = Math.max(this.theme.minStage, this.stage - 1);
              this.positiveStreak = 0;
              this.damageFlashTimer = 0.25;
              this.hazardInvulnTimer = 0.50;
              this.vfx.triggerShake(0.30, 18);
              this.audio.playHazardHit();
              this.vfx.spawnFloatingText(this.theme.hazardFloatText, playerScreenX, PLAYER_Y - 380, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, PLAYER_Y - 90, ["#ef4444", "#e2e8f0", "#f97316"], 20);
            }
          }
        }
      }
    }

    // ==================== RENDERING ====================
    render() {
      const ctx = this.ctx;
      ctx.save();

      const shake = this.vfx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Clean grey-beige background (Section 17 & Ref 1-6)
      this._drawBackground(ctx);

      // 2. Wide flat grey two-lane road + red-and-white striped borders (Section 4)
      this._drawRoad(ctx);

      // 3. Distant Boss at finish line + approaching gates & hazards (Section 3, 5, 12)
      if (this.state === STATES.TITLE) {
        this._drawDistantBoss(ctx);
        this._drawHero(ctx, VANISHING_X, PLAYER_Y, 1.0);
      } else if (this.state === STATES.PLAYING) {
        this._drawDistantBoss(ctx);
        this._drawWorldEntities(ctx);
        const px = VANISHING_X + this.playerNormX * ROAD_HALF_WIDTH_AT_PLAYER;
        this._drawHero(ctx, px, PLAYER_Y, 1.0);
      } else if (this.state === STATES.BOSS_FIGHT) {
        this._drawBossFight(ctx);
      } else if (this.state === STATES.RESULT_WIN) {
        this._drawWinStage(ctx);
      } else if (this.state === STATES.RESULT_LOSE) {
        this._drawLoseStage(ctx);
      }

      // 4. White anime-style speed lines around outer edges (Section 4)
      if (this.state === STATES.TITLE) {
        this.vfx.drawSpeedLines(ctx, 0.35);
      } else if (this.state === STATES.PLAYING || this.state === STATES.BOSS_FIGHT) {
        const ramp = this.state === STATES.PLAYING ? Math.min(1, 0.55 + this.runTime * 0.4) : 0.8;
        this.vfx.drawSpeedLines(ctx, ramp);
      }

      // 5. Particles & floating +1 / -1 indicators
      this.vfx.drawParticles(ctx);
      this.vfx.drawFloatingTexts(ctx);

      // 6. Confetti rain on Win
      if (this.state === STATES.RESULT_WIN) {
        this.vfx.drawConfetti(ctx);
      }

      // 7. Top HUD: 5 progress slots + pendulum-swinging Hero (left) & Boss (right) mascots (Section 7 & 8)
      this._drawTopHUD(ctx);

      // 8. Clean UI overlays (no social media UI!)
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
      const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
      grad.addColorStop(0, this.theme.bgTop);
      grad.addColorStop(1, this.theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(-30, -30, LOGICAL_WIDTH + 60, LOGICAL_HEIGHT + 60);
    }

    _drawRoad(ctx) {
      const topHalf = ROAD_HALF_WIDTH_AT_PLAYER * 0.16;
      const botPerspective = (LOGICAL_HEIGHT - VANISHING_Y) / (PLAYER_Y - VANISHING_Y);
      const botScale = 0.16 + 0.84 * botPerspective;
      const botHalf = ROAD_HALF_WIDTH_AT_PLAYER * botScale;

      const roadGrad = ctx.createLinearGradient(0, VANISHING_Y, 0, LOGICAL_HEIGHT);
      roadGrad.addColorStop(0, this.theme.roadTop);
      roadGrad.addColorStop(0.5, this.theme.roadMid);
      roadGrad.addColorStop(1, this.theme.roadBottom);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(VANISHING_X - topHalf, VANISHING_Y);
      ctx.lineTo(VANISHING_X + topHalf, VANISHING_Y);
      ctx.lineTo(VANISHING_X + botHalf, LOGICAL_HEIGHT);
      ctx.lineTo(VANISHING_X - botHalf, LOGICAL_HEIGHT);
      ctx.closePath();
      ctx.fillStyle = roadGrad;
      ctx.fill();

      ctx.clip();

      // Subtle alternating road surface bands for clear forward speed
      const bandCount = 10;
      for (let i = 0; i < bandCount; i++) {
        const z0 = (i + this.trackScroll) / bandCount;
        const z1 = (i + 0.5 + this.trackScroll) / bandCount;
        const p0 = Math.pow(z0, 2.2) * botPerspective;
        const p1 = Math.pow(z1, 2.2) * botPerspective;
        const y0 = VANISHING_Y + p0 * (PLAYER_Y - VANISHING_Y);
        const y1 = VANISHING_Y + p1 * (PLAYER_Y - VANISHING_Y);
        ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
        ctx.fillRect(0, y0, LOGICAL_WIDTH, Math.max(2, y1 - y0));
      }

      // Subtle dashed center divider separating Left & Right lanes
      const dashCount = 9;
      for (let i = 0; i < dashCount; i++) {
        const z0 = (i + this.trackScroll) / dashCount;
        const z1 = Math.min(1.18, z0 + 0.42 / dashCount);
        const p0 = Math.pow(z0, 2.2) * botPerspective;
        const p1 = Math.pow(z1, 2.2) * botPerspective;
        const y0 = VANISHING_Y + p0 * (PLAYER_Y - VANISHING_Y);
        const y1 = VANISHING_Y + p1 * (PLAYER_Y - VANISHING_Y);
        const w0 = 4 + 14 * p0;
        const w1 = 4 + 14 * p1;
        ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
        ctx.beginPath();
        ctx.moveTo(VANISHING_X - w0 * 0.5, y0);
        ctx.lineTo(VANISHING_X + w0 * 0.5, y0);
        ctx.lineTo(VANISHING_X + w1 * 0.5, y1);
        ctx.lineTo(VANISHING_X - w1 * 0.5, y1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Crisp finish-line band at horizon
      ctx.fillStyle = "rgba(255, 255, 255, 0.50)";
      ctx.fillRect(VANISHING_X - topHalf, VANISHING_Y - 4, topHalf * 2, 8);

      // Fixed red-and-white striped borders along both sides of the road (Section 4)
      const railSegs = 14;
      for (let i = 0; i < railSegs; i++) {
        const z0 = (i + this.trackScroll) / railSegs;
        const z1 = (i + 1 + this.trackScroll) / railSegs;
        const p0 = Math.pow(Math.min(1.2, z0), 2.2) * botPerspective;
        const p1 = Math.pow(Math.min(1.2, z1), 2.2) * botPerspective;
        const y0 = VANISHING_Y + p0 * (PLAYER_Y - VANISHING_Y);
        const y1 = VANISHING_Y + p1 * (PLAYER_Y - VANISHING_Y);
        const s0 = 0.16 + 0.84 * p0;
        const s1 = 0.16 + 0.84 * p1;
        const hw0 = ROAD_HALF_WIDTH_AT_PLAYER * s0;
        const hw1 = ROAD_HALF_WIDTH_AT_PLAYER * s1;
        const rw0 = 5 + 22 * s0;
        const rw1 = 5 + 22 * s1;

        ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#f8fafc";

        // Left border
        ctx.beginPath();
        ctx.moveTo(VANISHING_X - hw0 - rw0, y0);
        ctx.lineTo(VANISHING_X - hw0 + rw0 * 0.15, y0);
        ctx.lineTo(VANISHING_X - hw1 + rw1 * 0.15, y1);
        ctx.lineTo(VANISHING_X - hw1 - rw1, y1);
        ctx.closePath();
        ctx.fill();

        // Right border
        ctx.beginPath();
        ctx.moveTo(VANISHING_X + hw0 - rw0 * 0.15, y0);
        ctx.lineTo(VANISHING_X + hw0 + rw0, y0);
        ctx.lineTo(VANISHING_X + hw1 + rw1, y1);
        ctx.lineTo(VANISHING_X + hw1 - rw1 * 0.15, y1);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawDistantBoss(ctx) {
      const proj = this.projectZ(0.05);
      const aspect = this.assets.getAspect("boss", 0.76);
      const bh = 490 * proj.scale;
      const bw = bh * aspect;
      const bob = Math.sin(this.clock * 4) * 3;
      this._drawGroundShadow(ctx, VANISHING_X, proj.y + 4, bw * 0.36, 5, 0.3);
      this.assets.draw(ctx, "boss", VANISHING_X - bw * 0.5, proj.y - bh + bob, bw, bh);
    }

    _drawWorldEntities(ctx) {
      const drawList = [];
      const items = this.timeline.items;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);
        if (z < 0 || z > 1.12) continue;
        if (item.type === "gate_pair" && item.triggered && z > 1.02) continue;
        drawList.push({ kind: item.type, z, item });
      }
      drawList.sort((a, b) => a.z - b.z);

      for (let i = 0; i < drawList.length; i++) {
        const entry = drawList[i];
        const proj = this.projectZ(entry.z);

        if (entry.kind === "gate_pair") {
          const item = entry.item;
          const leftKey = item.goodSide === "left" ? "gate_good" : "gate_bad";
          const rightKey = item.goodSide === "right" ? "gate_good" : "gate_bad";

          // Section 5: Gate occupies ~72% of its lane width with clear center gap!
          const gw = proj.trackHalfW * 0.72;
          const aspect = this.assets.getAspect(leftKey, 0.83);
          const gh = gw / aspect;
          const leftX = VANISHING_X - proj.trackHalfW * 0.53;
          const rightX = VANISHING_X + proj.trackHalfW * 0.53;

          ctx.save();
          if (item.triggered) {
            ctx.globalAlpha = Math.max(0, 1 - (entry.z - 0.92) / 0.10);
          }
          this._drawGroundShadow(ctx, leftX, proj.y, gw * 0.44, 18 * proj.scale, 0.24);
          this._drawGroundShadow(ctx, rightX, proj.y, gw * 0.44, 18 * proj.scale, 0.24);
          this.assets.draw(ctx, leftKey, leftX - gw * 0.5, proj.y - gh, gw, gh);
          this.assets.draw(ctx, rightKey, rightX - gw * 0.5, proj.y - gh, gw, gh);
          ctx.restore();
        } else if (entry.kind === "hazard") {
          const item = entry.item;
          const laneNorm = item.lane === "left" ? -0.52 : 0.52;
          const sx = VANISHING_X + laneNorm * proj.trackHalfW;
          const sw = proj.trackHalfW * 0.78;
          const aspect = this.assets.getAspect("hazard", 2.28);
          const sh = sw / aspect;
          this._drawGroundShadow(ctx, sx, proj.y + 4 * proj.scale, sw * 0.46, 15 * proj.scale, 0.34);
          this.assets.draw(ctx, "hazard", sx - sw * 0.5, proj.y - sh * 0.88, sw, sh);
        }
      }
    }

    _drawGroundShadow(ctx, cx, y, rx, ry, alpha = 0.30) {
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, y, Math.max(6, rx), Math.max(3, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawHero(ctx, cx, bottomY, baseScale = 1.0, stageOverride = null) {
      const stage = stageOverride !== null ? stageOverride : this.stage;
      const key = this.theme.stageAssetKey(stage);
      const aspect = this.assets.getAspect(key, 0.62);
      const h = (this.theme.stageHeights[String(stage)] || 500) * baseScale;
      const w = h * aspect;

      // Section 6: Positive gate scale-pop animation 1.0 -> 1.2 -> 1.0
      let popScale = 1.0;
      if (this.spritePopTimer > 0) {
        const t = 1 - this.spritePopTimer / 0.18;
        popScale = 1.0 + 0.20 * Math.sin(t * Math.PI);
      }

      // Negative gate short squash animation
      let squashX = 1.0;
      let squashY = 1.0;
      if (this.spriteSquashTimer > 0) {
        const t = 1 - this.spriteSquashTimer / 0.24;
        const wob = Math.sin(t * Math.PI * 2) * (1 - t);
        squashX = 1.0 + 0.18 * wob;
        squashY = 1.0 - 0.14 * wob;
      }

      const slideNorm = Math.max(-1, Math.min(1, this.playerVelX / 3.5));
      const tilt = this.state === STATES.PLAYING ? slideNorm * 0.12 : 0;
      const runBob = this.state === STATES.PLAYING ? Math.abs(Math.sin(this.clock * 12)) * 16 : 0;
      const invulnAlpha = (this.hazardInvulnTimer > 0 && Math.floor(this.hazardInvulnTimer * 24) % 2 === 0) ? 0.62 : 1.0;

      this._drawGroundShadow(ctx, cx, bottomY + 8, w * 0.36, 24 * baseScale, 0.32);

      ctx.save();
      ctx.globalAlpha = invulnAlpha;
      ctx.translate(cx, bottomY - runBob);
      ctx.rotate(tilt);
      ctx.scale(popScale * squashX, popScale * squashY);
      this.assets.draw(ctx, key, -w * 0.5, -h, w, h);

      // Red damage flash on hazard collision (Section 9)
      if (this.damageFlashTimer > 0) {
        const flashAlpha = (this.damageFlashTimer / 0.25) * 0.56;
        ctx.fillStyle = `rgba(239, 68, 68, ${flashAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, -h * 0.5, w * 0.42, h * 0.46, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawBossFight(ctx) {
      const chargeDur = this.timeline.bossChargeDuration;
      if (this.stateTime < chargeDur) {
        // Boss charges from finish line toward Hero at center road
        const p = this.stateTime / chargeDur;
        const lionStartX = VANISHING_X + this.playerNormX * ROAD_HALF_WIDTH_AT_PLAYER;
        const lionX = lionStartX + (VANISHING_X - lionStartX) * p;

        const gProj = this.projectZ(0.05 + 0.90 * p);
        const gh = 540 * gProj.scale;
        const gw = gh * this.assets.getAspect("boss", 0.76);
        this.assets.draw(ctx, "boss", VANISHING_X - gw * 0.5, gProj.y - gh, gw, gh);
        this._drawHero(ctx, lionX, PLAYER_Y, 1.0);
      } else {
        // STRICT RULE (Section 13 & 24.16-17):
        // Both Hero AND Boss are 100% invisible! Large cartoon grey dust cloud covers everything!
        const cloudT = this.stateTime - chargeDur;
        const pulse = 1.0 + 0.12 * Math.sin(cloudT * 18);
        const wobble = Math.sin(cloudT * 22) * 0.11;
        const jx = Math.sin(cloudT * 41) * 18;
        const jy = Math.cos(cloudT * 36) * 14;

        const aspect = this.assets.getAspect("dust_cloud", 1.15);
        const ch = 660 * pulse;
        const cw = ch * aspect;

        this._drawGroundShadow(ctx, VANISHING_X, 1550, 290, 38, 0.34);
        this.vfx.drawFightExtras(ctx, cloudT);

        ctx.save();
        ctx.translate(VANISHING_X + jx, 1320 + jy);
        ctx.rotate(wobble);
        this.assets.draw(ctx, "dust_cloud", -cw * 0.5, -ch * 0.5, cw, ch);
        ctx.restore();
      }
    }

    _drawWinStage(ctx) {
      // Defeated Boss small & knocked sideways cleanly above/behind Hero in background road
      const bossAspect = this.assets.getAspect("boss", 0.76);
      const bh = 195;
      const bw = bh * bossAspect;
      ctx.save();
      ctx.translate(VANISHING_X + 165, 890);
      ctx.rotate(Math.PI * 0.48);
      ctx.globalAlpha = 0.92;
      this.assets.draw(ctx, "boss", -bw * 0.5, -bh * 0.5, bw, bh);
      ctx.restore();

      // Golden celebration glow behind Stage +3 Hero
      const pulse = 1 + 0.08 * Math.sin(this.stateTime * 6);
      ctx.save();
      const grad = ctx.createRadialGradient(VANISHING_X, 1300, 30, VANISHING_X, 1300, 420 * pulse);
      grad.addColorStop(0, "rgba(250, 204, 21, 0.72)");
      grad.addColorStop(0.55, "rgba(34, 197, 94, 0.25)");
      grad.addColorStop(1, "rgba(34, 197, 94, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(VANISHING_X, 1300, 420 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const bounce = Math.abs(Math.sin(this.stateTime * 4.8)) * 28;
      this._drawHero(ctx, VANISHING_X, PLAYER_Y + 35 - bounce, 1.15, this.theme.winStage);
    }

    _drawLoseStage(ctx) {
      // Section 15 & Ref 6: Defeated Hero visible smaller in upper area, enlarged victorious Boss in foreground!
      const heroKey = this.theme.stageAssetKey(this.stage);
      const heroAspect = this.assets.getAspect(heroKey, 0.62);
      const hh = 260;
      const hw = hh * heroAspect;
      this._drawGroundShadow(ctx, 290, 1020, hw * 0.38, 14, 0.25);
      this.assets.draw(ctx, heroKey, 290 - hw * 0.5, 1020 - hh, hw, hh);

      // Enlarged victorious Boss in foreground center
      const bossAspect = this.assets.getAspect("boss", 0.76);
      const bh = 640;
      const bw = bh * bossAspect;
      const flex = 1.0 + 0.03 * Math.sin(this.stateTime * 5.5);
      this._drawGroundShadow(ctx, VANISHING_X, PLAYER_Y + 45, bw * 0.42, 30, 0.36);

      ctx.save();
      ctx.translate(VANISHING_X, PLAYER_Y + 45);
      ctx.scale(flex, 2.0 - flex);
      this.assets.draw(ctx, "boss", -bw * 0.5, -bh, bw, bh);
      ctx.restore();

      // Section 15 & Ref 6: Giant blue X with thick black outline!
      const pop = Math.min(1, this.stateTime / 0.28);
      const xScale = 0.55 + 0.45 * Math.sin(pop * Math.PI * 0.5) + 0.05 * Math.sin(this.stateTime * 6);
      const xSize = 310 * xScale;
      this.assets.draw(ctx, "lose_x", VANISHING_X - xSize * 0.5, 845 - xSize * 0.5, xSize, xSize);
    }

    // ==================== TOP HUD (SECTION 7, 8 & 19.B) ====================
    _drawTopHUD(ctx) {
      // 1. Five progress slots at top-center
      const slotSize = 110;
      const gap = 24;
      const totalW = slotSize * 5 + gap * 4;
      const startX = (LOGICAL_WIDTH - totalW) * 0.5;
      const slotY = 44;

      for (let i = 0; i < 5; i++) {
        const slot = this.hudSlots[i];
        const sx = startX + i * (slotSize + gap);
        let pop = 1.0;
        if (slot.popTimer > 0) {
          const p = 1 - slot.popTimer / 0.34;
          pop = p < 0.45 ? 0.55 + (p / 0.45) * 0.75 : 1.30 - ((p - 0.45) / 0.55) * 0.30;
        }
        ctx.save();
        ctx.translate(sx + slotSize * 0.5, slotY + slotSize * 0.5);
        ctx.scale(pop, pop);
        const aspect = this.assets.getAspect(slot.icon, 1.0);
        let dw = slotSize;
        let dh = slotSize;
        if (aspect > 1) dh = slotSize / aspect;
        else dw = slotSize * aspect;
        this.assets.draw(ctx, slot.icon, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }

      // 2. Section 8 & 19.B: Hero Mascot TOP-LEFT, Boss Mascot TOP-RIGHT, fixed pivot, pendulum swing -45° .. +45°!
      const maxAngle = Math.PI / 4; // 45 degrees

      // Hero Mascot (Top-Left, fixed center (152, 290))
      const heroAngle = Math.sin(this.clock * 2.8) * maxAngle;
      const heroH = 190;
      const heroW = heroH * this.assets.getAspect("hero_mascot", 0.62);
      ctx.save();
      ctx.translate(152, 290);
      ctx.rotate(heroAngle);
      this.assets.draw(ctx, "hero_mascot", -heroW * 0.5, -heroH * 0.5, heroW, heroH);
      ctx.restore();

      // Boss Mascot (Top-Right, fixed center (928, 290), slightly different swing timing)
      const bossAngle = Math.sin(this.clock * 3.15 + 1.15) * maxAngle;
      const bossH = 190;
      const bossW = bossH * this.assets.getAspect("boss_mascot", 0.76);
      ctx.save();
      ctx.translate(928, 290);
      ctx.rotate(bossAngle);
      this.assets.draw(ctx, "boss_mascot", -bossW * 0.5, -bossH * 0.5, bossW, bossH);
      ctx.restore();

      // 3. Mute/Unmute icon button top-right corner
      this._drawMuteButton(ctx);
    }

    _drawMuteButton(ctx) {
      const { x, y, w, h } = this.muteBtn;
      const muted = this.audio.isMuted();
      ctx.save();
      ctx.fillStyle = muted ? "rgba(239, 68, 68, 0.90)" : "rgba(24, 24, 30, 0.68)";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 16);
      ctx.fill();
      ctx.stroke();

      const cx = x + w * 0.42;
      const cy = y + h * 0.5;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 8);
      ctx.lineTo(cx - 4, cy - 8);
      ctx.lineTo(cx + 8, cy - 17);
      ctx.lineTo(cx + 8, cy + 17);
      ctx.lineTo(cx - 4, cy + 8);
      ctx.lineTo(cx - 12, cy + 8);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      if (!muted) {
        ctx.beginPath();
        ctx.arc(cx + 9, cy, 10, -0.7, 0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 10, cy, 18, -0.7, 0.7);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx + 12, cy - 10);
        ctx.lineTo(cx + 26, cy + 10);
        ctx.moveTo(cx + 26, cy - 10);
        ctx.lineTo(cx + 12, cy + 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ==================== OVERLAYS (CLEAN GAME UI ONLY) ====================
    _drawTitleOverlay(ctx) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Clean Level 2 badge
      ctx.fillStyle = "rgba(24, 24, 30, 0.82)";
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(120, 520, 840, 210, 38);
      ctx.fill();
      ctx.stroke();

      ctx.font = "900 34px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#4ade80";
      ctx.fillText(this.theme.levelLabel, VANISHING_X, 562);

      ctx.font = "900 62px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 9;
      ctx.strokeStyle = "#111115";
      ctx.strokeText(`${this.theme.titleTop} ${this.theme.titleBottom}`, VANISHING_X, 632);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${this.theme.titleTop} ${this.theme.titleBottom}`, VANISHING_X, 632);

      ctx.font = "800 24px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(this.theme.controlsHint, VANISHING_X, 692);

      // Pulsing TAP TO START CTA
      const pulse = 1.0 + 0.05 * Math.sin(this.clock * 5.2);
      const { x, y, w, h } = this.startBtn;
      ctx.translate(x + w * 0.5, y + h * 0.5);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;

      const grad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
      grad.addColorStop(0, "#4ade80");
      grad.addColorStop(1, "#16a34a");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 66);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = "900 54px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 9;
      ctx.strokeStyle = "#052e16";
      ctx.strokeText("TAP TO START", 0, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("TAP TO START", 0, 3);
      ctx.restore();
    }

    _drawResultOverlay(ctx, isWin) {
      const pop = Math.min(1, this.stateTime / 0.25);
      const scale = pop < 1 ? 0.65 + 0.42 * Math.sin(pop * Math.PI * 0.75) : 1.0;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Clean bold YOU WIN! / YOU LOSE! text (Section 14, 15, 17 & Ref 6)
      ctx.save();
      ctx.translate(VANISHING_X, 555);
      ctx.scale(scale, scale);

      ctx.font = "900 124px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineJoin = "round";
      ctx.lineWidth = 18;
      ctx.strokeStyle = "#111115";
      const headline = isWin ? this.theme.winHeadline : this.theme.loseHeadline;
      ctx.strokeText(headline, 0, 0);
      ctx.fillStyle = isWin ? "#22c55e" : "#ef4444";
      ctx.fillText(headline, 0, 0);
      ctx.restore();

      // Readable stage summary line
      const stageStr = this.stage > 0 ? `+${this.stage}` : `${this.stage}`;
      const sub = isWin
        ? this.theme.winSubtext
        : `${this.theme.loseSubtextPrefix} ${stageStr} — NEED +${this.theme.winStage} TO WIN!`;
      ctx.font = "900 32px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#111115";
      ctx.strokeText(sub, VANISHING_X, 648);
      ctx.fillStyle = isWin ? "#fde047" : "#fecaca";
      ctx.fillText(sub, VANISHING_X, 648);

      // PLAY AGAIN button
      const pulse = 1.0 + 0.04 * Math.sin(this.stateTime * 5);
      const { x, y, w, h } = this.restartBtn;
      ctx.save();
      ctx.translate(x + w * 0.5, y + h * 0.5);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 9;

      const btnGrad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
      btnGrad.addColorStop(0, "#facc15");
      btnGrad.addColorStop(1, "#eab308");
      ctx.fillStyle = btnGrad;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 64);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.lineWidth = 6;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      ctx.font = "900 48px 'Trebuchet MS', 'Segoe UI', sans-serif";
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#422006";
      ctx.strokeText("PLAY AGAIN", 0, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("PLAY AGAIN", 0, 3);
      ctx.restore();

      ctx.restore();
    }
  }

  global.RUNNER_STATES = STATES;
  global.ModularRunnerEngine = ModularRunnerEngine;
})(window);
