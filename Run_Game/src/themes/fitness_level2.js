(function (global) {
  "use strict";

  global.GAME_THEMES = global.GAME_THEMES || {};

  const BASE_ASSETS = {
    stage_m3: "assets/images/01_Hero_Stage_Minus3.png",
    stage_m2: "assets/images/02_Hero_Stage_Minus2.png",
    stage_m1: "assets/images/03_Hero_Stage_Minus1.png",
    stage_0: "assets/images/04_Hero_Stage_Zero.png",
    stage_p1: "assets/images/05_Hero_Stage_Plus1.png",
    stage_p2: "assets/images/06_Hero_Stage_Plus2.png",
    stage_p3: "assets/images/07_Hero_Stage_Plus3.png",
    boss: "assets/images/08_Main_Boss.png",
    gate_good: "assets/images/09_Good_Gate.png",
    gate_bad: "assets/images/10_Bad_Gate.png",
    hero_mascot: "assets/images/11_Hero_HUD_Mascot.png",
    boss_mascot: "assets/images/12_Boss_HUD_Mascot.png",
    icon_good: "assets/images/icon_good.png",
    icon_bad: "assets/images/icon_bad.png",
    icon_question: "assets/images/icon_question.png",
    hazard: "assets/images/hazard_spikes.png",
    dust_cloud: "assets/images/vfx_dust_cloud.png",
    lose_x: "assets/images/vfx_blue_x.png",
    win_roblox_sheet: "assets/images/win_roblox_sheet.png",
    win_gta_sheet: "assets/images/win_gta_sheet.png",
    stage2_capybara_sheet: "assets/images/stage2_capybara_sheet.png",
    stage3_tom_sheet: "assets/images/stage3_tom_sheet.png",
    stage3_jerry_sheet: "assets/images/stage3_jerry_sheet.png"
  };

  const STAGE_MAP = {
    "-3": "stage_m3",
    "-2": "stage_m2",
    "-1": "stage_m1",
    "0": "stage_0",
    "1": "stage_p1",
    "2": "stage_p2",
    "3": "stage_p3"
  };

  const BASE_STAGE_HEIGHTS = {
    "-3": 510,
    "-2": 500,
    "-1": 495,
    "0": 495,
    "1": 505,
    "2": 520,
    "3": 545
  };

  function createFitnessTheme(overrides) {
    return Object.assign(
      {
        minStage: -3,
        maxStage: 3,
        startStage: 0,
        winStage: 3,
        bgTop: "#bcb5aa",
        bgBottom: "#9f988d",
        roadTop: "#838188",
        roadMid: "#727077",
        roadBottom: "#626067",
        assets: BASE_ASSETS,
        stageAssetKey(stage) {
          return STAGE_MAP[String(stage)] || "stage_0";
        },
        stageHeights: BASE_STAGE_HEIGHTS,
        goodFloatText: "+1",
        badFloatText: "-1",
        hazardFloatText: "-1",
        winHeadline: "YOU WIN!",
        loseHeadline: "YOU LOSE!"
      },
      overrides
    );
  }

  global.GAME_THEMES.fitness_level1 = createFitnessTheme({
    id: "fitness_level1",
    levelNum: 1,
    levelLabel: "LEVEL 1",
    levelTitle: "Warm-Up Fitness Run",
    levelTag: "Starter",
    cardClass: "",
    levelDesc: "Starter fitness run! Pick green treadmills across 5 clean gates and reach Stage +3 to beat the Gorilla.",
    gateSpacingSec: 2.45,
    travelDurationSec: 2.25,
    firstGateHitSec: 3.10,
    hazardCount: 0,
    speedMult: 1.72
  });

  global.GAME_THEMES.fitness_level2 = createFitnessTheme({
    id: "fitness_level2",
    levelNum: 2,
    levelLabel: "LEVEL 2",
    levelTitle: "Fit Lion vs Strong Gorilla",
    levelTag: "Classic Gauntlet",
    cardClass: "coop",
    levelDesc: "5 green treadmill vs junk food gates with 1 well-spaced floor spike trap. Reach Stage +3 to crush the Gorilla!",
    gateSpacingSec: 2.35,
    travelDurationSec: 2.15,
    firstGateHitSec: 3.00,
    hazardCount: 1,
    speedMult: 1.95
  });

  global.GAME_THEMES.fitness_level3 = createFitnessTheme({
    id: "fitness_level3",
    levelNum: 3,
    levelLabel: "LEVEL 3",
    levelTitle: "Turbo Gorilla Rush",
    levelTag: "Pro Challenge",
    cardClass: "boss",
    levelDesc: "Faster runner pace! 5 randomized gates and 1 mid-track spike hazard guarding the Gorilla finish line.",
    gateSpacingSec: 2.12,
    travelDurationSec: 1.95,
    firstGateHitSec: 2.85,
    hazardCount: 1,
    speedMult: 2.20
  });

  global.GAME_THEMES.fitness_level4 = createFitnessTheme({
    id: "fitness_level4",
    levelNum: 4,
    levelLabel: "LEVEL 4",
    levelTitle: "Extreme Boss Gauntlet",
    levelTag: "Extreme",
    cardClass: "extreme",
    levelDesc: "High-speed challenge with 5 randomized gates and 1 cleanly isolated mid-track spike trap.",
    gateSpacingSec: 2.02,
    travelDurationSec: 1.88,
    firstGateHitSec: 2.75,
    hazardCount: 1,
    speedMult: 2.42
  });

  global.GAME_THEMES.fitness_level5 = createFitnessTheme({
    id: "fitness_level5",
    levelNum: 5,
    levelLabel: "LEVEL 5",
    levelTitle: "Final Gorilla Showdown",
    levelTag: "Finale",
    cardClass: "finale",
    levelDesc: "Fast showdown! 5 randomized gates and 1 widely spaced spike trap guarding the Gorilla clash.",
    gateSpacingSec: 1.90,
    travelDurationSec: 1.76,
    firstGateHitSec: 2.65,
    hazardCount: 1,
    speedMult: 2.60
  });

  global.GAME_THEMES.fitness_level6 = createFitnessTheme({
    id: "fitness_level6",
    levelNum: 6,
    levelLabel: "LEVEL 6",
    levelTitle: "Gorilla Apex Arena",
    levelTag: "Apex",
    cardClass: "apex",
    levelDesc: "High-speed challenge! 5 randomized gates and 1 isolated mid-track spike trap before the Boss.",
    gateSpacingSec: 1.82,
    travelDurationSec: 1.68,
    firstGateHitSec: 2.55,
    hazardCount: 1,
    speedMult: 2.75
  });

  global.GAME_THEMES.fitness_level7 = createFitnessTheme({
    id: "fitness_level7",
    levelNum: 7,
    levelLabel: "LEVEL 7",
    levelTitle: "Gorilla Legend Sprint",
    levelTag: "Legend",
    cardClass: "legend",
    levelDesc: "Legendary overdrive! Peak runner velocity, 5 randomized gates, and 1 clean mid-track spike trap.",
    gateSpacingSec: 1.74,
    travelDurationSec: 1.60,
    firstGateHitSec: 2.48,
    hazardCount: 1,
    speedMult: 2.92
  });

  global.GAME_LEVEL_LIST = [
    global.GAME_THEMES.fitness_level1,
    global.GAME_THEMES.fitness_level2,
    global.GAME_THEMES.fitness_level3,
    global.GAME_THEMES.fitness_level4,
    global.GAME_THEMES.fitness_level5,
    global.GAME_THEMES.fitness_level6,
    global.GAME_THEMES.fitness_level7
  ];
})(window);
