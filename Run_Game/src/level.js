(function (global) {
  "use strict";

  /**
   * Level 2 Timeline Generator
   * Section 5: 5 gate pairs with ~2.75s spacing (clear recognition & lane switch time).
   * Section 9: Optional track hazards placed strictly BETWEEN gate pairs.
   * Section 13: Boss charge & 2.4s full-cover dust cloud fight after 5th gate selection.
   */
  const GATE_SPACING_SEC = 2.75;
  const TRAVEL_DURATION_SEC = 2.65;
  const BOSS_FIGHT_START = 15.20;
  const BOSS_CHARGE_SEC = 0.40;
  const DUST_CLOUD_SEC = 2.35;
  const RESULT_START = BOSS_FIGHT_START + BOSS_CHARGE_SEC + DUST_CLOUD_SEC; // 17.95s

  function buildLevel2Timeline(playIndex = 0) {
    const randomize = playIndex > 0;
    const pick = (def) => (randomize ? (Math.random() < 0.5 ? "left" : "right") : def);

    // Canonical alternating Level 2 layout on first play:
    // G1: Good Left / Bad Right
    // G2: Bad Left / Good Right
    // Hazard 1 (between G2 & G3): Right lane -> dodge Left after G2
    // G3: Good Left / Bad Right
    // G4: Bad Left / Good Right
    // Hazard 2 (between G4 & G5): Right lane -> dodge Left after G4
    // G5: Good Left / Bad Right
    const g1Good = pick("left");
    const g2Good = randomize ? (g1Good === "left" ? "right" : "left") : "right";
    const h1Lane = randomize ? g2Good : "right";
    const g3Good = randomize ? (h1Lane === "left" ? "right" : "left") : "left";
    const g4Good = randomize ? (g3Good === "left" ? "right" : "left") : "right";
    const h2Lane = randomize ? g4Good : "right";
    const g5Good = randomize ? (h2Lane === "left" ? "right" : "left") : "left";

    const gateHitTimes = [
      3.60,
      3.60 + GATE_SPACING_SEC * 1, // 6.35
      3.60 + GATE_SPACING_SEC * 2, // 9.10
      3.60 + GATE_SPACING_SEC * 3, // 11.85
      3.60 + GATE_SPACING_SEC * 4  // 14.60
    ];

    const items = [
      {
        id: "gate1",
        type: "gate_pair",
        slotIndex: 0,
        spawnTime: gateHitTimes[0] - TRAVEL_DURATION_SEC,
        hitTime: gateHitTimes[0],
        goodSide: g1Good,
        triggered: false
      },
      {
        id: "gate2",
        type: "gate_pair",
        slotIndex: 1,
        spawnTime: gateHitTimes[1] - TRAVEL_DURATION_SEC,
        hitTime: gateHitTimes[1],
        goodSide: g2Good,
        triggered: false
      },
      {
        id: "hazard1",
        type: "hazard",
        spawnTime: 7.72 - 2.45,
        hitTime: 7.72,
        lane: h1Lane,
        triggered: false
      },
      {
        id: "gate3",
        type: "gate_pair",
        slotIndex: 2,
        spawnTime: gateHitTimes[2] - TRAVEL_DURATION_SEC,
        hitTime: gateHitTimes[2],
        goodSide: g3Good,
        triggered: false
      },
      {
        id: "gate4",
        type: "gate_pair",
        slotIndex: 3,
        spawnTime: gateHitTimes[3] - TRAVEL_DURATION_SEC,
        hitTime: gateHitTimes[3],
        goodSide: g4Good,
        triggered: false
      },
      {
        id: "hazard2",
        type: "hazard",
        spawnTime: 13.22 - 2.45,
        hitTime: 13.22,
        lane: h2Lane,
        triggered: false
      },
      {
        id: "gate5",
        type: "gate_pair",
        slotIndex: 4,
        spawnTime: gateHitTimes[4] - TRAVEL_DURATION_SEC,
        hitTime: gateHitTimes[4],
        goodSide: g5Good,
        triggered: false
      }
    ];

    return {
      bossFightStart: BOSS_FIGHT_START,
      bossChargeDuration: BOSS_CHARGE_SEC,
      dustCloudDuration: DUST_CLOUD_SEC,
      resultStart: RESULT_START,
      items
    };
  }

  global.buildLevel2Timeline = buildLevel2Timeline;
})(window);
