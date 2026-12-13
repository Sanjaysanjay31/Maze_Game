(function (global) {
  "use strict";

  class VFXEngine {
    constructor(width, height, vanishingX, vanishingY) {
      this.width = width;
      this.height = height;
      this.vx = vanishingX;
      this.vy = vanishingY;

      this.speedLines = [];
      this.speedLineTimer = 0;
      this.regenerateSpeedLines();

      this.floatingTexts = [];
      this.particles = [];
      this.confetti = [];
      this.fightStars = [];
      this.fightPuffs = [];

      this.shakeTime = 0;
      this.shakeDuration = 0.3;
      this.shakeIntensity = 0;
    }

    reset() {
      this.floatingTexts.length = 0;
      this.particles.length = 0;
      this.confetti.length = 0;
      this.fightStars.length = 0;
      this.fightPuffs.length = 0;
      this.shakeTime = 0;
      this.shakeIntensity = 0;
      this.speedLineTimer = 0;
      this.regenerateSpeedLines();
    }

    resize(width, height, vanishingX, vanishingY) {
      this.width = width;
      this.height = height;
      this.vx = vanishingX;
      this.vy = vanishingY;
      this.regenerateSpeedLines();
    }

    /**
     * White anime-style speed streaks continuously flickering around outer screen edges,
     * extending inward from borders while strictly avoiding the HUD, character, and gate icons.
     */
    regenerateSpeedLines() {
      const count = 20;
      const isLandscape = this.width > this.height;
      const minHoriz = isLandscape ? 830 : 385;
      const minInner = isLandscape ? 700 : 490;
      const hudSafeY = isLandscape ? 430 : 370;
      this.speedLines = [];
      for (let i = 0; i < count; i++) {
        const onLeft = i % 2 === 0;
        const spread = ((Math.floor(i / 2) / (count / 2)) - 0.32) * 1.40;
        const angle = onLeft ? (Math.PI - spread) : spread;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const horizDist = Math.abs(cos) > 0.18 ? minHoriz / Math.abs(cos) : 950;
        const innerDist = Math.max(minInner, horizDist + Math.random() * 140);
        const outerDist = innerDist + 320 + Math.random() * 260;
        const width = 6.0 + Math.random() * 8.0;
        const alpha = 0.50 + Math.random() * 0.40;
        if (this.vy + sin * innerDist < hudSafeY) {
          this.speedLines.push({ angle: onLeft ? Math.PI - 0.14 : 0.14, innerDist: minInner - 40, outerDist: minInner + 290, width, alpha });
        } else {
          this.speedLines.push({ angle, innerDist, outerDist, width, alpha });
        }
      }
    }

    triggerShake(durationSec = 0.3, intensityPx = 16) {
      this.shakeDuration = Math.max(0.01, durationSec);
      this.shakeTime = durationSec;
      this.shakeIntensity = intensityPx;
    }

    spawnFloatingText(text, x, y, color = "#22c55e", strokeColor = "#052e16") {
      this.floatingTexts.push({
        text,
        x,
        y,
        vy: -195,
        age: 0,
        life: 0.95,
        color,
        strokeColor
      });
    }

    spawnBurst(x, y, colors, count = 22) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const speed = 220 + Math.random() * 440;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 120,
          size: 9 + Math.random() * 12,
          color: colors[i % colors.length],
          age: 0,
          life: 0.45 + Math.random() * 0.3,
          gravity: 960,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 12
        });
      }
    }

    spawnWinConfetti(count = 150) {
      this.confetti = [];
      const palette = [
        "#fde047", "#ef4444", "#22c55e", "#38bdf8",
        "#f472b6", "#a855f7", "#fb923c", "#ffffff"
      ];
      for (let i = 0; i < count; i++) {
        const fromTop = i < count * 0.78;
        this.confetti.push({
          x: fromTop ? Math.random() * this.width : this.width * 0.5 + (Math.random() - 0.5) * 300,
          y: fromTop ? -30 - Math.random() * 680 : 950 + (Math.random() - 0.5) * 220,
          vx: fromTop ? (Math.random() - 0.5) * 120 : (Math.random() - 0.5) * 620,
          vy: fromTop ? 260 + Math.random() * 340 : -520 - Math.random() * 420,
          w: 14 + Math.random() * 14,
          h: 9 + Math.random() * 9,
          color: palette[i % palette.length],
          swayPhase: Math.random() * Math.PI * 2,
          swayFreq: 2.5 + Math.random() * 3.5,
          swayAmp: 50 + Math.random() * 80,
          flipPhase: Math.random() * Math.PI * 2,
          flipSpeed: 6 + Math.random() * 8,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 6
        });
      }
    }

    initBossFight(cx, cy) {
      this.fightStars = [];
      for (let i = 0; i < 8; i++) {
        this.fightStars.push({
          angle: (i / 8) * Math.PI * 2,
          dist: 175 + (i % 3) * 80,
          speed: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 3) * 0.9),
          radius: 26 + (i % 3) * 8,
          phase: i * 0.9,
          cx,
          cy
        });
      }
      this.fightPuffs = [];
      for (let i = 0; i < 6; i++) {
        this.fightPuffs.push({
          angle: (i / 6) * Math.PI * 2 + 0.3,
          dist: 245 + (i % 2) * 70,
          r: 42 + (i % 3) * 14,
          phase: i * 1.1,
          cx,
          cy
        });
      }
    }

    update(dt) {
      this.speedLineTimer += dt;
      if (this.speedLineTimer >= 0.045) {
        this.speedLineTimer = 0;
        this.regenerateSpeedLines();
      }

      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.age += dt;
        ft.y += ft.vy * dt;
        ft.vy *= Math.pow(0.25, dt);
        if (ft.age >= ft.life) this.floatingTexts.splice(i, 1);
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.rot += p.vrot * dt;
        if (p.age >= p.life) this.particles.splice(i, 1);
      }

      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        c.swayPhase += c.swayFreq * dt;
        c.flipPhase += c.flipSpeed * dt;
        c.rot += c.vrot * dt;
        c.vy = Math.min(620, c.vy + 480 * dt);
        c.x += (c.vx + Math.sin(c.swayPhase) * c.swayAmp) * dt;
        c.y += c.vy * dt;
        c.vx *= Math.pow(0.45, dt);
        if (c.y > this.height + 40) {
          c.y = -30 - Math.random() * 110;
          c.x = Math.random() * this.width;
          c.vy = 260 + Math.random() * 260;
        }
      }

      for (let i = 0; i < this.fightStars.length; i++) {
        const s = this.fightStars[i];
        s.angle += s.speed * dt;
        s.phase += dt * 7.5;
      }
      for (let i = 0; i < this.fightPuffs.length; i++) {
        this.fightPuffs[i].phase += dt * 6.5;
      }
    }

    getShakeOffset() {
      if (this.shakeTime <= 0) return { x: 0, y: 0 };
      const ratio = this.shakeTime / this.shakeDuration;
      const mag = this.shakeIntensity * ratio;
      return {
        x: (Math.random() * 2 - 1) * mag,
        y: (Math.random() * 2 - 1) * mag
      };
    }

    drawSpeedLines(ctx, opacityScale = 1.0) {
      if (opacityScale <= 0.01) return;
      ctx.save();
      for (let i = 0; i < this.speedLines.length; i++) {
        const l = this.speedLines[i];
        const cos = Math.cos(l.angle);
        const sin = Math.sin(l.angle);
        const x1 = this.vx + cos * l.innerDist;
        const y1 = this.vy + sin * l.innerDist;
        const x2 = this.vx + cos * l.outerDist;
        const y2 = this.vy + sin * l.outerDist;
        const nx = -sin * l.width;
        const ny = cos * l.width;

        ctx.fillStyle = `rgba(255, 255, 255, ${(l.alpha * opacityScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2 + nx, y2 + ny);
        ctx.lineTo(x2 - nx, y2 - ny);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    drawParticles(ctx) {
      ctx.save();
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const alpha = Math.max(0, 1 - p.age / p.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.72);
        ctx.restore();
      }
      ctx.restore();
    }

    drawFloatingTexts(ctx) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < this.floatingTexts.length; i++) {
        const ft = this.floatingTexts[i];
        const progress = ft.age / ft.life;
        const popScale = progress < 0.18
          ? 0.65 + (progress / 0.18) * 0.65
          : 1.30 - Math.min(0.25, (progress - 0.18) * 0.4);
        const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ft.x, ft.y);
        ctx.scale(popScale, popScale);
        ctx.font = "900 78px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.lineJoin = "round";
        ctx.lineWidth = 14;
        ctx.strokeStyle = ft.strokeColor;
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    drawFightExtras(ctx, elapsedBossSec) {
      ctx.save();
      // Smaller impact dust puffs around the perimeter (matching Reference 5)
      for (let i = 0; i < this.fightPuffs.length; i++) {
        const pf = this.fightPuffs[i];
        const bounce = Math.sin(pf.phase) * 28;
        const px = pf.cx + Math.cos(pf.angle + elapsedBossSec * 0.5) * (pf.dist + bounce);
        const py = pf.cy + Math.sin(pf.angle + elapsedBossSec * 0.5) * (pf.dist + bounce) * 0.75;
        ctx.fillStyle = "#e2dfd7";
        ctx.strokeStyle = "#342e2c";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(px, py, pf.r * (0.85 + 0.2 * Math.cos(pf.phase)), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // Bursting yellow 5-point comic stars
      for (let i = 0; i < this.fightStars.length; i++) {
        const s = this.fightStars[i];
        const pulse = 1.0 + 0.36 * Math.sin(s.phase);
        const dist = s.dist + Math.sin(elapsedBossSec * 8 + i) * 45;
        const sx = s.cx + Math.cos(s.angle) * dist;
        const sy = s.cy + Math.sin(s.angle) * dist * 0.78;
        this._drawStar(ctx, sx, sy, s.radius * pulse, s.angle * 1.5);
      }
      ctx.restore();
    }

    _drawStar(ctx, x, y, outerR, rot) {
      const innerR = outerR * 0.45;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "#fde047";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#2b2210";
      ctx.stroke();
      ctx.restore();
    }

    drawConfetti(ctx) {
      ctx.save();
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        const flip = Math.cos(c.flipPhase);
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.scale(1, Math.abs(flip) < 0.15 ? 0.15 : flip);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  global.VFXEngine = VFXEngine;
})(window);
