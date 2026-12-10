(function (global) {
  "use strict";

  class ModularAssetManager {
    constructor() {
      this.entries = new Map();
      this.total = 0;
      this.loadedCount = 0;
      this.failedKeys = [];
    }

    preloadTheme(theme, onProgress) {
      const manifest = theme.assets;
      const keys = Object.keys(manifest);
      this.entries.clear();
      this.total = keys.length;
      this.loadedCount = 0;
      this.failedKeys = [];

      const promises = keys.map((key) => new Promise((resolve) => {
        const img = new Image();
        const entry = { img, loaded: false, failed: false, src: manifest[key] };
        this.entries.set(key, entry);

        const finish = (ok) => {
          entry.loaded = ok;
          entry.failed = !ok;
          if (!ok) this.failedKeys.push(key);
          this.loadedCount += 1;
          if (onProgress) onProgress(this.loadedCount, this.total, key, ok);
          resolve(entry);
        };

        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        img.src = manifest[key];
      }));

      return Promise.all(promises);
    }

    getAspect(key, fallback = 1.0) {
      const entry = this.entries.get(key);
      if (entry && entry.loaded && entry.img.naturalHeight > 0) {
        return entry.img.naturalWidth / entry.img.naturalHeight;
      }
      return fallback;
    }

    draw(ctx, key, x, y, w, h) {
      const entry = this.entries.get(key);
      if (entry && entry.loaded && entry.img.naturalWidth > 0) {
        ctx.drawImage(entry.img, x, y, w, h);
        return true;
      }
      this._drawFallback(ctx, key, x, y, w, h);
      return false;
    }

    _drawFallback(ctx, key, x, y, w, h) {
      ctx.save();
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      if (key === "gate_good" || key === "gate_bad") {
        const isGood = key === "gate_good";
        ctx.fillStyle = isGood ? "rgba(34, 197, 94, 0.85)" : "rgba(239, 68, 68, 0.85)";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.12);
        ctx.fill();
        ctx.stroke();
      } else if (key === "lose_x") {
        ctx.lineCap = "round";
        ctx.strokeStyle = "#111111";
        ctx.lineWidth = w * 0.28;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, y + h * 0.2);
        ctx.lineTo(x + w * 0.8, y + h * 0.8);
        ctx.moveTo(x + w * 0.8, y + h * 0.2);
        ctx.lineTo(x + w * 0.2, y + h * 0.8);
        ctx.stroke();
        ctx.strokeStyle = "#2563eb";
        ctx.lineWidth = w * 0.18;
        ctx.stroke();
      } else {
        ctx.fillStyle = key.includes("boss") ? "#4b5563" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(w, h) * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  global.ModularAssetManager = ModularAssetManager;
})(window);
