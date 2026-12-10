(function (global) {
  "use strict";

  const ASSET_MANIFEST = {
    lion_stage1: "assets/images/lion_stage1.png",
    lion_stage2: "assets/images/lion_stage2.png",
    lion_stage3: "assets/images/lion_stage3.png",
    lion_stage4: "assets/images/lion_stage4.png",
    lion_stage5: "assets/images/lion_stage5.png",
    gorilla_boss: "assets/images/gorilla_boss.png",
    hud_gorilla: "assets/images/hud_gorilla.png",
    hud_baby_lion: "assets/images/hud_baby_lion.png",
    meme_dog: "assets/images/meme_dog.png",
    gate_red_treadmill: "assets/images/gate_red_treadmill.png",
    gate_green_junkfood: "assets/images/gate_green_junkfood.png",
    hazard_spikes: "assets/images/hazard_spikes.png",
    icon_treadmill: "assets/images/icon_treadmill.png",
    icon_junkfood: "assets/images/icon_junkfood.png",
    icon_question: "assets/images/icon_question.png",
    vfx_dust_cloud: "assets/images/vfx_dust_cloud.png",
    vfx_red_x: "assets/images/vfx_red_x.png"
  };

  class AssetManager {
    constructor() {
      this.entries = new Map();
      this.keys = Object.keys(ASSET_MANIFEST);
      this.total = this.keys.length;
      this.loadedCount = 0;
      this.failedKeys = [];
    }

    preloadAll(onProgress) {
      this.loadedCount = 0;
      this.failedKeys = [];
      const promises = this.keys.map((key) => new Promise((resolve) => {
        const img = new Image();
        const entry = { img, loaded: false, failed: false, src: ASSET_MANIFEST[key] };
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
        img.src = ASSET_MANIFEST[key];
      }));
      return Promise.all(promises);
    }

    get(key) {
      return this.entries.get(key) || null;
    }

    draw(ctx, key, x, y, w, h) {
      const entry = this.entries.get(key);
      if (entry && entry.loaded && entry.img.naturalWidth > 0) {
        ctx.drawImage(entry.img, x, y, w, h);
        return true;
      }
      this.drawFallback(ctx, key, x, y, w, h);
      return false;
    }

    getAspect(key, defaultAspect = 1) {
      const entry = this.entries.get(key);
      if (entry && entry.loaded && entry.img.naturalHeight > 0) {
        return entry.img.naturalWidth / entry.img.naturalHeight;
      }
      return defaultAspect;
    }

    drawFallback(ctx, key, x, y, w, h) {
      ctx.save();
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;

      if (key.startsWith("gate_")) {
        const isRed = key.includes("red");
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.14);
        ctx.fill();
        ctx.fillStyle = isRed ? "rgba(239, 68, 68, 0.85)" : "rgba(34, 197, 94, 0.85)";
        ctx.beginPath();
        ctx.roundRect(x + w * 0.1, y + h * 0.1, w * 0.8, h * 0.85, Math.min(w, h) * 0.1);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${Math.max(12, Math.round(w * 0.16))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(isRed ? "RUN +1" : "JUNK -1", cx, cy);
      } else if (key === "hazard_spikes") {
        ctx.fillStyle = "#334155";
        ctx.fillRect(x, y + h * 0.65, w, h * 0.35);
        const count = 5;
        for (let i = 0; i < count; i++) {
          const sx = x + (i + 0.5) * (w / count);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.moveTo(sx - w * 0.08, y + h * 0.65);
          ctx.lineTo(sx, y + h * 0.06);
          ctx.lineTo(sx + w * 0.08, y + h * 0.65);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#ef4444";
          ctx.beginPath();
          ctx.moveTo(sx - w * 0.03, y + h * 0.25);
          ctx.lineTo(sx, y + h * 0.06);
          ctx.lineTo(sx + w * 0.03, y + h * 0.25);
          ctx.closePath();
          ctx.fill();
        }
      } else if (key.startsWith("icon_")) {
        const bg = key.includes("treadmill") ? "#ef4444" : key.includes("junkfood") ? "#22c55e" : "#eab308";
        const label = key.includes("treadmill") ? "RUN" : key.includes("junkfood") ? "FOOD" : "?";
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, w * 0.22);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 ${Math.round(h * 0.42)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, cx, cy);
      } else if (key === "vfx_red_x") {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = w * 0.24;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, y + h * 0.2);
        ctx.lineTo(x + w * 0.8, y + h * 0.8);
        ctx.moveTo(x + w * 0.8, y + h * 0.2);
        ctx.lineTo(x + w * 0.2, y + h * 0.8);
        ctx.stroke();
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = w * 0.16;
        ctx.stroke();
      } else if (key === "vfx_dust_cloud") {
        ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * w * 0.18, cy + Math.sin(ang) * h * 0.16, w * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        const color = key.includes("gorilla") ? "#4b5563" : key === "meme_dog" ? "#d97706" : "#f59e0b";
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(w, h) * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = `800 ${Math.max(12, Math.round(w * 0.13))}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(key.toUpperCase(), cx, cy);
      }
      ctx.restore();
    }
  }

  global.GameAssets = new AssetManager();
  global.ASSET_MANIFEST = ASSET_MANIFEST;
})(window);
