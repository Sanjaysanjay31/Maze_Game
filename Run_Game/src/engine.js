(function (global) {
  "use strict";

  const STATES = {
    TITLE: "TITLE",
    PLAYING: "PLAYING",
    SUBSCRIBE_PAUSE: "SUBSCRIBE_PAUSE",
    BOSS_FIGHT: "BOSS_FIGHT",
    RESULT_WIN: "RESULT_WIN",
    RESULT_LOSE: "RESULT_LOSE"
  };

  function buildLayoutConfig(ratio) {
    if (ratio === "16:9") {
      return {
        ratio: "16:9",
        w: 1920,
        h: 1080,
        vx: 960,
        vy: 382,
        playerY: 995,
        roadHalfW: 790,
        roadMinScale: 0.27,
        roadCurvePow: 1.60,
        slotSize: 124,
        slotGap: 20,
        slotY: 28,
        hudHeroX: 225,
        hudBossX: 1695,
        hudMascotY: 252,
        hudMascotH: 275,
        stickerX: 380,
        stickerY: 392,
        stickerW: 700,
        stickerH: 463,
        heroScale: 0.60,
        distantBossH: 275,
        bossFightY: 805,
        dustBaseH: 420,
        dustGroundY: 970,
        dustGroundRx: 230,
        resultY: 390,
        winResultY: 422,
        resultFontPx: 96,
        winBossX: 1020,
        winBossY: 335,
        winBossH: 175,
        winRobloxX: 455,
        winRobloxY: 850,
        winRobloxH: 430,
        winGtaX: 1450,
        winGtaY: 755,
        winGtaH: 355,
        stage2CapyX: 430,
        stage2CapyY: 645,
        stage2CapyH: 265,
        winHeroY: 1045,
        winHeroScale: 0.70,
        winAuraY: 855,
        winAuraR: 285,
        loseHeroX: 660,
        loseHeroY: 690,
        loseHeroH: 185,
        loseBossY: 1005,
        loseBossH: 420,
        loseXY: 570,
        loseXSize: 215,
        floatOffset: 245,
        burstOffset: 120
      };
    }

    return {
      ratio: "9:16",
      w: 1080,
      h: 1920,
      vx: 540,
      vy: 505,
      playerY: 1585,
      roadHalfW: 540,
      roadMinScale: 0.37,
      roadCurvePow: 1.58,
      slotSize: 174,
      slotGap: 18,
      slotY: 46,
      hudHeroX: 150,
      hudBossX: 930,
      hudMascotY: 404,
      hudMascotH: 305,
      stickerX: 460,
      stickerY: 508,
      stickerW: 860,
      stickerH: 569,
      heroScale: 1.02,
      distantBossH: 465,
      bossFightY: 1360,
      dustBaseH: 680,
      dustGroundY: 1575,
      dustGroundRx: 310,
      resultY: 648,
      winResultY: 610,
      resultFontPx: 124,
      winBossX: 615,
      winBossY: 482,
      winBossH: 240,
      winRobloxX: 235,
      winRobloxY: 1235,
      winRobloxH: 535,
      winGtaX: 815,
      winGtaY: 1105,
      winGtaH: 415,
      stage2CapyX: 205,
      stage2CapyY: 965,
      stage2CapyH: 345,
      winHeroY: 1765,
      winHeroScale: 1.16,
      winAuraY: 1465,
      winAuraR: 430,
      loseHeroX: 280,
      loseHeroY: 1055,
      loseHeroH: 265,
      loseBossY: 1625,
      loseBossH: 650,
      loseXY: 895,
      loseXSize: 315,
      floatOffset: 385,
      burstOffset: 195
    };
  }

  class ModularRunnerEngine {
    constructor(canvas, theme, assets, audio, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.theme = theme;
      this.assets = assets;
      this.audio = audio;
      this.onGameEnd = typeof callbacks.onGameEnd === "function" ? callbacks.onGameEnd : null;
      this.onAfterRender = typeof callbacks.onAfterRender === "function" ? callbacks.onAfterRender : null;

      this.layout = buildLayoutConfig("9:16");
      this.vfx = new global.VFXEngine(this.layout.w, this.layout.h, this.layout.vx, this.layout.vy);

      this.state = STATES.TITLE;
      this.playCount = 0;
      this.rafId = null;
      this.lastTimestamp = 0;

      this.clock = 0;
      this.trackScroll = 0;

      // Input state (supports both drag AND left/right tap + Arrow/A/D keys)
      this.pointerDown = false;
      this.activePointerId = null;
      this.pointerStartX = 0;
      this.lastPointerX = 0;
      this.pointerMoved = false;

      this._initRunState();
      this._bindInput();
    }

    setAspectRatio(ratio) {
      const next = buildLayoutConfig(ratio);
      if (next.ratio !== this.layout.ratio) {
        this.layout = next;
        this.vfx.resize(next.w, next.h, next.vx, next.vy);
        if (this.state === STATES.BOSS_FIGHT) {
          this.vfx.initBossFight(next.vx, next.bossFightY);
        } else if (this.state === STATES.RESULT_WIN) {
          this.vfx.spawnWinConfetti(155);
        }
      }
    }

    setLevel(theme, resetPlayCount = true) {
      this.theme = theme;
      if (resetPlayCount) this.playCount = 0;
      this.audio.stopAll();
      if (this.assets.resetStickerVideo) this.assets.resetStickerVideo();
      this._initRunState();
    }

    returnToMenu() {
      this.audio.stopAll();
      if (this.assets.resetStickerVideo) this.assets.resetStickerVideo();
      this.state = STATES.TITLE;
      this.pointerDown = false;
      this.activePointerId = null;
      this._initRunState();
    }

    _initRunState() {
      this.stage = this.theme.startStage;
      this.positiveStreak = 0;
      this.runTime = 0;
      this.stateTime = 0;
      this.decisionsCompleted = 0;
      this.bossCloudStarted = false;
      this.bossShakeStep = -1;
      this.subscribeShown = false;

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

      this.timeline = global.buildLevelTimeline
        ? global.buildLevelTimeline(this.theme, this.playCount)
        : global.buildLevel2Timeline(this.playCount);
      this.vfx.reset();
    }

    startLoop() {
      if (this.rafId !== null) return;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        if (this.rafId === null) return;
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const dt = Math.min(0.05, Math.max(0.0001, rawDt));
        try {
          this.update(dt);
          this.render();
          if (this.onAfterRender) this.onAfterRender();
        } catch (err) {
          console.warn("Engine tick error:", err);
        } finally {
          if (this.rafId !== null) {
            this.rafId = requestAnimationFrame(tick);
          }
        }
      };
      this.rafId = requestAnimationFrame(tick);
    }

    destroy() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.audio.stopAll();
      if (this.assets.resetStickerVideo) this.assets.resetStickerVideo();
    }

    // ==================== INPUT HANDLING ====================
    _toLogicalPoint(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left) * (this.layout.w / Math.max(1, rect.width)),
        y: (clientY - rect.top) * (this.layout.h / Math.max(1, rect.height))
      };
    }

    _bindInput() {
      this.canvas.addEventListener("pointerdown", (e) => {
        if (this.state !== STATES.PLAYING) return;
        e.preventDefault();
        this.audio.unlock();
        const pt = this._toLogicalPoint(e.clientX, e.clientY);

        this.pointerDown = true;
        this.activePointerId = e.pointerId;
        this.pointerStartX = pt.x;
        this.lastPointerX = pt.x;
        this.pointerMoved = false;
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) { }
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
        const normDelta = dx / (this.layout.roadHalfW * 0.90);
        this.targetNormX = Math.max(-0.68, Math.min(0.68, this.targetNormX + normDelta));
      });

      const endPointer = (e) => {
        if (e.pointerId !== this.activePointerId) return;
        if (this.state === STATES.PLAYING && this.pointerDown && !this.pointerMoved) {
          const pt = this._toLogicalPoint(e.clientX, e.clientY);
          this.targetNormX = pt.x < this.layout.vx ? -0.52 : 0.52;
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
          if (typeof global.syncDockMuteUI === "function") global.syncDockMuteUI();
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
    startGame(themeOverride = null) {
      if (themeOverride) {
        this.theme = themeOverride;
      }
      this.audio.unlock();
      this.audio.stopAll();
      this._initRunState();
      this.state = STATES.PLAYING;
      this.audio.playStart();
    }

    restartGame() {
      this.playCount += 1;
      this.startGame();
    }

    _enterSubscribePause() {
      this.state = STATES.SUBSCRIBE_PAUSE;
      this.stateTime = 0;
      this.subscribeWallStart = performance.now();
      this.subscribeShown = true;
      this.pointerDown = false;
      const vid = this.assets.getStickerVideo ? this.assets.getStickerVideo() : null;
      if (vid) {
        try { vid.currentTime = 0; } catch (_) { }
        vid.play().catch(() => { });
      }
      if (this.audio.playSubscribeMeme) {
        this.audio.playSubscribeMeme();
      }
    }

    _enterBossFight() {
      this.state = STATES.BOSS_FIGHT;
      this.stateTime = 0;
      this.bossCloudStarted = false;
      this.pointerDown = false;
      // Stop Phonk BGM immediately when boss encounter starts; collision + fight audio fires when cloud erupts
      this.audio.playBossChargeCue();
      this.vfx.initBossFight(this.layout.vx, this.layout.bossFightY);
    }

    _enterResultScreen() {
      this.stateTime = 0;
      this.vfx.floatingTexts.length = 0;
      this.vfx.fightStars.length = 0;
      this.vfx.fightPuffs.length = 0;
      this.audio.stopBgm();
      this.audio.clearScheduled();

      const isWin = this.stage >= this.theme.winStage;
      if (isWin) {
        this.state = STATES.RESULT_WIN;
        this.vfx.spawnWinConfetti(96);
        this.audio.playVictorySequence();
      } else {
        this.state = STATES.RESULT_LOSE;
        this.vfx.triggerShake(0.35, 18);
        this.audio.playDefeatSequence();
      }

      if (this.onGameEnd) {
        this.onGameEnd(isWin);
      }
    }

    // ==================== PERSPECTIVE PROJECTION ====================
    projectZ(z) {
      const L = this.layout;
      const clampedZ = Math.max(0, Math.min(1.18, z));
      const perspective = Math.pow(clampedZ, L.roadCurvePow);
      const y = L.vy + perspective * (L.playerY - L.vy);
      const scale = L.roadMinScale + (1 - L.roadMinScale) * perspective;
      const trackHalfW = L.roadHalfW * scale;
      return { z: clampedZ, perspective, y, scale, trackHalfW };
    }

    // ==================== UPDATE ====================
    update(dt) {
      if (this.state === STATES.SUBSCRIBE_PAUSE) {
        this.stateTime += dt;
        const wallElapsedSec = this.subscribeWallStart ? (performance.now() - this.subscribeWallStart) / 1000 : this.stateTime;
        const vid = this.assets.getStickerVideo ? this.assets.getStickerVideo() : null;
        if (vid && vid.paused && !vid.ended && wallElapsedSec < 5.90) {
          vid.play().catch(() => { });
        }
        const dur = this.timeline.subscribeStickerDuration || 6.2;
        if (wallElapsedSec >= dur || (vid && vid.ended && wallElapsedSec >= 1.5)) {
          if (this.assets.resetStickerVideo) this.assets.resetStickerVideo();
          this.state = STATES.PLAYING;
          this.stateTime = 0;
        }
        return;
      }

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
        const baseSpeed = this.theme.speedMult || 1.95;
        let stageSpeedFactor = 1.05;
        if (this.decisionsCompleted === 0 || this.decisionsCompleted >= 4) {
          stageSpeedFactor = 1.30;
        } else if (this.decisionsCompleted === 1 || this.decisionsCompleted === 2) {
          stageSpeedFactor = 1.05;
        } else if (this.decisionsCompleted === 3 && !this.subscribeShown) {
          stageSpeedFactor = 1.10;
        }
        const targetSpeed = baseSpeed * stageSpeedFactor;
        const speedMult = this.runTime < 0.45 ? 1.15 + (this.runTime / 0.45) * (targetSpeed - 1.15) : targetSpeed;
        this.trackScroll = (this.trackScroll + dt * speedMult) % 1;
        this.vfx.update(dt);

        const lerpAlpha = 1 - Math.pow(1 - 0.28, dt * 60);
        this.prevPlayerNormX = this.playerNormX;
        this.playerNormX += (this.targetNormX - this.playerNormX) * lerpAlpha;
        this.playerNormX = Math.max(-0.68, Math.min(0.68, this.playerNormX));
        this.playerVelX = (this.playerNormX - this.prevPlayerNormX) / dt;

        this._updateObstaclesAndCollisions();

        if (this.state === STATES.SUBSCRIBE_PAUSE) {
          return;
        }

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
          if (!this.bossCloudStarted) {
            this.bossCloudStarted = true;
            this.bossShakeStep = 0;
            this.vfx.triggerShake(0.14, 10);
            this.audio.playBossFightSequence(dustDur);
          } else {
            const step = Math.floor((this.stateTime - chargeDur) / 0.26);
            if (step > this.bossShakeStep) {
              this.bossShakeStep = step;
              this.vfx.triggerShake(0.11, 8);
            }
          }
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
      const L = this.layout;
      const items = this.timeline.items;
      const playerScreenX = L.vx + this.playerNormX * L.roadHalfW;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.triggered) continue;
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);

        if (item.type === "gate_pair") {
          // Trigger mid-game Subscribe pause cleanly right BEFORE Stage/Gate 4 merges with the Hero,
          // so no +1/-1 floating text or WOW/Shit audio plays right before/during the sticker.
          if (!this.subscribeShown && item.slotIndex === 3 && z >= 0.80) {
            this._enterSubscribePause();
            return;
          }
          if (z >= 0.97) {
            item.triggered = true;
            this.decisionsCompleted += 1;
            const chosenSide = this.playerNormX < 0 ? "left" : "right";
            const hitGood = chosenSide === item.goodSide;

            if (hitGood) {
              this.stage = Math.min(this.theme.maxStage, this.stage + 1);
              this.positiveStreak += 1;
              this.hudSlots[item.slotIndex] = { icon: "icon_good", popTimer: 0.34 };
              this.spritePopTimer = 0.18;
              this.audio.playPositiveGate(this.positiveStreak - 1);
              this.vfx.spawnFloatingText(this.theme.goodFloatText, playerScreenX, L.playerY - L.floatOffset, "#4ade80", "#052e16");
              this.vfx.spawnBurst(playerScreenX, L.playerY - L.burstOffset, ["#22c55e", "#fde047", "#ffffff"], 22);
            } else {
              this.stage = Math.max(this.theme.minStage, this.stage - 1);
              this.positiveStreak = 0;
              this.hudSlots[item.slotIndex] = { icon: "icon_bad", popTimer: 0.34 };
              this.spriteSquashTimer = 0.24;
              this.audio.playNegativeGate();
              this.vfx.spawnFloatingText(this.theme.badFloatText, playerScreenX, L.playerY - L.floatOffset, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, L.playerY - L.burstOffset, ["#ef4444", "#f97316", "#facc15"], 18);
            }
          }
        } else if (item.type === "hazard") {
          if (z >= 0.96 && z <= 1.03 && this.hazardInvulnTimer <= 0) {
            const laneCenter = item.lane === "left" ? -0.52 : 0.52;
            if (Math.abs(this.playerNormX - laneCenter) <= 0.32) {
              item.triggered = true;
              this.stage = Math.max(this.theme.minStage, this.stage - 1);
              this.positiveStreak = 0;
              this.damageFlashTimer = 0.25;
              this.hazardInvulnTimer = 0.50;
              this.vfx.triggerShake(0.30, 18);
              this.audio.playHazardHit();
              this.vfx.spawnFloatingText(this.theme.hazardFloatText, playerScreenX, L.playerY - L.floatOffset, "#ef4444", "#450a0a");
              this.vfx.spawnBurst(playerScreenX, L.playerY - L.burstOffset * 0.5, ["#ef4444", "#e2e8f0", "#f97316"], 20);
            }
          }
        }
      }
    }

    // ==================== RENDERING ====================
    render() {
      const ctx = this.ctx;
      const L = this.layout;
      const sx = this.canvas.width / L.w;
      const sy = this.canvas.height / L.h;

      ctx.save();
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const shake = this.vfx.getShakeOffset();
      ctx.translate(shake.x, shake.y);

      // 1. Clean grey-beige background
      this._drawBackground(ctx);

      // 2. Wide flat grey two-lane road + red-and-white striped borders
      this._drawRoad(ctx);

      // 3. Distant Boss at finish line + approaching gates & hazards
      if (this.state === STATES.TITLE) {
        this._drawDistantBoss(ctx);
        this._drawHero(ctx, L.vx, L.playerY, L.heroScale);
      } else if (this.state === STATES.PLAYING || this.state === STATES.SUBSCRIBE_PAUSE) {
        // Hide distant finish-line boss during Sonic YouTube promotion pause
        if (this.state !== STATES.SUBSCRIBE_PAUSE) {
          this._drawDistantBoss(ctx);
        }
        // Stage 2 (after Gate 1): Capybara dances live slightly higher & smaller on the left
        if (this.state === STATES.PLAYING && this.decisionsCompleted === 1) {
          this._drawSpriteSheetFrame(
            ctx,
            "stage2_capybara_sheet",
            5, 427, 420, 20, 2.00,
            L.stage2CapyX, L.stage2CapyY, L.stage2CapyH,
            this.runTime,
            true
          );
        }
        this._drawWorldEntities(ctx);
        const px = L.vx + this.playerNormX * L.roadHalfW;
        this._drawHero(ctx, px, L.playerY, L.heroScale);
      } else if (this.state === STATES.BOSS_FIGHT) {
        this._drawBossFight(ctx);
      } else if (this.state === STATES.RESULT_WIN) {
        this._drawWinStage(ctx);
      } else if (this.state === STATES.RESULT_LOSE) {
        this._drawLoseStage(ctx);
      }

      // 4. White anime-style speed lines around outer edges
      if (this.state === STATES.TITLE) {
        this.vfx.drawSpeedLines(ctx, 0.35);
      } else if (this.state === STATES.PLAYING || this.state === STATES.SUBSCRIBE_PAUSE || this.state === STATES.BOSS_FIGHT) {
        let ramp = 0.85;
        if (this.state === STATES.PLAYING || this.state === STATES.SUBSCRIBE_PAUSE) {
          ramp = (this.decisionsCompleted === 0 || this.decisionsCompleted >= 4) ? 0.95 : 0.72;
        }
        this.vfx.drawSpeedLines(ctx, ramp);
      }

      // 5. Particles & floating +1 / -1 indicators
      this.vfx.drawParticles(ctx);
      this.vfx.drawFloatingTexts(ctx);

      // 6. Confetti rain on Win
      if (this.state === STATES.RESULT_WIN) {
        this.vfx.drawConfetti(ctx);
      }

      // 7. Top HUD: 5 enlarged gate record slots + enlarged Hero (left) & Boss (right) mascots (NO sound icon!)
      this._drawTopHUD(ctx);

      // 7b. Mid-game 6-second transparent Subscribe sticker (Hero & Boss HUD mascots hidden during pause)
      if (this.state === STATES.SUBSCRIBE_PAUSE) {
        this._drawSubscribeSticker(ctx);
      }

      // 8. Clean Win / Lose Headline Only (no subtext, no PLAY AGAIN button on canvas)
      if (this.state === STATES.RESULT_WIN) {
        this._drawResultOverlay(ctx, true);
      } else if (this.state === STATES.RESULT_LOSE) {
        this._drawResultOverlay(ctx, false);
      }

      ctx.restore();
    }

    _drawBackground(ctx) {
      const L = this.layout;
      const grad = ctx.createLinearGradient(0, 0, 0, L.h);
      grad.addColorStop(0, this.theme.bgTop);
      grad.addColorStop(1, this.theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(-30, -30, L.w + 60, L.h + 60);
    }

    _drawRoad(ctx) {
      const L = this.layout;
      const minS = L.roadMinScale;
      const spanS = 1 - minS;
      const topHalf = L.roadHalfW * minS;
      const botPerspective = (L.h - L.vy) / (L.playerY - L.vy);
      const botScale = minS + spanS * botPerspective;
      const botHalf = L.roadHalfW * botScale;

      const roadGrad = ctx.createLinearGradient(0, L.vy, 0, L.h);
      roadGrad.addColorStop(0, this.theme.roadTop);
      roadGrad.addColorStop(0.5, this.theme.roadMid);
      roadGrad.addColorStop(1, this.theme.roadBottom);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(L.vx - topHalf, L.vy);
      ctx.lineTo(L.vx + topHalf, L.vy);
      ctx.lineTo(L.vx + botHalf, L.h);
      ctx.lineTo(L.vx - botHalf, L.h);
      ctx.closePath();
      ctx.fillStyle = roadGrad;
      ctx.fill();

      ctx.clip();

      const bandCount = 10;
      for (let i = 0; i < bandCount; i++) {
        const z0 = (i + this.trackScroll) / bandCount;
        const z1 = (i + 0.5 + this.trackScroll) / bandCount;
        const p0 = Math.pow(z0, L.roadCurvePow) * botPerspective;
        const p1 = Math.pow(z1, L.roadCurvePow) * botPerspective;
        const y0 = L.vy + p0 * (L.playerY - L.vy);
        const y1 = L.vy + p1 * (L.playerY - L.vy);
        ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
        ctx.fillRect(0, y0, L.w, Math.max(2, y1 - y0));
      }

      const dashCount = 9;
      for (let i = 0; i < dashCount; i++) {
        const z0 = (i + this.trackScroll) / dashCount;
        const z1 = Math.min(1.18, z0 + 0.42 / dashCount);
        const p0 = Math.pow(z0, L.roadCurvePow) * botPerspective;
        const p1 = Math.pow(z1, L.roadCurvePow) * botPerspective;
        const y0 = L.vy + p0 * (L.playerY - L.vy);
        const y1 = L.vy + p1 * (L.playerY - L.vy);
        const w0 = 4 + 14 * p0;
        const w1 = 4 + 14 * p1;
        ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
        ctx.beginPath();
        ctx.moveTo(L.vx - w0 * 0.5, y0);
        ctx.lineTo(L.vx + w0 * 0.5, y0);
        ctx.lineTo(L.vx + w1 * 0.5, y1);
        ctx.lineTo(L.vx - w1 * 0.5, y1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.fillStyle = "rgba(255, 255, 255, 0.50)";
      ctx.fillRect(L.vx - topHalf, L.vy - 4, topHalf * 2, 8);

      const railSegs = 14;
      for (let i = 0; i < railSegs; i++) {
        const z0 = (i + this.trackScroll) / railSegs;
        const z1 = (i + 1 + this.trackScroll) / railSegs;
        const p0 = Math.pow(Math.min(1.2, z0), L.roadCurvePow) * botPerspective;
        const p1 = Math.pow(Math.min(1.2, z1), L.roadCurvePow) * botPerspective;
        const y0 = L.vy + p0 * (L.playerY - L.vy);
        const y1 = L.vy + p1 * (L.playerY - L.vy);
        const s0 = minS + spanS * p0;
        const s1 = minS + spanS * p1;
        const hw0 = L.roadHalfW * s0;
        const hw1 = L.roadHalfW * s1;
        const rw0 = 5 + 22 * s0;
        const rw1 = 5 + 22 * s1;

        ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#f8fafc";

        ctx.beginPath();
        ctx.moveTo(L.vx - hw0 - rw0, y0);
        ctx.lineTo(L.vx - hw0 + rw0 * 0.15, y0);
        ctx.lineTo(L.vx - hw1 + rw1 * 0.15, y1);
        ctx.lineTo(L.vx - hw1 - rw1, y1);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(L.vx + hw0 - rw0 * 0.15, y0);
        ctx.lineTo(L.vx + hw0 + rw0, y0);
        ctx.lineTo(L.vx + hw1 + rw1, y1);
        ctx.lineTo(L.vx + hw1 - rw1 * 0.15, y1);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawDistantBoss(ctx) {
      const L = this.layout;
      const proj = this.projectZ(0.05);
      const aspect = this.assets.getAspect("boss", 0.76);
      const bh = L.distantBossH * proj.scale;
      const bw = bh * aspect;
      const bob = Math.sin(this.clock * 4) * 3;
      this._drawGroundShadow(ctx, L.vx, proj.y + 4, bw * 0.36, 5, 0.3);
      this.assets.draw(ctx, "boss", L.vx - bw * 0.5, proj.y - bh + bob, bw, bh);
    }

    _drawWorldEntities(ctx) {
      const L = this.layout;
      const drawList = [];
      const items = this.timeline.items;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const z = (this.runTime - item.spawnTime) / (item.hitTime - item.spawnTime);
        if (z < 0 || z > 1.12) continue;
        if (item.type === "gate_pair" && item.triggered && z > 1.05) continue;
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

          // Cleanly sized gates filling each lane with comfortable center separation
          const gw = proj.trackHalfW * 0.90;
          const aspect = this.assets.getAspect(leftKey, 0.83);
          const gh = gw / aspect;
          const leftX = L.vx - proj.trackHalfW * 0.52;
          const rightX = L.vx + proj.trackHalfW * 0.52;

          ctx.save();
          if (item.triggered) {
            ctx.globalAlpha = Math.max(0, 1 - (entry.z - 0.97) / 0.08);
          }
          this._drawGroundShadow(ctx, leftX, proj.y, gw * 0.44, 18 * proj.scale, 0.24);
          this._drawGroundShadow(ctx, rightX, proj.y, gw * 0.44, 18 * proj.scale, 0.24);
          this.assets.draw(ctx, leftKey, leftX - gw * 0.5, proj.y - gh, gw, gh);
          this.assets.draw(ctx, rightKey, rightX - gw * 0.5, proj.y - gh, gw, gh);
          ctx.restore();
        } else if (entry.kind === "hazard") {
          const item = entry.item;
          const laneNorm = item.lane === "left" ? -0.52 : 0.52;
          const sx = L.vx + laneNorm * proj.trackHalfW;
          const sw = proj.trackHalfW * 0.90;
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

      let popScale = 1.0;
      if (this.spritePopTimer > 0) {
        const t = 1 - this.spritePopTimer / 0.18;
        popScale = 1.0 + 0.20 * Math.sin(t * Math.PI);
      }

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
      const runBob = this.state === STATES.PLAYING ? Math.abs(Math.sin(this.clock * 15)) * (18 * this.layout.heroScale) : 0;
      const invulnAlpha = (this.hazardInvulnTimer > 0 && Math.floor(this.hazardInvulnTimer * 24) % 2 === 0) ? 0.62 : 1.0;

      this._drawGroundShadow(ctx, cx, bottomY + 8 * this.layout.heroScale, w * 0.36, 24 * baseScale, 0.32);

      ctx.save();
      ctx.globalAlpha = invulnAlpha;
      ctx.translate(cx, bottomY - runBob);
      ctx.rotate(tilt);
      ctx.scale(popScale * squashX, popScale * squashY);
      this.assets.draw(ctx, key, -w * 0.5, -h, w, h);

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
      const L = this.layout;
      const chargeDur = this.timeline.bossChargeDuration;
      if (this.stateTime < chargeDur) {
        const p = this.stateTime / chargeDur;
        const lionStartX = L.vx + this.playerNormX * L.roadHalfW;
        const lionX = lionStartX + (L.vx - lionStartX) * p;

        const gProj = this.projectZ(0.05 + 0.90 * p);
        const gh = L.distantBossH * 1.1 * gProj.scale;
        const gw = gh * this.assets.getAspect("boss", 0.76);
        this.assets.draw(ctx, "boss", L.vx - gw * 0.5, gProj.y - gh, gw, gh);
        this._drawHero(ctx, lionX, L.playerY, L.heroScale);
      } else {
        const cloudT = this.stateTime - chargeDur;
        const pulse = 1.0 + 0.12 * Math.sin(cloudT * 18);
        const wobble = Math.sin(cloudT * 22) * 0.11;
        const jx = Math.sin(cloudT * 41) * 18;
        const jy = Math.cos(cloudT * 36) * 14;

        const aspect = this.assets.getAspect("dust_cloud", 1.15);
        const ch = L.dustBaseH * pulse;
        const cw = ch * aspect;

        this._drawGroundShadow(ctx, L.vx, L.dustGroundY, L.dustGroundRx, 38 * L.heroScale, 0.34);
        this.vfx.drawFightExtras(ctx, cloudT);

        ctx.save();
        ctx.translate(L.vx + jx, L.bossFightY + jy);
        ctx.rotate(wobble);
        this.assets.draw(ctx, "dust_cloud", -cw * 0.5, -ch * 0.5, cw, ch);
        ctx.restore();
      }
    }

    _drawCrossMark(ctx, cx, cy, size, fillColor = "#ef4444", outlineColor = "#111115") {
      const arm = size * 0.34;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.lineCap = "round";

      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = size * 0.30;
      ctx.beginPath();
      ctx.moveTo(-arm, -arm);
      ctx.lineTo(arm, arm);
      ctx.moveTo(arm, -arm);
      ctx.lineTo(-arm, arm);
      ctx.stroke();

      ctx.strokeStyle = fillColor;
      ctx.lineWidth = size * 0.19;
      ctx.beginPath();
      ctx.moveTo(-arm, -arm);
      ctx.lineTo(arm, arm);
      ctx.moveTo(arm, -arm);
      ctx.lineTo(-arm, arm);
      ctx.stroke();
      ctx.restore();
    }

    _drawWinStage(ctx) {
      const L = this.layout;
      const bossAspect = this.assets.getAspect("boss", 0.76);
      const bh = L.winBossH;
      const bw = bh * bossAspect;

      // Defeated Gorilla Boss + Red Cross shifted above YOU WIN! right below top 5 record slots
      this._drawGroundShadow(ctx, L.winBossX, L.winBossY, bw * 0.38, 12 * L.heroScale, 0.24);
      this.assets.draw(ctx, "boss", L.winBossX - bw * 0.5, L.winBossY - bh, bw, bh);

      const xPop = Math.min(1, this.stateTime / 0.28);
      const xScale = 0.60 + 0.40 * Math.sin(xPop * Math.PI * 0.5);
      this._drawCrossMark(
        ctx,
        L.winBossX - bw * 0.86,
        L.winBossY - bh * 0.48,
        L.winBossH * 0.68 * xScale,
        "#ef4444",
        "#111115"
      );

      // Left side: Animated dancing Roblox character GIF
      this._drawSpriteSheetFrame(
        ctx,
        "win_roblox_sheet",
        6, 345, 390, 29, 1.94,
        L.winRobloxX, L.winRobloxY, L.winRobloxH,
        this.stateTime,
        true
      );

      // Right side: Animated GTA squad dance mirroring Roblox on the left
      this._drawSpriteSheetFrame(
        ctx,
        "win_gta_sheet",
        7, 320, 268, 35, 2.92,
        L.winGtaX, L.winGtaY, L.winGtaH,
        this.stateTime,
        true
      );

      const pulse = 1 + 0.08 * Math.sin(this.stateTime * 6);
      ctx.save();
      const grad = ctx.createRadialGradient(L.vx, L.winAuraY, 20, L.vx, L.winAuraY, L.winAuraR * pulse);
      grad.addColorStop(0, "rgba(250, 204, 21, 0.72)");
      grad.addColorStop(0.55, "rgba(34, 197, 94, 0.25)");
      grad.addColorStop(1, "rgba(34, 197, 94, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(L.vx, L.winAuraY, L.winAuraR * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const bounce = Math.abs(Math.sin(this.stateTime * 4.8)) * (28 * L.heroScale);
      this._drawHero(ctx, L.vx, L.winHeroY - bounce, L.winHeroScale, this.theme.winStage);
    }

    _drawLoseStage(ctx) {
      const L = this.layout;
      const heroKey = this.theme.stageAssetKey(this.stage);
      const heroAspect = this.assets.getAspect(heroKey, 0.62);
      const hh = L.loseHeroH;
      const hw = hh * heroAspect;
      this._drawGroundShadow(ctx, L.loseHeroX, L.loseHeroY, hw * 0.38, 14 * L.heroScale, 0.25);
      this.assets.draw(ctx, heroKey, L.loseHeroX - hw * 0.5, L.loseHeroY - hh, hw, hh);

      const bossAspect = this.assets.getAspect("boss", 0.76);
      const bh = L.loseBossH;
      const bw = bh * bossAspect;
      const flex = 1.0 + 0.03 * Math.sin(this.stateTime * 5.5);
      this._drawGroundShadow(ctx, L.vx, L.loseBossY, bw * 0.42, 30 * L.heroScale, 0.36);

      ctx.save();
      ctx.translate(L.vx, L.loseBossY);
      ctx.scale(flex, 2.0 - flex);
      this.assets.draw(ctx, "boss", -bw * 0.5, -bh, bw, bh);
      ctx.restore();

      // Giant Red X cross on defeat (same size, red color)
      const pop = Math.min(1, this.stateTime / 0.28);
      const xScale = 0.55 + 0.45 * Math.sin(pop * Math.PI * 0.5) + 0.05 * Math.sin(this.stateTime * 6);
      const xSize = L.loseXSize * xScale;
      this._drawCrossMark(ctx, L.vx, L.loseXY, xSize, "#ef4444", "#111115");
    }

    // ==================== TOP HUD (ENLARGED 5 GATE RECORDS + HERO & BOSS MASCOTS, NO MUTE BTN) ====================
    _drawTopHUD(ctx) {
      const L = this.layout;
      const slotSize = L.slotSize;
      const gap = L.slotGap;
      const totalW = slotSize * 5 + gap * 4;
      const startX = (L.w - totalW) * 0.5;
      const slotY = L.slotY;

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

        if (this.state === STATES.SUBSCRIBE_PAUSE || this.state === STATES.RESULT_WIN) {
          return;
        }

        // Stage 3 & Stage 4 (up until Sonic promotion): replace Hero mascot with Tom and Boss mascot with Jerry (no rotation)
        if (this.state === STATES.PLAYING && (this.decisionsCompleted === 2 || this.decisionsCompleted === 3) && !this.subscribeShown) {
          const tomH = L.hudMascotH * 0.96;
          const tomW = tomH * (432 / 382);
          const tomX = Math.max(tomW * 0.5 + 8, L.hudHeroX);
          this._drawSpriteSheetFrame(
            ctx,
            "stage3_tom_sheet",
            5, 432, 382, 20, 2.00,
            tomX, L.hudMascotY + tomH * 0.5, tomH,
            this.runTime,
            false
          );

          const jerryH = L.hudMascotH * 1.02;
          this._drawSpriteSheetFrame(
            ctx,
            "stage3_jerry_sheet",
            4, 184, 250, 12, 0.80,
            L.hudBossX, L.hudMascotY + jerryH * 0.5, jerryH,
            this.runTime,
            false
          );
          return;
        }

        const maxAngle = (Math.PI * 30) / 180; // Smooth 30-degree pendulum swing keeping large mascots clear of lowered HUD slots & headline

        // Enlarged Hero Mascot (Top-Left)
        const heroAngle = Math.sin(this.clock * 2.8) * maxAngle;
        const heroH = L.hudMascotH;
        const heroW = heroH * this.assets.getAspect("hero_mascot", 0.62);
        ctx.save();
        ctx.translate(L.hudHeroX, L.hudMascotY);
        ctx.rotate(heroAngle);
        this.assets.draw(ctx, "hero_mascot", -heroW * 0.5, -heroH * 0.5, heroW, heroH);
        ctx.restore();

        // Enlarged Boss Mascot (Top-Right)
        const bossAngle = Math.sin(this.clock * 3.15 + 1.15) * maxAngle;
        const bossH = L.hudMascotH;
        const bossW = bossH * this.assets.getAspect("boss_mascot", 0.76);
        ctx.save();
        ctx.translate(L.hudBossX, L.hudMascotY);
        ctx.rotate(bossAngle);
        this.assets.draw(ctx, "boss_mascot", -bossW * 0.5, -bossH * 0.5, bossW, bossH);
        ctx.restore();
      }

      _drawSpriteSheetFrame(ctx, assetKey, cols, fw, fh, frameCount, cycleSec, cx, bottomY, drawH, elapsedSec, drawShadow = false) {
        const entry = this.assets.entries.get(assetKey);
        if (!entry || !entry.loaded || entry.failed) return;
        const frameDur = cycleSec / frameCount;
        const t = Math.max(0, elapsedSec);
        const frameIdx = Math.floor((t % cycleSec) / frameDur) % frameCount;
        const col = frameIdx % cols;
        const row = Math.floor(frameIdx / cols);
        const drawW = drawH * (fw / fh);
        if (drawShadow) {
          this._drawGroundShadow(ctx, cx, bottomY, drawW * 0.34, 14 * this.layout.heroScale, 0.24);
        }
        ctx.drawImage(
          entry.img,
          col * fw,
          row * fh,
          fw,
          fh,
          cx - drawW * 0.5,
          bottomY - drawH,
          drawW,
          drawH
        );
      }

      _drawSubscribeSticker(ctx) {
        const L = this.layout;
        const vid = this.assets.getStickerVideo ? this.assets.getStickerVideo() : null;
        if (!vid || vid.readyState < 2 || !vid.videoWidth) return;
        ctx.save();
        ctx.drawImage(
          vid,
          L.stickerX - L.stickerW * 0.5,
          L.stickerY - L.stickerH * 0.5,
          L.stickerW,
          L.stickerH
        );
        ctx.restore();
      }

      // ==================== CLEAN END HEADLINE ONLY (NO SUBTEXT, NO PLAY AGAIN IN RECORDING) ====================
      _drawResultOverlay(ctx, isWin) {
        const L = this.layout;
        const pop = Math.min(1, this.stateTime / 0.25);
        const scale = pop < 1 ? 0.65 + 0.42 * Math.sin(pop * Math.PI * 0.75) : 1.0;

        const y = (isWin && L.winResultY) ? L.winResultY : L.resultY;
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.translate(L.vx, y);
        ctx.scale(scale, scale);

        ctx.font = `900 ${L.resultFontPx}px 'Trebuchet MS', 'Segoe UI', sans-serif`;
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.round(L.resultFontPx * 0.145);
        ctx.strokeStyle = "#111115";
        const headline = isWin ? this.theme.winHeadline : this.theme.loseHeadline;
        ctx.strokeText(headline, 0, 0);
        ctx.fillStyle = isWin ? "#22c55e" : "#ef4444";
        ctx.fillText(headline, 0, 0);
        ctx.restore();
      }
    }

  global.RUNNER_STATES = STATES;
  global.ModularRunnerEngine = ModularRunnerEngine;
})(window);
