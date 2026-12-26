// Generates static/img/social-card.png (1200x630), the site's default share image (themeConfig.image): what Slack, X,
// LinkedIn and the like show for a link to any page without an image of its own. Run from apps/website:
//
//   npm run social-card:generate
//
// The /agentic page's headline next to the whole pink agent, waving and smiling, selected like an object on the canvas.
// The agent comes from the agents' tokens and the type is the site's Inter, so it matches the site. Rendered with
// Playwright's Chromium; CHROMIUM_PATH points it at another Chromium.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { COLOURS, INK, SHAPES, STROKE } from "../src/components/Agents/tokens.ts";

const OUT = fileURLToPath(new URL("../static/img/social-card.png", import.meta.url));
const [WIDTH, HEIGHT] = [1200, 630];
const MARGIN = 72;
const BLUE = "#4a7dff"; // --lp-hand

const [LIGHT, BASE] = COLOURS.pink;
const { d: OUTLINE, hands: HANDS } = SHAPES.squircle;
const HAND_R = 4.6;
const WAVE = [4.5, 23]; // the raised left hand, as in Brand/logoWave.ts
const LOOK = [-2.2, -1.2]; // the gaze: towards the headline

// the drawing's extent, outlines included
const x0 = WAVE[0] - HAND_R - STROKE.hand / 2, x1 = HANDS.R[0] + HAND_R + STROKE.hand / 2;
const y0 = 13.5 - STROKE.body / 2, y1 = SHAPES.squircle.feet[1] + STROKE.body / 2;

const hand = ([x, y]) =>
  `<circle cx="${x}" cy="${y}" r="${HAND_R}" fill="url(#pink)" stroke="${INK}" stroke-width="${STROKE.hand}"/>`;
// the agents' smile, as in Agents/props/toolCycle/Face.tsx: happy arcs for eyes and blushing cheeks, no mouth
const cheek = (x) => `<ellipse cx="${x}" cy="38.6" rx="2.4" ry="1.35" fill="#FF3D7F" opacity=".38"/>`;
const smile =
  cheek(22.6) +
  cheek(41.4) +
  `<path d="M24.3 35.2Q26.7 31.6 29.1 35.2M34.9 35.2Q37.3 31.6 39.7 35.2" fill="none" stroke="${INK}" stroke-width="2.1" stroke-linecap="round"/>`;
const agent = `<svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">
  <defs><linearGradient id="pink" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${LIGHT}"/><stop offset=".65" stop-color="${BASE}"/></linearGradient></defs>
  <path d="${OUTLINE}" fill="url(#pink)" stroke="${INK}" stroke-width="${STROKE.body}" stroke-linejoin="round"/>
  <g transform="translate(${LOOK})">${smile}</g>${hand(WAVE)}${hand(HANDS.R)}</svg>`;

const inter = readFileSync(
  createRequire(import.meta.url).resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"),
).toString("base64");

const html = `<!doctype html><style>
  @font-face { font-family: Inter; src: url(data:font/woff2;base64,${inter}); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body {
    position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; color: ${INK}; font-family: Inter;
    background: linear-gradient(#e9f5ff, #cdebff); /* --lp-grad-display */
  }
  .copy { position: absolute; inset: 0 auto 0 ${MARGIN}px; display: flex; flex-direction: column; justify-content: center; }
  .word { font-size: 38px; font-weight: 500; letter-spacing: -.04em; }
  .word b { font-weight: 650; }
  h1 { margin: 26px 0 28px; font-size: 76px; font-weight: 700; line-height: 1.04; letter-spacing: -.045em; white-space: nowrap; }
  p { font-size: 31px; line-height: 1.4; color: #3f3f3b; }
  .selection { position: absolute; right: ${MARGIN}px; top: 50%; transform: translateY(-50%); width: 440px; padding: 26px; border: 3px solid ${BLUE}; }
  .selection svg { display: block; width: 100%; }
  .selection i { position: absolute; width: 20px; height: 20px; border: 3px solid ${BLUE}; border-radius: 6px; background: #fff; translate: -50% -50%; }
</style>
<div class="copy">
  <div class="word"><b>upmade</b>.io</div>
  <h1>Agentic Canvas<br>Development Kit</h1>
  <p>For React, Vue and Angular.<br>Open source.</p>
</div>
<div class="selection">${agent}${["0,0", "100%,0", "0,100%", "100%,100%"]
  .map((at) => at.split(","))
  .map(([left, top]) => `<i style="left:${left};top:${top}"></i>`)
  .join("")}</div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: OUT });
} finally {
  await browser.close();
}
console.log(`Wrote ${OUT}`);
