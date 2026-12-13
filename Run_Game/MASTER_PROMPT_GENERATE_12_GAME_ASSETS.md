# MASTER PROMPT — GENERATE 12 GAME ASSETS

Act as a professional game character designer, 2D/3D cartoon artist, and game asset generation specialist.

I am creating a modular 9:16 hyper-casual two-lane runner game. I need exactly 12 individual visual assets for one game theme.

## 1. ANALYZE MY REFERENCES

I may attach reference images containing characters, transformations, gate objects, gameplay screenshots, or artwork.

First, carefully analyze all attached images.

Identify:
- Main hero character.
- Opponent/boss character.
- Game theme.
- Character art style.
- Positive/good choice item.
- Negative/bad choice item.
- Character progression concept.
- Colors, facial features, body proportions, clothing, and accessories.

Use the supplied references as the primary visual guidance.

Preserve the recognizable character identities and visual style across all generated assets.

If I provide written character descriptions or theme details, use them together with the images.

If no reference images are attached, use the character and theme descriptions I provide.

Do not assume that every game must be about fitness, money, or body transformation. Adapt the progression system to the actual theme.

## 2. GENERATE EXACTLY 12 INDIVIDUAL ASSETS

### HERO CHARACTER — 7 TRANSFORMATION STAGES

Generate seven different full-body images of the SAME hero character.

1. Stage -3: Lowest possible progression.
2. Stage -2: Very low progression.
3. Stage -1: Below-normal progression.
4. Stage 0: Normal/default character.
5. Stage +1: First positive upgrade.
6. Stage +2: Advanced positive upgrade.
7. Stage +3: Maximum/ultimate progression.

Each stage must show a clearly recognizable progression difference.

IMPORTANT CHARACTER CONSISTENCY:
- All seven images must represent exactly the same character.
- Preserve the same face, species, eyes, colors, markings, and identity.
- Change only the theme-related progression characteristics.
- Make every stage visually distinct.
- Stage -3 must be the weakest/lowest condition.
- Stage +3 must be the strongest/highest condition.
- Do not make all transformations unnecessarily muscular.
- Adapt the progression to the theme.

Keep the character in the same basic pose, facing direction, camera perspective, framing, and approximate scale so the game can instantly swap the images during gameplay.

### BOSS CHARACTER — 1 IMAGE

8. Generate one complete full-body image of the boss character.

Requirements:
- Preserve the boss design from the references.
- Powerful, memorable appearance.
- Clearly different from the hero.
- Full body visible.
- Suitable for the finish-line encounter and final victory scene.
- Consistent with the game's art style.

### GATE ASSETS — 2 IMAGES

9. GOOD GATE:
- Green glowing/translucent gate panel.
- One large, clear positive item icon.
- Use the theme-specific positive item.
- Clean, recognizable composition.

10. BAD GATE:
- Red glowing/translucent gate panel.
- One large, clear negative item icon.
- Use the theme-specific negative item.
- Same dimensions, perspective, panel design, and art style as the good gate.

Green must always represent a positive choice. Red must always represent a negative choice.

Do not reverse these meanings.

### HUD SWINGING MASCOTS — 2 IMAGES

11. HERO HUD MASCOT:
- One separate compact image of the same hero.
- Recognizable face and character identity.
- Complete, visually balanced mascot.
- Suitable for a small position at the top-left of the game screen.

12. BOSS HUD MASCOT:
- One separate compact image of the same boss.
- Recognizable face and character identity.
- Complete, visually balanced mascot.
- Suitable for a small position at the top-right of the game screen.

These are static images. The game engine will continuously rotate them between -45 degrees and +45 degrees and back like pendulums.

Do not generate separate rotated versions. One image per mascot is sufficient.

## 3. VISUAL AND TECHNICAL REQUIREMENTS

Apply the same art style consistently to all 12 assets.

- High-quality cartoon/game artwork.
- Clean outlines and details.
- Clear character silhouettes.
- Consistent lighting and rendering.
- Full-body character visibility.
- Transparent backgrounds for character assets.
- Clean isolated gate assets with transparent surroundings.
- High-resolution PNG-style output.
- No unnecessary scenery.
- No text, labels, random letters, numbers, or watermarks.
- No additional characters.
- No social-media interface.
- No complete gameplay screenshots.

The seven hero images must have matching framing and proportions.

The boss and boss mascot must have matching character identity.

The hero and hero mascot must have matching character identity.

## 4. OUTPUT REQUIREMENTS

Generate exactly 12 individual assets with these filenames:

01_Hero_Stage_Minus3.png
02_Hero_Stage_Minus2.png
03_Hero_Stage_Minus1.png
04_Hero_Stage_Zero.png
05_Hero_Stage_Plus1.png
06_Hero_Stage_Plus2.png
07_Hero_Stage_Plus3.png
08_Main_Boss.png
09_Good_Gate.png
10_Bad_Gate.png
11_Hero_HUD_Mascot.png
12_Boss_HUD_Mascot.png

IMPORTANT:
- Do not combine all assets into one collage or sprite sheet.
- Do not omit any of the 12 assets.
- Do not generate duplicate stages.
- Each asset must be independently usable in game development.
- Maintain strict visual consistency.

The final result must be a complete, reusable asset pack for my modular hyper-casual runner game.

---

## Integration Note for `Run_Game`
All 12 generated filenames above map 1:1 to `BASE_ASSETS` in [`src/themes/fitness_level2.js`](./src/themes/fitness_level2.js) inside `Run_Game/assets/images/` (alongside `icon_good.png`, `icon_bad.png`, `icon_question.png`, `hazard_spikes.png`, and `vfx_dust_cloud.png`). See [`GAME_RULES_AND_STANDARDS.md`](./GAME_RULES_AND_STANDARDS.md) for all gameplay and level rules.
