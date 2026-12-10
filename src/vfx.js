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

      this.shakeTime = 0;
      this.shakeDuration = 0.3;
      this.shakeIntensity = 0;
    }

    reset() {
      this.floatingTexts.length = 0;
      this.particles.length = 0;
      this.confetti.length = 0;
      this.fightStars.length = 0;
      this.shakeTime = 0;
      this.shakeIntensity = 0;
      this.speedLineTimer = 0;
      this.regenerateSpeedLines();
    }

    regenerateSpeedLines() {
      const count = 22; // 16-24 radial speed lines strictly around outer edges
      this.speedLines = [];
      for (let i = 0; i < count; i++) {
        // Aim around left/right/diagonal outer borders (avoid vertical track cone down center)
        const onLeft = i % 2 === 0;
        const spread = ((Math.floor(i / 2) / (count / 2)) - 0.35) * 1.45; // -0.50 .. +0.95 rad
        const baseAngle = onLeft ? (Math.PI - spread) : spread;
        const cos = Math.cos(baseAngle);
        const sin = Math.sin(baseAngle);
        // Compute distance so line starts near the outer 22% border of the 720x1280 canvas
        const horizDist = Math.abs(cos) > 0.15 ? 255 / Math.abs(cos) : 700;
        const innerDist = Math.max(330, horizDist + Math.random() * 110);
        const outerDist = innerDist + 240 + Math.random() * 200;
        const width = 4.0 + Math.random() * 6.0;
        const alpha = 0.42 + Math.random() * 0.40;
        // Skip lines starting above top HUD (y < 235)
        if (this.vy + sin * innerDist < 235) {
          this.speedLines.push({ angle: onLeft ? Math.PI - 0.12 : 0.12, innerDist: 280, outerDist: 520, width, alpha });
        } else {
          this.speedLines.push({ angle: baseAngle, innerDist, outerDist, width, alpha });
        }
      }
    }

    triggerShake(durationSec = 0.3, intensityPx = 12) {
      this.shakeDuration = Math.max(0.01, durationSec);
      this.shakeTime = durationSec;
      this.shakeIntensity = intensityPx;
    }

    spawnFloatingText(text, x, y, color = "#22c55e", strokeColor = "#0f172a") {
      this.floatingTexts.push({
        text,
        x,
        y,
        vy: -135,
        age: 0,
        life: 0.95,
        color,
        strokeColor
      });
    }

    spawnBurst(x, y, colors, count = 18) {
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const speed = 150 + Math.random() * 340;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 80,
          size: 6 + Math.random() * 9,
          color: colors[i % colors.length],
          age: 0,
          life: 0.45 + Math.random() * 0.3,
          gravity: 680,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 12
        });
      }
    }

    spawnWinConfetti(count = 135) {
      this.confetti = [];
      const palette = [
        "#fde047", "#ef4444", "#22c55e", "#38bdf8",
        "#f472b6", "#a855f7", "#fb923c", "#ffffff"
      ];
      for (let i = 0; i < count; i++) {
        const fromTop = i < count * 0.78;
        this.confetti.push({
          x: fromTop ? Math.random() * this.width : this.width * 0.5 + (Math.random() - 0.5) * 220,
          y: fromTop ? -20 - Math.random() * 480 : 620 + (Math.random() - 0.5) * 160,
          vx: fromTop ? (Math.random() - 0.5) * 90 : (Math.random() - 0.5) * 460,
          vy: fromTop ? 180 + Math.random() * 240 : -360 - Math.random() * 340,
          w: 10 + Math.random() * 10,
          h: 6 + Math.random() * 7,
          color: palette[i % palette.length],
          swayPhase: Math.random() * Math.PI * 2,
          swayFreq: 2.5 + Math.random() * 3.5,
          swayAmp: 35 + Math.random() * 55,
          flipPhase: Math.random() * Math.PI * 2,
          flipSpeed: 6 + Math.random() * 8,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 6
        });
      }
    }

    initBossFightStars(cx, cy) {
      this.fightStars = [];
      for (let i = 0; i < 8; i++) {
        this.fightStars.push({
          angle: (i / 8) * Math.PI * 2,
          dist: 65 + (i % 3) * 45,
          speed: (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 3) * 0.9),
          radius: 16 + (i % 3) * 6,
          phase: i * 0.9,
          cx,
          cy
        });
      }
    }

    update(dt, speedIntensity = 1.0) {
      // Flicker anime speed lines every 2-3 frames (~0.042s)
      this.speedLineTimer += dt;
      if (this.speedLineTimer >= 0.042) {
        this.speedLineTimer = 0;
        this.regenerateSpeedLines();
      }
      this.speedIntensity = speedIntensity;

      // Camera shake
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dt);
      }

      // Floating texts
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.age += dt;
        ft.y += ft.vy * dt;
        ft.vy *= Math.pow(0.25, dt);
        if (ft.age >= ft.life) {
          this.floatingTexts.splice(i, 1);
        }
      }

      // Burst particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.rot += p.vrot * dt;
        if (p.age >= p.life) {
          this.particles.splice(i, 1);
        }
      }

      // Confetti rain
      for (let i = 0; i < this.confetti.length; i++) {
        const c = this.confetti[i];
        c.swayPhase += c.swayFreq * dt;
        c.flipPhase += c.flipSpeed * dt;
        c.rot += c.vrot * dt;
        c.vy = Math.min(420, c.vy + 340 * dt);
        c.x += (c.vx + Math.sin(c.swayPhase) * c.swayAmp) * dt;
        c.y += c.vy * dt;
        c.vx *= Math.pow(0.45, dt);
        if (c.y > this.height + 30) {
          c.y = -20 - Math.random() * 80;
          c.x = Math.random() * this.width;
          c.vy = 180 + Math.random() * 190;
        }
      }

      // Boss fight spinning stars
      for (let i = 0; i < this.fightStars.length; i++) {
        const s = this.fightStars[i];
        s.angle += s.speed * dt;
        s.phase += dt * 7.5;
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

        // Draw pointed tapered anime speed wedge along outer border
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
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.7);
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
          ? 0.6 + (progress / 0.18) * 0.65
          : 1.25 - Math.min(0.25, (progress - 0.18) * 0.4);
        const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ft.x, ft.y);
        ctx.scale(popScale, popScale);
        ctx.font = "900 44px 'Trebuchet MS', 'Segoe UI', sans-serif";
        ctx.lineJoin = "round";
        ctx.lineWidth = 9;
        ctx.strokeStyle = ft.strokeColor;
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    drawFightStars(ctx, elapsedBossSec) {
      ctx.save();
      for (let i = 0; i < this.fightStars.length; i++) {
        const s = this.fightStars[i];
        const pulse = 1.0 + 0.38 * Math.sin(s.phase);
        const dist = s.dist + Math.sin(elapsedBossSec * 9 + i) * 32;
        const sx = s.cx + Math.cos(s.angle) * dist;
        const sy = s.cy + Math.sin(s.angle) * dist * 0.78;
        this._drawComicStar(ctx, sx, sy, s.radius * pulse, s.angle * 1.6);
      }
      ctx.restore();
    }

    _drawComicStar(ctx, x, y, outerR, rot) {
      const innerR = outerR * 0.46;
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
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#b45309";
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
