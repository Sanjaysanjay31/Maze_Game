(function (global) {
  "use strict";

  const TOTAL_LEVEL_DURATION = 20.0;
  const BOSS_FIGHT_START = 15.5;
  const RESULT_START = 18.0;

  /**
   * Generates the deterministic 20-second level timeline for play 1,
   * and optionally randomizes left/right gate sides on subsequent replays
   * while preserving exact 20s pacing and keeping spike paths 100% fair.
   */
  function buildLevelTimeline(playIndex = 0) {
    const randomize = playIndex > 0;
    const pickSide = (defaultSide) => {
      if (!randomize) return defaultSide;
      return Math.random() < 0.5 ? "left" : "right";
    };

    // Exact 20-second timeline:
    // 00:00.0 - 00:01.5 : Launch (clear track)
    // 00:01.5 - 00:04.0 : Gate Pair 1 (Left: Green / Right: Red)
    // 00:04.0 - 00:06.5 : Gate Pair 2 (Left: Red / Right: Green)
    // 00:06.5 - 00:08.0 : Spike Hazard 1 (Left Lane)
    // 00:08.0 - 00:10.5 : Gate Pair 3 (Left: Green / Right: Red)
    // 00:10.5 - 00:12.5 : Gate Pair 4 (Left: Red / Right: Green)
    // 00:12.5 - 00:13.8 : Spike Hazard 2 (Left Lane)
    // 00:13.8 - 00:15.5 : Gate Pair 5 (Left: Green / Right: Red)
    // 00:15.5 - 00:18.0 : Boss Fight
    // 00:18.0 - 00:20.0 : Result Screen

    const g1Red = pickSide("right");
    const g2Red = randomize ? (g1Red === "left" ? "right" : "left") : "left";
    // Place Spike 1 on the same lane as Gate 2's Red gate (never blocking the only path to Gate 3's Red gate!)
    const spike1Lane = randomize ? g2Red : "left";
    const g3Red = randomize ? (spike1Lane === "left" ? "right" : "left") : "right";
    const g4Red = randomize ? (g3Red === "left" ? "right" : "left") : "left";
    const spike2Lane = randomize ? g4Red : "left";
    const g5Red = randomize ? (spike2Lane === "left" ? "right" : "left") : "right";

    const items = [
      {
        id: "gate1",
        type: "gate_pair",
        slotIndex: 0,
        spawnTime: 1.25,
        hitTime: 3.65,
        redSide: g1Red,
        triggered: false
      },
      {
        id: "gate2",
        type: "gate_pair",
        slotIndex: 1,
        spawnTime: 3.70,
        hitTime: 6.10,
        redSide: g2Red,
        triggered: false
      },
      {
        id: "spike1",
        type: "spikes",
        spawnTime: 5.55,
        hitTime: 7.75,
        lane: spike1Lane,
        triggered: false
      },
      {
        id: "gate3",
        type: "gate_pair",
        slotIndex: 2,
        spawnTime: 7.80,
        hitTime: 10.20,
        redSide: g3Red,
        triggered: false
      },
      {
        id: "gate4",
        type: "gate_pair",
        slotIndex: 3,
        spawnTime: 10.05,
        hitTime: 12.25,
        redSide: g4Red,
        triggered: false
      },
      {
        id: "spike2",
        type: "spikes",
        spawnTime: 11.55,
        hitTime: 13.65,
        lane: spike2Lane,
        triggered: false
      },
      {
        id: "gate5",
        type: "gate_pair",
        slotIndex: 4,
        spawnTime: 13.15,
        hitTime: 15.25,
        redSide: g5Red,
        triggered: false
      }
    ];

    return {
      totalDuration: TOTAL_LEVEL_DURATION,
      bossFightStart: BOSS_FIGHT_START,
      resultStart: RESULT_START,
      items
    };
  }

  global.LEVEL_CONSTANTS = {
    TOTAL_LEVEL_DURATION,
    BOSS_FIGHT_START,
    RESULT_START
  };
  global.buildLevelTimeline = buildLevelTimeline;
})(window);
