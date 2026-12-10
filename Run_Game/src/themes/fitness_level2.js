(function (global) {
  "use strict";

  global.GAME_THEMES = global.GAME_THEMES || {};

  /**
   * Swappable Theme Configuration: Fitness Level 2 (Lion vs Gorilla)
   * Conforms strictly to Master Design Specification Sections 2, 6, 7, 8, 12, 14, 15, 19.
   */
  global.GAME_THEMES.fitness_level2 = {
    id: "fitness_level2",
    levelLabel: "LEVEL 2",
    titleTop: "FIT LION vs",
    titleBottom: "STRONG GORILLA",
    controlsHint: "CHOOSE GREEN TREADMILLS (+1) • AVOID RED JUNK FOOD & SPIKES (-1)",

    // 7-stage progression settings (Section 6 & 21)
    minStage: -3,
    maxStage: 3,
    startStage: 0,
    winStage: 3,

    // Theme visual palette (Section 4 & 17)
    bgTop: "#bcb5aa",
    bgBottom: "#9f988d",
    roadTop: "#838188",
    roadMid: "#727077",
    roadBottom: "#626067",

    // Swappable asset map
    assets: {
      stage_m3: "assets/images/01_Hero_Stage_Minus3.png",
      stage_m2: "assets/images/02_Hero_Stage_Minus2.png",
      stage_m1: "assets/images/03_Hero_Stage_Minus1.png",
      stage_0:  "assets/images/04_Hero_Stage_Zero.png",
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
      lose_x: "assets/images/vfx_blue_x.png"
    },

    stageAssetKey(stage) {
      const map = {
        "-3": "stage_m3",
        "-2": "stage_m2",
        "-1": "stage_m1",
        "0": "stage_0",
        "1": "stage_p1",
        "2": "stage_p2",
        "3": "stage_p3"
      };
      return map[String(stage)] || "stage_0";
    },

    // Hero display heights (at scale 1.0 on 1080x1920)
    stageHeights: {
      "-3": 510,
      "-2": 500,
      "-1": 495,
      "0": 495,
      "1": 505,
      "2": 520,
      "3": 545
    },

    // Feedback strings
    goodFloatText: "+1",
    badFloatText: "-1",
    hazardFloatText: "-1",
    winHeadline: "YOU WIN!",
    winSubtext: "PEAK STAGE +3 LION DEFEATED THE GORILLA!",
    loseHeadline: "YOU LOSE!",
    loseSubtextPrefix: "REACHED STAGE"
  };
})(window);
