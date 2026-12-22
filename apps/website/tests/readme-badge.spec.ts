import { describe, expect, it } from "vitest";
import { poseAt, validate } from "../src/components/Agents/timeline";
import { SHAPES } from "../src/components/Agents/tokens";
import { logoWave } from "../src/components/Brand/logoWave";
import { readmeBadge } from "../src/components/Brand/readmeBadge";

// The README badge's loop (logo.svg at the repo root, baked by scripts/generate-icons.mjs).
describe("the README badge's loop", () => {
  const D = readmeBadge.duration;
  const REST = SHAPES.squircle.hands.L;

  it("has valid data", () => {
    expect(validate(readmeBadge)).toEqual([]);
  });

  it("starts and ends at rest, so the loop joins up", () => {
    const start = poseAt(readmeBadge, 0), end = poseAt(readmeBadge, D - 0.001);
    for (const pose of [start, end]) {
      expect(pose.body.lean).toBeCloseTo(0);
      expect(pose.eyes.look[0]).toBeCloseTo(0);
      expect(pose.eyes.look[1]).toBeCloseTo(0);
      expect(pose.eyes.open).toBe(1);
      expect(pose.eyes.happy).toBe(false);
      expect(pose.hands.L.at[0]).toBeCloseTo(REST[0]);
      expect(pose.hands.L.at[1]).toBeCloseTo(REST[1]);
    }
    expect(end.body.scale[1]).toBeCloseTo(start.body.scale[1], 4);
  });

  it("opens with the navbar agent's wave, then keeps its hand down and its eyes open", () => {
    for (let t = 0; t < logoWave.duration; t += 10) {
      const badge = poseAt(readmeBadge, t), wave = poseAt(logoWave, t);
      expect(badge.hands.L.at).toEqual(wave.hands.L.at);
      expect(badge.eyes.happy).toBe(wave.eyes.happy);
    }
    expect(poseAt(readmeBadge, 700).hands.L.at[1]).toBeLessThan(REST[1] - 15); // the hand is up, waving
    for (let t = logoWave.duration; t < D; t += 10) {
      const pose = poseAt(readmeBadge, t);
      expect(pose.hands.L.at).toEqual(REST);
      expect(pose.eyes.happy).toBe(false);
    }
  });

  it("glances up and to the right twice, leaning into each glance, and once to the left", () => {
    const runs = { upRight: 0, left: 0 };
    let was = { upRight: false, left: false };
    for (let t = 0; t < D; t += 10) {
      const { eyes, body } = poseAt(readmeBadge, t);
      const now = { upRight: eyes.look[0] > 1.5 && eyes.look[1] < -1.5, left: eyes.look[0] < -1 };
      if (now.upRight) expect(body.lean).toBeGreaterThan(1.5);
      if (now.left) expect(body.lean).toBe(0);
      if (now.upRight && !was.upRight) runs.upRight++;
      if (now.left && !was.left) runs.left++;
      was = now;
    }
    expect(runs).toEqual({ upRight: 2, left: 1 });
  });

  it("breathes at the idle animation's pace: a breath every 2.4 s, 1.2% deep", () => {
    for (let t = 0; t <= D; t += 2400) {
      expect(poseAt(readmeBadge, t % D).body.scale[1]).toBeCloseTo(1.012, 5);
      expect(poseAt(readmeBadge, (t + 1200) % D).body.scale[1]).toBeCloseTo(0.988, 5);
    }
  });
});
