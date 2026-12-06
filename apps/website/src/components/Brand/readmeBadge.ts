import type { AgentAnimation, Key, Vec } from "../Agents";
import { logoWave } from "./logoWave";

/**
 * The README badge's loop (logo.svg at the repo root, which scripts/generate-icons.mjs bakes into CSS keyframes): the
 * logo agent waves hello as the navbar's agent does (logoWave: the left hand up beside the body, three waves with
 * happy eyes), then idles: a blink, a look to the left, a double glance up and to the right with the body leaning into
 * each, as if pointing something out with a look, and a double blink. It breathes all the while. Every loop opens with
 * the wave. Positions are for the squircle (the logo's agent).
 */

/** the idle beats start once the wave is done */
const AFTER = logoWave.duration;
/** four breaths of 2400 ms (idle's pace), so the breathing joins up across the loop */
const DURATION = 9600;
const BREATH = 2400;
const DEPTH = 0.012;
/** how far each glance up and to the right goes (about half the way to the still logo's gaze, LOOK in generate-icons) */
const REACH = 1.9;
/** how far the body tips into each of those glances, in degrees about the feet */
const LEAN = 2.5;

/** A glance: darts out to `to` in 150 ms, holds there, and eases back to the middle in 180 ms. */
const glance = (at: number, to: Vec, hold: number): Key<Vec>[] => [
  [at, [0, 0]],
  [at + 150, to, "out"],
  [at + 150 + hold, to],
  [at + 330 + hold, [0, 0]],
];

/** The body tipping into a glance: over the same 150 ms out, `hold` and 180 ms back. */
const tip = (at: number, hold: number): Key<number>[] => [
  [at, 0],
  [at + 150, LEAN],
  [at + 150 + hold, LEAN],
  [at + 330 + hold, 0],
];

/**
 * Breathing as a squash track, at idle's pace and depth: `body.breathe` fits two breaths in a loop, which would slow
 * them down in a loop this long. Peaks and troughs, eased in and out, follow the sine closely.
 */
const breathing: Key<Vec>[] = Array.from({ length: (2 * DURATION) / BREATH + 1 }, (_, n) => [
  (n * BREATH) / 2,
  [1, n % 2 ? 1 - DEPTH : 1 + DEPTH],
]);

const DOUBLE = AFTER + 2900;
const SECOND = DOUBLE + 150 + 220 + 180 + 120;

export const readmeBadge: AgentAnimation = {
  duration: DURATION,
  rest: 0,
  body: {
    squash: breathing,
    lean: [...tip(DOUBLE, 220), ...tip(SECOND, 220)],
  },
  eyes: {
    look: [...glance(AFTER + 1300, [-1.4, 0.2], 750), ...glance(DOUBLE, [REACH, -REACH], 220), ...glance(SECOND, [REACH, -REACH], 220)],
    blinks: [AFTER + 700, AFTER + 5400, AFTER + 5600],
    happy: logoWave.eyes?.happy,
  },
  hands: { L: { path: logoWave.hands?.L?.path } },
};
