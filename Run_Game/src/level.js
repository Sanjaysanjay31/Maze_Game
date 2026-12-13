(function (global) {
  "use strict";

  const BOSS_CHARGE_SEC = 0.40;
  const DUST_CLOUD_SEC = 1.18;

  /**
   * Builds a fair, deterministic-first-play timeline for any runner level.
   * Faster Stages 1 & 5, longer/slower Stages 2 & 3 so dancing stickers shine,
   * single isolated inter-gate spike, and compact 1.18s boss dust fight.
   */
  function buildLevelTimeline(levelCfg, playIndex = 0) {
    const cfg = levelCfg || {};
    const spacing = cfg.gateSpacingSec || 2.75;
    const travel = cfg.travelDurationSec || 2.65;
    const firstHit = cfg.firstGateHitSec || 3.60;
    const hazardCount = Number.isFinite(cfg.hazardCount) ? cfg.hazardCount : 2;
    const lvlNum = cfg.levelNum || 2;
    const forceRandom = lvlNum >= 3;
    const randomize = forceRandom || playIndex > 0;
    const pick = (def) => (randomize ? (Math.random() < 0.5 ? "left" : "right") : def);

    const g1Good = pick("left");
    const g2Good = lvlNum >= 4 ? pick("right") : (randomize ? (g1Good === "left" ? "right" : "left") : "right");
    const h1Lane = randomize ? g2Good : "right";
    const g3Good = lvlNum >= 4 ? pick("left") : (randomize ? (h1Lane === "left" ? "right" : "left") : "left");
    const g4Good = lvlNum >= 4 ? pick("right") : (randomize ? (g3Good === "left" ? "right" : "left") : "right");
    const h2Lane = randomize ? g4Good : "right";
    const g5Good = lvlNum >= 4 ? pick("left") : (randomize ? (h2Lane === "left" ? "right" : "left") : "left");

    const gateGoods = [g1Good, g2Good, g3Good, g4Good, g5Good];
    const items = [];

    // Single isolated spike interval with extra clear breathing room so spikes never crowd gates
    const hasSingleSpike = hazardCount >= 1;
    const spikePairIdx = lvlNum === 2 || lvlNum === 4 || lvlNum === 6 ? 1 : 2;
    const spikeExtraGap = hasSingleSpike ? 0.65 : 0;

    // Stage 1 (fast), Stage 2 (~2.9-3.2s Capybara), Stage 3 (brisk Tom & Jerry), Stage 4 (T&J -> Sonic), Stage 5 (fast finish)
    const stageDeltas = [
      Math.max(1.60, firstHit * 0.65),
      Math.max(2.90, spacing * 1.32),
      Math.max(2.55, spacing * 1.18) + (spikePairIdx === 1 ? 0.55 : 0),
      Math.max(1.95, spacing * 0.95) + (spikePairIdx === 2 ? 0.55 : 0),
      Math.max(1.35, spacing * 0.70)
    ];
    const stageTravels = [
      Math.max(1.20, travel * 0.70),
      Math.max(2.25, travel * 1.08),
      Math.max(2.05, travel * 0.98),
      Math.max(1.75, travel * 0.88),
      Math.max(1.18, travel * 0.66)
    ];

    let runningHit = 0;
    for (let i = 0; i < 5; i++) {
      runningHit += stageDeltas[i];
      items.push({
        id: `gate${i + 1}`,
        type: "gate_pair",
        slotIndex: i,
        spawnTime: runningHit - stageTravels[i],
        hitTime: runningHit,
        goodSide: gateGoods[i],
        triggered: false
      });
    }

    if (hasSingleSpike) {
      const prevGate = items[spikePairIdx];
      const nextGate = items[spikePairIdx + 1];
      const midTime = (prevGate.hitTime + nextGate.hitTime) * 0.5;
      const hazardTravel = Math.max(1.55, (nextGate.hitTime - prevGate.hitTime) * 0.62);
      items.push({
        id: "hazard1",
        type: "hazard",
        spawnTime: midTime - hazardTravel,
        hitTime: midTime,
        lane: gateGoods[spikePairIdx],
        triggered: false
      });
    }

    const bossFightStart = runningHit + 0.42;
    const resultStart = bossFightStart + BOSS_CHARGE_SEC + DUST_CLOUD_SEC;

    return {
      bossFightStart,
      bossChargeDuration: BOSS_CHARGE_SEC,
      dustCloudDuration: DUST_CLOUD_SEC,
      resultStart,
      subscribeStickerDuration: 6.2,
      items
    };
  }

  function buildLevel2Timeline(playIndex = 0) {
    const lvl2 = global.GAME_THEMES && global.GAME_THEMES.fitness_level2;
    return buildLevelTimeline(lvl2, playIndex);
  }

  global.buildLevelTimeline = buildLevelTimeline;
  global.buildLevel2Timeline = buildLevel2Timeline;
})(window);
