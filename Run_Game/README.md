# Fitness Runner (`Run_Game`) — Total Gameplay Summary

Hyper-casual two-lane perspective runner featuring 7 levels (`1080p` / `2K` / `4K` studio MP4 recording), synchronized male SFX/voice cues, stage-by-stage animated stickers, and dramatic boss-fight Win & Lose reveals.

---

## Quick Start

Serve `Run_Game/` over HTTP (required so browser `fetch()` loads audio/video assets cleanly):

```powershell
python -m http.server 8080 --directory "c:\Skills\youtube\Maze_Game\Run_Game"
```

Open `http://127.0.0.1:8080/` in Chrome or Edge.

---

## Total Gameplay Flow (Start to Finish)

1. **Menu & Studio Recording Setup (`index.html`, `#ov`, `#ext-creator-dock`)**:
   - No title splash screen, mute icon, or replay UI ever appears inside the recorded canvas.
   - Choose **Portrait (`9:16` Shorts)** or **Landscape (`16:9`)**, select **Resolution (`1080p`, `2K`, or `4K`)** in the external creator dock, and pick **Level 1–7**.
   - Clicking **Play Level** hides the menu, warms up the MP4 recorder (`300ms`), and launches into the run with a crisp chime + clear male **"Let's start!"** voice cue (`~0.97s`).

2. **Controls & Core Objective**:
   - Steer left/right smoothly via mouse/touch drag, tap/click left or right, `ArrowLeft`/`ArrowRight`, or `A`/`D` (`M` toggles audio in the external dock).
   - Pick **Green Treadmill Gates (`+1`)** to level up Hero stages (`0` -> `+3`) and avoid **Red Junk Food Gates (`-1`)** and the single isolated **Floor Spike (`-1`)**. Reach **Stage `+3`** by the finish line to defeat the Gorilla Boss.

3. **Stage-by-Stage Choreography Across the 5 Gates**:
   - **Stage 1 (Start -> Gate 1)**: High-speed launch (`1.30x` road pace) with swinging Lion (top-left) and Gorilla Boss (top-right) mascots underneath the 5 top `?` boxes.
   - **Stage 2 (After Gate 1 -> Gate 2)**: Brisk `1.05x` Lion pace (`~2.9–3.2s` duration); an animated transparent **Capybara (`stage2_capybara_sheet.png`)** dances live on the upper-left side of the track without pausing gameplay.
   - **Stage 3 & Stage 4 Pre-Promotion (After Gate 2 -> Sonic Pause)**: Swaps the swinging Hero & Boss HUD mascots below the 5 top boxes to **Tom dancing** (left, `stage3_tom_sheet.png`) and **Jerry dancing** (right, `stage3_jerry_sheet.png`) with **zero rotation** while the runner keeps moving at `1.05x`–`1.10x`.
   - **Pre-Stage 4 Subscribe Pause (`z >= 0.80` right before Gate 4 merges)**: Pauses gameplay cleanly before any Gate 4 collision/SFX fires, hides top HUD mascots and the distant finish-line Gorilla Boss, plays the sped-up (`1.60x`, `6.20s`) green-screen-removed **Sonic Like + Subscribe + Bell (`subscribe_meme.webm` + `subscribe_meme.wav`)** promotion on the left, then restores Lion/Gorilla mascots and Boss and resumes seamlessly into Gate 4 collision.
   - **Stage 5 (After Gate 4 -> Finish Line)**: Accelerates back to `1.30x` high-speed sprint into the finish line.

4. **Boss Clash & Dust-Cloud Battle (`1.18s`)**:
   - The Gorilla Boss charges forward (`0.40s`) and collides with the Hero inside an energetic **`1.18s` Dust-Cloud battle** synced with rapid punches, whooshes, grunts, screen shake, and a final heavy knockout impact.

5. **Win & Lose Reveals (`5.8s` Auto-Record Hold)**:
   - **Win (`stage >= +3`)**: Hides the top swinging HUD mascots, places the **defeated Gorilla Boss + Red Cross (`✕`)** directly below the 5 top gate boxes and above the **`"YOU WIN!"`** headline, loops **Roblox Dancer (`win_roblox_sheet.png`)** on the left and **GTA Squad Dance (`win_gta_sheet.png`)** on the right, while the golden-aura **Buff Lion Hero (`+3`)** bounces in the lower center under falling confetti, synced with confetti pop, crowd cheer, slow loud male **"You Win!"**, and victory fanfare.
   - **Lose (`stage < +3`)**: Shows defeated Hero in the background, victorious **Gorilla Boss** in the foreground, giant **Red Cross (`✕`)**, and **`"YOU LOSE!"`** headline synced with heavy buzzer + sad trombone.
   - Recording stops automatically **`5.8s`** after Win/Lose (`scheduleAutoStop(5800)`), remuxes A/V-synced progressive MP4, and opens the preview/Download modal.

---

## Levels (1 to 7)

| Level | Title | Base Speed (`speedMult`) | Gates | Floor Spikes |
|---|---|---|---|---|
| **Level 1** | Warm-Up Fitness Run | `1.72x` | 5 | `0` (clean intro) |
| **Level 2** | Fit Lion vs Strong Gorilla | `1.95x` | 5 | `1` (isolated between G2 & G3) |
| **Level 3** | Turbo Gorilla Rush | `2.20x` | 5 (randomized) | `1` (isolated between G3 & G4) |
| **Level 4** | Extreme Boss Gauntlet | `2.42x` | 5 (randomized) | `1` (isolated between G2 & G3) |
| **Level 5** | Final Gorilla Showdown | `2.60x` | 5 (randomized) | `1` (isolated between G3 & G4) |
| **Level 6** | Gorilla Apex Arena | `2.75x` | 5 (randomized) | `1` (isolated between G2 & G3) |
| **Level 7** | Gorilla Legend Sprint | `2.92x` | 5 (randomized) | `1` (isolated between G3 & G4) |

---

## Audio Cues Summary (Male Voice `Microsoft Mark`, No BGM)

- **Start**: Crisp chime + clear male **"Let's start!"** (`0.97s`).
- **Green Gate (`+1`)**: Rising chime + slow, drawn-out, loud male **"WOW!"** (`0.67s`).
- **Red Gate (`-1`)**: Crunch + slow, heavy male **"Shit!"** (`0.53s`) + womp drop.
- **Floor Spike (`-1`)**: Metallic impact + error buzzer.
- **Pre-Stage 4 Subscribe Pause**: Sped-up `1.60x` Sonic promotion SFX (`6.20s`).
- **Boss Fight (`1.18s`)**: Collision thud + rapid punches/whooshes/grunts + final smash.
- **Win / Lose**: Slow loud male **"You Win!"** (`0.97s`) + confetti/cheer/fanfare on Win; heavy buzzer + sad trombone on Lose.

---

## Key Project Docs
- [`GAME_RULES_AND_STANDARDS.md`](./GAME_RULES_AND_STANDARDS.md) — Complete engineering spec, exact portrait/landscape layout coordinates, MP4 pipeline details, and guide for adding **Level 8+**.
- [`MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md`](./MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md) — Reusable 12-asset generation prompt script for creating new game themes.
