(function (global) {
  "use strict";

  async function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    const overlay = document.getElementById("loading-overlay");
    const barFill = document.getElementById("loading-bar-fill");
    const loadingText = document.getElementById("loading-text");

    const theme = global.GAME_THEMES.fitness_level2;
    const assets = new global.ModularAssetManager();
    const audio = new global.AudioEngine();

    await assets.preloadTheme(theme, (loaded, total) => {
      const pct = Math.round((loaded / total) * 100);
      if (barFill) barFill.style.width = `${pct}%`;
      if (loadingText) loadingText.textContent = `Loading assets ${loaded} / ${total}...`;
    });

    const engine = new global.ModularRunnerEngine(canvas, theme, assets, audio);
    global.__runnerGame = engine;
    engine.startLoop();

    if (overlay) {
      overlay.classList.add("hidden");
      setTimeout(() => {
        if (overlay.parentNode) overlay.style.display = "none";
      }, 320);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
