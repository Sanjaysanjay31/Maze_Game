(function (global) {
  "use strict";

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  async function bootstrap() {
    const frame = document.getElementById("frame");
    const canvas = document.getElementById("game-canvas");
    const ov = document.getElementById("ov");
    const stepRatio = document.getElementById("step-ratio");
    const stepLevels = document.getElementById("step-levels");
    const stepResults = document.getElementById("step-results");
    const levelList = document.getElementById("level-list");
    const recModal = document.getElementById("rec-modal");
    const loadingOverlay = document.getElementById("loading-overlay");
    const barFill = document.getElementById("loading-bar-fill");
    const loadingText = document.getElementById("loading-text");
    const toastEl = document.getElementById("toast");

    const levels = global.GAME_LEVEL_LIST || [global.GAME_THEMES.fitness_level2];
    let currentLevelIdx = 1; // Default Level 2 ("Fit Lion vs Strong Gorilla")
    let ratio = "9:16";
    let toastTimer = null;
    let fallbackResultTimer = null;
    let startDelayTimer = null;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add("on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove("on"), 1800);
    }

    const assets = new global.ModularAssetManager();
    const audio = new global.AudioEngine();

    let imgLoaded = 0;
    let imgTotal = 18;
    let audLoaded = 0;
    let audTotal = Object.keys(global.AUDIO_MANIFEST || {}).length;
    const updateLoadUI = () => {
      const total = Math.max(1, imgTotal + audTotal);
      const done = imgLoaded + audLoaded;
      const pct = Math.round((done / total) * 100);
      if (barFill) barFill.style.width = `${pct}%`;
      if (loadingText) loadingText.textContent = `Loading game assets ${done} / ${total}...`;
    };

    await Promise.all([
      assets.preloadTheme(levels[currentLevelIdx], (loaded, total) => {
        imgLoaded = loaded;
        imgTotal = total;
        updateLoadUI();
      }),
      audio.preloadAll((loaded, total) => {
        audLoaded = loaded;
        audTotal = total;
        updateLoadUI();
      }),
      assets.preloadStickerVideo()
    ]);

    let engine = null;
    const recorder = new global.StudioGameRecorder({
      getGameCanvas: () => canvas,
      getAudio: () => audio,
      getRatio: () => ratio,
      getLevelNum: () => levels[currentLevelIdx]?.levelNum || currentLevelIdx + 1,
      onResizeNeeded: () => resize(true),
      onToast: showToast,
      onRecordingComplete: () => {
        frame.classList.remove("playing");
      }
    });

    function resize(skipCanvasIfRecording = false) {
      const r = ratio === "16:9" ? 16 / 9 : 9 / 16;
      const isStudio = frame.classList.contains("studio-1080p");
      let w;
      let h;

      if (isStudio) {
        if (innerWidth / innerHeight > r) {
          h = innerHeight;
          w = Math.round(h * r);
        } else {
          w = innerWidth;
          h = Math.round(w / r);
        }
      } else if (ratio === "9:16") {
        const availW = Math.min(innerWidth * 0.94, innerHeight * 0.92 * r);
        w = Math.max(360, Math.round(availW / 9) * 9);
        h = Math.round((w * 16) / 9);
      } else {
        const availH = Math.min(innerHeight * 0.88, (innerWidth * 0.94) / r);
        h = Math.max(360, Math.round(availH / 9) * 9);
        w = Math.round((h * 16) / 9);
      }

      frame.style.width = `${w}px`;
      frame.style.height = `${h}px`;
      const uScale = ratio === "16:9"
        ? clamp(Math.min(w / 880, h / 560), 0.72, 1.55)
        : clamp(Math.min(w / 495, h / 880), 0.72, 1.8);
      frame.style.setProperty("--u", String(uScale));

      if (!recorder.recording || !skipCanvasIfRecording) {
        if (!recorder.recording) {
          const dims = recorder.getTargetDimensions();
          canvas.width = dims.w;
          canvas.height = dims.h;
        }
      }

      if (engine) {
        engine.setAspectRatio(ratio);
        engine.render();
      }
    }

    function showMenu(mode) {
      clearTimeout(startDelayTimer);
      clearTimeout(fallbackResultTimer);
      audio.stopAll();
      frame.classList.remove("playing");
      ov.hidden = false;
      stepRatio.hidden = mode !== "ratio";
      stepLevels.hidden = mode !== "levels";
      stepResults.hidden = mode !== "results";

      const titleEl = document.getElementById("ot");
      const msgEl = document.getElementById("om");
      if (mode === "ratio") {
        if (titleEl) titleEl.textContent = "Fitness Runner";
        if (msgEl) msgEl.textContent = "Choose screen aspect ratio and select a level to start auto-recording.";
      } else if (mode === "levels") {
        if (titleEl) titleEl.textContent = "Select Level";
        if (msgEl) msgEl.textContent = "Pick a level to begin. Recording starts automatically when gameplay begins.";
      } else if (mode === "results") {
        const isWin = engine && engine.state === global.RUNNER_STATES.RESULT_WIN;
        if (titleEl) titleEl.textContent = isWin ? "Level Complete!" : "Try Again!";
        if (msgEl) msgEl.textContent = "Play again or choose another level.";
      }
    }

    function syncDockMuteUI() {
      const btn = document.getElementById("btn-sound-dock");
      if (!btn) return;
      const muted = audio.isMuted();
      btn.classList.toggle("muted", muted);
      btn.setAttribute("aria-pressed", String(!muted));
      btn.textContent = muted ? "Sound: OFF" : "Sound: ON";
    }
    global.syncDockMuteUI = syncDockMuteUI;

    function startLevelRun(lvlIdx, isReplay = false) {
      clearTimeout(startDelayTimer);
      clearTimeout(fallbackResultTimer);
      recorder.cancelAutoStop();
      if (recorder.recording) {
        recorder.stop({ silent: true });
      }
      if (recModal) recModal.hidden = true;
      ov.hidden = true;
      frame.classList.add("playing");

      currentLevelIdx = clamp(lvlIdx, 0, levels.length - 1);
      const selectedTheme = levels[currentLevelIdx];

      const resSel = document.getElementById("sel-rec-res");
      if (resSel) {
        recorder.setResolution(resSel.value);
      }
      resize(false);

      if (isReplay) {
        engine.playCount += 1;
      }
      engine.setLevel(selectedTheme, !isReplay);
      engine.render();

      // Pre-warm audio context & MediaStream before starting recorder for tight A/V sync
      audio.unlock();
      audio.getMediaStream();
      recorder.start();

      // Allow 300ms for MediaRecorder video & audio encoders to prime before "Let's start!" & run begin
      startDelayTimer = setTimeout(() => {
        startDelayTimer = null;
        if (ov.hidden && (!recModal || recModal.hidden)) {
          engine.startGame(selectedTheme);
        }
      }, 300);
    }

    function buildLevelCards() {
      if (!levelList) return;
      levelList.innerHTML = "";
      levels.forEach((lvl, idx) => {
        const card = document.createElement("div");
        card.className = `lvl-card ${lvl.cardClass || ""}`.trim();
        card.dataset.lvl = String(idx);
        card.innerHTML = `
          <div class="lvl-hdr">
            <span class="lvl-tag">${lvl.levelTag || "Runner"}</span>
            <span class="lvl-num">${lvl.levelLabel || `LEVEL ${idx + 1}`}</span>
          </div>
          <div class="lvl-title">${lvl.levelTitle || `Level ${idx + 1}`}</div>
          <div class="lvl-desc">${lvl.levelDesc || ""}</div>
          <button class="lvl-btn" type="button" data-lvl="${idx}">Play Level ${lvl.levelNum || idx + 1} &#9654;</button>
        `;
        card.querySelector(".lvl-btn").addEventListener("click", (e) => {
          e.stopPropagation();
          startLevelRun(idx, false);
        });
        card.addEventListener("click", () => startLevelRun(idx, false));
        levelList.appendChild(card);
      });
    }

    engine = new global.ModularRunnerEngine(canvas, levels[currentLevelIdx], assets, audio, {
      onGameEnd: () => {
        if (recorder.recording) {
          // Hold recording for 5.8 seconds after Win/Lose so full dancing loops (Roblox 3x + GTA 2x) are captured in MP4
          recorder.scheduleAutoStop(5800);
        } else {
          clearTimeout(fallbackResultTimer);
          fallbackResultTimer = setTimeout(() => {
            if (recModal && recModal.hidden && ov.hidden) {
              showMenu("results");
            }
          }, 5800);
        }
      },
      onAfterRender: () => {
        if (recorder.recording) {
          recorder.renderFrame();
        }
      }
    });

    global.__runnerGame = engine;
    global.__runnerRecorder = recorder;

    buildLevelCards();
    recorder.init();
    syncDockMuteUI();

    // Aspect ratio radios
    document.querySelectorAll('input[name="ra"]').forEach((r) => {
      r.addEventListener("change", () => {
        ratio = r.value;
        resize(false);
      });
    });

    // Menu buttons (pre-warm WebAudio stream on user gesture so A/V recording starts synchronized)
    document.getElementById("btn-to-levels")?.addEventListener("click", () => {
      audio.unlock();
      audio.getMediaStream();
      showMenu("levels");
    });
    document.getElementById("btn-back-ratio")?.addEventListener("click", () => showMenu("ratio"));
    document.getElementById("btn-retry")?.addEventListener("click", () => {
      audio.unlock();
      audio.getMediaStream();
      startLevelRun(currentLevelIdx, true);
    });
    document.getElementById("btn-choose-level")?.addEventListener("click", () => showMenu("levels"));

    // Post-recording modal actions
    document.getElementById("btn-rec-play")?.addEventListener("click", () => {
      audio.unlock();
      audio.getMediaStream();
      startLevelRun(currentLevelIdx, true);
    });
    document.getElementById("btn-rec-levels")?.addEventListener("click", () => {
      if (recModal) recModal.hidden = true;
      engine.returnToMenu();
      showMenu("levels");
    });
    document.getElementById("btn-rec-close")?.addEventListener("click", () => {
      if (recModal) recModal.hidden = true;
      showMenu("results");
    });

    // External creator dock controls
    document.getElementById("btn-sound-dock")?.addEventListener("click", () => {
      audio.unlock();
      audio.toggleMute();
      syncDockMuteUI();
    });

    document.getElementById("btn-levels-dock")?.addEventListener("click", () => {
      clearTimeout(startDelayTimer);
      clearTimeout(fallbackResultTimer);
      recorder.cancelAutoStop();
      if (recorder.recording) {
        recorder.stop({ silent: true });
      }
      if (recModal) recModal.hidden = true;
      engine.returnToMenu();
      showMenu("levels");
    });

    document.getElementById("btn-fullscreen")?.addEventListener("click", () => {
      frame.classList.toggle("studio-1080p");
      resize(true);
      showToast(frame.classList.contains("studio-1080p") ? "Studio View ON" : "Standard View");
    });

    const qParams = new URLSearchParams(location.search);
    if (qParams.has("ra")) {
      ratio = qParams.get("ra") === "16:9" ? "16:9" : "9:16";
      const radioEl = document.querySelector(`input[name="ra"][value="${ratio}"]`);
      if (radioEl) radioEl.checked = true;
    }

    resize(false);
    engine.startLoop();

    if (qParams.has("levels")) {
      showMenu("levels");
    } else if (qParams.has("play")) {
      const lvl = parseInt(qParams.get("lvl") || "1", 10);
      startLevelRun(clamp(lvl, 0, levels.length - 1), false);
    } else {
      showMenu("ratio");
    }

    let resizeT = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeT);
      resizeT = setTimeout(() => resize(true), 120);
    });

    if (loadingOverlay) {
      loadingOverlay.classList.add("hidden");
      setTimeout(() => {
        if (loadingOverlay.parentNode) loadingOverlay.style.display = "none";
      }, 320);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
