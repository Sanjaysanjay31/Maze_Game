(function (global) {
  "use strict";

  async function bootstrap() {
    const canvas = document.getElementById("game-canvas");
    const overlay = document.getElementById("loading-overlay");
    const barFill = document.getElementById("loading-bar-fill");
    const loadingText = document.getElementById("loading-text");

    const assets = global.GameAssets;
    const audio = new global.AudioEngine();

    await assets.preloadAll((loaded, total) => {
      const pct = Math.round((loaded / total) * 100);
      if (barFill) barFill.style.width = `${pct}%`;
      if (loadingText) loadingText.textContent = `Loading assets ${loaded} / ${total}...`;
    });

    const game = new global.FatLionGame(canvas, assets, audio);
    global.__fatLionGame = game;
    game.startLoop();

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
