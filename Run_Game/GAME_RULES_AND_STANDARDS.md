# Fitness Runner (`Run_Game`) — Official Game Rules, Studio Recording & Audio Standards

This document is the **complete standalone specification and handoff guide** for **`Run_Game`**. Reading this file (together with [`README.md`](./README.md) and [`MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md`](./MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md)) in a new session provides everything required to understand existing gameplay mechanics, stage choreography, visual layout rules, studio video recording, mid-game meme pauses, win/lose visuals, synchronized male SFX/voice cues, 12-asset theme generation, and how to build additional levels (**Level 8+**).

---

## 1. Architecture & File Map

| File / Folder | Purpose |
|---|---|
| `Run_Game/index.html` | Studio shell: external creator dock (`#ext-creator-dock`), `#frame` / `#stage` canvas container, multi-step level menu (`#ov`), and video export modal (`#rec-modal`). |
| `Run_Game/styles.css` | Responsive studio styling (`--u` scale, `.studio-1080p`, `#ext-creator-dock`, `#ov`, `#rec-modal`). |
| `Run_Game/src/themes/fitness_level2.js` | Shared `BASE_ASSETS`, `STAGE_MAP` (`-3` to `+3`), `BASE_STAGE_HEIGHTS`, level configs (`fitness_level1` through `fitness_level7`), and ordered `GAME_LEVEL_LIST`. |
| `Run_Game/src/level.js` | Timeline generator (`buildLevelTimeline`, `buildLevel2Timeline`) with fast Stages 1 & 5, slower/longer Stages 2 & 3 (`>= 3.6s` Capybara, calm gates), strictly isolated inter-gate spike, `6.2s` Subscribe pause, boss charge (`0.40s`), and `1.18s` dust-cloud fight (50% shorter). |
| `Run_Game/src/engine.js` | Core `ModularRunnerEngine`: perspective projection (`16:9` and `9:16`), stage-responsive speeds, top 5 gate HUD, Stage 2 live Capybara dance, Stage 3–4 static-angle Tom & Jerry HUD dances, Pre-Stage 4 6.2s Sonic Subscribe pause (`STATES.SUBSCRIBE_PAUSE`, hiding top HUD & distant Boss), boss fight, and Win/Lose screens (Roblox Left + GTA Right + Boss/RedX below top slots on Win). |
| `Run_Game/src/vfx.js` | Speed lines, floating `+1` / `-1` indicators, sparkle/squash burst particles, boss fight stars/puffs, camera shake, and Win confetti. |
| `Run_Game/src/audio.js` | Centralized `AudioEngine` preloading all assets in `AUDIO_MANIFEST`, `1.45x` master boost + `-1.0 dB` limiter, SFX ducking/cohesion, `MediaStreamDestination` routing for recording, and synthesized fallbacks. |
| `Run_Game/src/recorder.js` | `StudioGameRecorder` + pure JS progressive MP4 remuxer (`remuxFMP4ToProgressive` with `tfdt` A/V sync padding, monotonic DTS, tail sync, `0.5s` A/V interleaving) + `160ms` stop drain and paced `1080p`/`2K` (`60 FPS`) & `4K` (`30 FPS`) export. |
| `Run_Game/src/main.js` | Bootstraps asset & audio preloading, viewport resizing (`9:16` / `16:9`), Ratio -> Level Select menu flow, WebAudio stream pre-warming, `300ms` recorder encoder warmup, `5.8s` post-game end-screen recording hold (`5800ms`), and modal controls. |
| `Run_Game/assets/images/` | Hero stages (`-3`..`+3`), Gorilla boss, green treadmill & red junk food gates, HUD mascots, icons, floor spikes, dust cloud, `stage2_capybara_sheet.png`, `stage3_tom_sheet.png`, `stage3_jerry_sheet.png`, `win_roblox_sheet.png`, and `win_gta_sheet.png`. |
| `Run_Game/assets/video/` | Green-screen-removed alpha-transparent VP9 WebM sticker (`subscribe_meme.webm`, `6.20s` at `1.60x`, `768x508`, Sonic Like + Subscribe + Bell). |
| `Run_Game/assets/audio/` | Original non-copyrighted SFX & male voice cues (`start/`, `gates/`, `hazards/`, `meme/`, `boss_fight/`, `results/`). |
| `Run_Game/MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md` | Saved reusable Master Prompt for generating all 12 individual PNG assets for any new theme. |

---

## 2. Startup Flow & Clean Recording Rules

1. **No Title / Name Screen on Recorded Canvas**:
   - Never draw `"LEVEL X"`, game title text, or `"TAP TO START"` inside `#stage`.
   - Level selection lives in the Spider-Maze-style HTML overlay (`#ov`, excluded from recorded video):
     - **Step 1 (`#step-ratio`)**: Choose **Portrait `9:16` (Shorts)** or **Landscape `16:9`** -> `Select Level`.
     - **Step 2 (`#step-levels`)**: Choose **Level 1** through **Level 7** -> clicking **Play Level** hides `#ov`, warms up the recorder (`300ms`), and starts gameplay immediately with `"Let's start!"`.
2. **External Creator Dock (`#ext-creator-dock`)**:
   - Lives outside `#frame` so UI chrome never enters recorded frames.
   - Provides resolution selector (`1080p`, `2K`, `4K`), manual `REC`/`STOP` toggle + timer, external `Sound: ON/OFF` toggle, `Levels` menu button, and `Studio View` toggle.
   - **Never draw a Sound/Mute button inside the gameplay canvas.**
3. **Auto-Recording Lifecycle (`src/main.js` & `src/recorder.js`)**:
   - **Auto-Start**: Starts automatically upon clicking a level (`1080p`: `1080x1920` / `1920x1080`, `2K`: `1440x2560` / `2560x1440`, `4K`: `2160x3840` / `3840x2160`).
   - **Post-Game Hold (`5.8s`)**: When `RESULT_WIN` or `RESULT_LOSE` triggers, recording stays active for **5.8 seconds (`scheduleAutoStop(5800)`)** so the exported MP4 captures full Roblox & GTA celebration loops / Lose Red Cross reveal and full result audio (`fallbackResultTimer` set to `5800ms` when not recording).
   - **Auto-Stop & Export Modal (`#rec-modal`)**: Automatically stops recording after `5.8s`, remuxes fMP4 into a progressive MP4 with `tfdt`-aligned A/V timestamps, and opens `#rec-modal` with preview player, **Download Video**, **Play Again**, and **Choose Level** buttons.

---

## 3. Gameplay Mechanics, Level Specs & How to Build Level 8+

1. **Core Progression & Controls**:
   - Hero starts at Stage `0` (range `-3` to `+3`, mapped via `STAGE_MAP` in `themes/fitness_level2.js`).
   - Each level has **5 gate pairs** (`GREEN` positive `+1` treadmill gate vs `RED` negative `-1` junk food gate). Reaching **Stage `+3`** before/at the finish line beats the Gorilla Boss; finishing below Stage `+3` loses.
   - Smooth responsive lane movement (`lerpAlpha`) via touch/mouse drag, left/right click/tap, `ArrowLeft`/`ArrowRight`, or `A`/`D`.
2. **Spike Hazard Rules (CRITICAL)**:
   - **Never place crowded or consecutive spikes.**
   - Level 1 has **`0` spikes** (`hazardCount: 0`).
   - Levels 2–7 have **at most `1` isolated floor spike**, placed at the midpoint `(prevGate.hitTime + nextGate.hitTime) * 0.5` inside an extended gate interval (`+0.55s` to `+0.65s` extra buffer) so the player always has plenty of reaction room.
3. **Existing Levels (`fitness_level1` .. `fitness_level7`)**:

   | Level | Title | Speed (`speedMult`) | `gateSpacingSec` | `travelDurationSec` | `firstGateHitSec` | `hazardCount` |
   |---|---|---|---|---|---|---|
   | **Level 1** | Warm-Up Fitness Run | `1.72x` | — | — | `3.10s` | `0` |
   | **Level 2** | Fit Lion vs Strong Gorilla | `1.95x` | `2.35s` | `2.15s` | `3.00s` | `1` (G2–G3) |
   | **Level 3** | Turbo Gorilla Rush | `2.20x` | `2.12s` | `1.95s` | `2.85s` | `1` (G3–G4) |
   | **Level 4** | Extreme Boss Gauntlet | `2.42x` | `2.02s` | `1.88s` | `2.75s` | `1` (G2–G3) |
   | **Level 5** | Final Gorilla Showdown | `2.60x` | `1.90s` | `1.76s` | `2.65s` | `1` (G3–G4) |
   | **Level 6** | Gorilla Apex Arena | `2.75x` | `1.82s` | `1.68s` | `2.55s` | `1` (G2–G3) |
   | **Level 7** | Gorilla Legend Sprint | `2.92x` | `1.74s` | `1.60s` | `2.48s` | `1` (G3–G4) |

4. **How to Add a New Level (e.g. Level 8) in a Future Session**:
   - Open `Run_Game/src/themes/fitness_level2.js`.
   - Add `global.GAME_THEMES.fitness_level8 = createFitnessTheme({ id: "fitness_level8", levelNum: 8, levelLabel: "LEVEL 8", levelTitle: "...", levelTag: "...", cardClass: "...", levelDesc: "...", gateSpacingSec: 1.66, travelDurationSec: 1.52, firstGateHitSec: 2.40, hazardCount: 1, speedMult: 3.10 });`
   - Append `global.GAME_THEMES.fitness_level8` to `global.GAME_LEVEL_LIST` at the bottom of `fitness_level2.js`.
   - Keep `hazardCount: 1` (never `> 1` back-to-back) and update `styles.css` badge styling if adding a new `cardClass`. That automatically wires menu cards, timeline, HUD, Subscribe pause, audio, and 4K recording!

---

## 4. Visual Layout, Mid-Game Subscribe Pause & Win/Lose Rules

1. **Enlarged Road, Gates, Top 5 Records & Mascots**:
   - **Wide Road**: `roadHalfW = 540, roadMinScale = 0.37, roadCurvePow = 1.58` (`9:16`); `roadHalfW = 790, roadMinScale = 0.27, roadCurvePow = 1.60` (`16:9`).
   - **Balanced Gates**: Gate width `proj.trackHalfW * 0.90` centered comfortably in left/right lanes (`±0.52 * trackHalfW`).
   - **Top 5 Gate Record Slots**: `slotSize = 174, slotGap = 18, slotY = 46` (`9:16`); `slotSize = 124, slotGap = 20, slotY = 28` (`16:9`), positioned clearly below top edge (`?` -> treadmill `icon_good` / junk food `icon_bad`).
   - **Enlarged Hero & Boss Mascots**: Pendulum-swinging Hero (top-left) and Boss (top-right) directly below the 5 slots (`hudMascotH = 305` at `hudMascotY = 404` in `9:16`; `275` at `252` in `16:9`).
2. **Stage-by-Stage Pacing, Animated Stickers & Pre-Stage 4 Subscribe Pause**:
   - **Faster Stages 1 & 5 + Brisk Stages 2–3**: `level.js` + `engine.js` accelerate Stage 1 (`1.30x` road speed) and Stage 5 (`1.30x` road speed), while running Stages 2 & 3 at lively `1.05x` Lion road speed (`~2.9–3.2s` Capybara stage, crisp gate approach) so gameplay feels energetic while dancing stickers stay clear.
   - **Stage 2 — Live Capybara Dance (`decisionsCompleted === 1`)**: Loops the 20-frame transparent Capybara GIF (`stage2_capybara_sheet.png`, `427x420`, `2.00s` cycle) live for `~2.9–3.2s` smaller and higher on the left (`stage2CapyX = 205, stage2CapyY = 965, stage2CapyH = 345` in `9:16`; `430, 645, 265` in `16:9`) without pausing gameplay.
   - **Stage 3 & Stage 4 (Until Subscribe) — Live Tom & Jerry HUD Dances**: Replaces the top-left Lion Hero HUD mascot with **Tom dancing** (`stage3_tom_sheet.png`, `432x382`, `20` frames, `2.00s` cycle) and the top-right Gorilla Boss HUD mascot with **Jerry dancing** (`stage3_jerry_sheet.png`, `184x250`, `12` frames, `0.80s` cycle) below the 5 `?` boxes across **both Stage 3 and Stage 4 (`decisionsCompleted === 2 || decisionsCompleted === 3 && !subscribeShown`)**, with **no pendulum rotation**.
   - **Before Stage 4 (`z >= 0.80` on Gate 4 / `slotIndex === 3`) — 6.2s Sonic Subscribe Pause (`1.60x`)**: Triggers once right **before** Gate 4 merges with the Hero (`z >= 0.80`, before collision at `0.97`). Freezes gameplay, **hides both top HUD mascots and the distant finish-line Gorilla Boss** for the duration of the promotion, plays the sped-up (`1.60x`) transparent green-keyed Sonic Like+Subscribe+Bell sticker (`subscribe_meme.webm` + `subscribe_meme.wav`) for **6.2 seconds** (`stickerX = 460, stickerY = 508, 860x569` in `9:16`; `stickerX = 380, stickerY = 392, 700x463` in `16:9`), then restores normal Lion/Gorilla mascots and the finish-line Boss and resumes cleanly.
3. **Win Screen (`_drawWinStage`, `_drawTopHUD` & `_drawResultOverlay`)**:
   - **Top HUD Mascots Hidden on Win**: Top-left Hero and top-right Boss HUD mascots are removed (`_drawTopHUD` returns after drawing the 5 top `?`/gate boxes) during `RESULT_WIN`.
   - **Defeated Boss + Red Cross Above `"YOU WIN!"`**: Defeated Gorilla Boss (`winBossX = 615, winBossY = 482, winBossH = 240` in `9:16`; `1020, 335, 175` in `16:9`) and bright **Red Cross (`✕`, `#ef4444`)** sit directly underneath the 5 top boxes and clearly **above** `"YOU WIN!"`.
   - **Headline Lowered Slightly Below Boss/Cross**: `"YOU WIN!"` sits cleanly below the Boss + Cross (`winResultY = 610` in `9:16`; `422` in `16:9`) with **no subtext underneath** and **no `"PLAY AGAIN"` button** on the canvas.
   - **Left Side — Enlarged Roblox Dancer (`win_roblox_sheet.png`)**: Loops the 29-frame transparent dancing Roblox character (`345x390` per frame on a `6x5` grid, `1.94s` loop) larger on the left (`winRobloxX = 235, winRobloxY = 1235, winRobloxH = 535` in `9:16`; `455, 850, 430` in `16:9`).
   - **Right Side — Larger & Higher GTA Squad Dance (`win_gta_sheet.png`)**: Loops the 35-frame rounded cartoon-framed GTA squad dance (`320x268` per frame on a `7x5` grid, `2.92s` sequence, mute icon cropped out) larger and positioned higher on the right (`winGtaX = 815, winGtaY = 1105, winGtaH = 415` in `9:16`; `1450, 755, 355` in `16:9`) throughout the **5.8-second** post-win hold.
   - **Center Foreground Lowered**: Buff Stage `+3` Lion lowered cleanly below both dancers (`winHeroY = 1765, winAuraY = 1465` in `9:16`; `1045, 855` in `16:9`), bouncing with golden aura and confetti.
4. **Lose Screen (`_drawLoseStage` & `_drawResultOverlay`)**:
   - **Headline Only**: Large red `"YOU LOSE!"` headline with **no subtext underneath** and **no `"PLAY AGAIN"` button** on the canvas.
   - **Characters & Red Cross**: Defeated Lion in background, enlarged victorious Gorilla Boss in foreground (`loseBossH = 650` in `9:16`; `420` in `16:9`), and the giant **Red Cross (`✕`, `#ef4444`, `#111115` outline)** over the road (`loseXSize = 315` in `9:16`; `215` in `16:9`). *Keep Lose screen unchanged.*

---

## 5. Synchronized Audio & Voice System (`Run_Game/src/audio.js`)

- **No Gameplay Background Music (`bgmEnabled = false`)**: Runs **SFX + clear voice cues only** so creators can add any background music in editing without copyright claims.
- **Loud, Clear & Slow Male Voice Pacing (`Microsoft Mark`)**: All spoken voice cues (`"Let's start!"`, `"WOW!"`, `"Shit!"`, `"You Win!"`) use a warm, clear male voice (`Microsoft Mark`, `44100 Hz` 16-bit PCM with presence EQ + compression), routed at `1.45x` master gain into a `-1.0 dB` WebAudio compressor/limiter (`AudioEngine`) + `MediaStreamDestination`.
- **Event -> Sound Mapping**:

| Gameplay Event | Audio File(s) & Behavior |
|---|---|
| **Game Start (`startGame`)** | `start/game_start.wav` — Crisp chime + clear male **"Let's start!"** voice cue (`~0.97s`). Fires once after `300ms` recorder warmup. |
| **Positive Gate (`+1`, physical collision)** | `gates/good_gate_01..03.wav` (rising pitch per consecutive streak, `gain: 0.78`) + **ONLY** `gates/good_voice_wow.wav` — slow, drawn-out, loud male **"WOW!"** (`0.67s`, `gain: 1.25`). Because Gate 4 pauses for Subscribe *before* collision (`z >= 0.80`), all gates play `+1` & **"WOW!"** cleanly without overlap. |
| **Pre-Stage 4 Subscribe Pause (`6.2s` at `1.60x`)** | `meme/subscribe_meme.wav` (`6.20s`) — Boosted audio synced frame-for-frame with the Sonic `subscribe_meme.webm` right before Gate 4 merges with Hero. |
| **Negative Gate (`-1`, physical collision)** | `gates/bad_gate_crunch.wav` + `gates/bad_voice_shit.wav` (slow, heavy male **"Shit!"**, `0.53s`, `delaySec: 0.08`) + `gates/bad_gate_womp.wav` (`delaySec: 0.14`). Resets positive pitch streak. |
| **Spike Hazard Collision** | `hazards/metallic_impact.wav` + `hazards/error_buzzer.wav` (`hazardInvulnTimer` prevents duplicate firing). |
| **Boss Collision & Dust Cloud (`1.18s`)** | `boss_fight/boss_impact.wav` -> rapid choreographed `punch_01..04.wav`, `whoosh_01..02.wav`, `fight_grunt_01..02.wav` -> `boss_fight/final_impact.wav` scaled cleanly to `1.18s`. |
| **Win Reveal (`RESULT_WIN`)** | `results/confetti_pop.wav` + `results/crowd_cheer.wav` (`gain: 0.68`) + slow, drawn-out, loud male **`results/win_voice_you_win.wav` ("You Win!", `0.97s`, `gain: 1.35`, `delaySec: 0.04`)** + `results/victory_fanfare.wav` (`delaySec: 0.35`). Plays during the `5.8s` Roblox + GTA celebration hold. |
| **Lose Reveal (`RESULT_LOSE`)** | `results/lose_buzzer.wav` + `results/sad_trombone.wav`. Plays only on Lose (no mocking laugh unless a meme character is shown). |

---

## 6. Local Launch & Verification

Serve `Run_Game/` over HTTP (required for browser `fetch()` to load audio WAVs cleanly):
```powershell
python -m http.server 8080 --directory "c:\Skills\youtube\Maze_Game\Run_Game"
```
Then open `http://127.0.0.1:8080/` in Chrome or Edge.

---

## 7. Creating New Themes (12-Asset Prompt & Theme Map)

- Use [`MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md`](./MASTER_PROMPT_GENERATE_12_GAME_ASSETS.md) whenever generating a brand-new character/boss/gate theme.
- All 12 filenames (`01_Hero_Stage_Minus3.png` .. `12_Boss_HUD_Mascot.png`) match the asset keys in [`src/themes/fitness_level2.js`](./src/themes/fitness_level2.js), letting you swap artwork or register a new theme with zero engine rewrites.
