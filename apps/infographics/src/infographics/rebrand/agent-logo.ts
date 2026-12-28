import { UPMADE_LOGO_BODY, UPMADE_LOGO_VIEWBOX } from './logos';

/**
 * The Upmade logo as a live agent, as in the website's navbar: it breathes, and says hello by waving its left hand three
 * times with happy eyes. The drawing and the timings are those of the website (apps/website/src/components):
 * `Agents/Agent.tsx`, `Agents/animations/idle.ts` and `Brand/logoWave.ts`. Copy them again if the logo changes.
 */

const INK = '#0A0A0A';
const FILL = 'url(#rebrand-upmade-logo-pink)';
const HANDS = { left: [9.2, 43], right: [54.8, 43] } as const;

const hand = (part: string, [x, y]: readonly [number, number]) =>
  `<g data-part="${part}"><circle cx="${x}" cy="${y}" r="4.6" fill="${FILL}" stroke="${INK}" stroke-width="2.4"/></g>`;

// The left hand reaches out of the viewBox while it waves.
const AGENT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${UPMADE_LOGO_VIEWBOX}" width="100%" height="100%" role="img" aria-label="Upmade" style="display:block;overflow:visible">
  <defs><linearGradient id="rebrand-upmade-logo-pink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8bc5"/><stop offset=".65" stop-color="#FF6AB5"/></linearGradient></defs>
  <g data-part="body">
    <path d="${UPMADE_LOGO_BODY}" fill="${FILL}" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>
    <g data-part="eyes">
      <rect x="24.55" y="30.5" width="4.3" height="6.2" rx="2.15" fill="${INK}"/><rect x="35.15" y="30.5" width="4.3" height="6.2" rx="2.15" fill="${INK}"/>
      <circle cx="27.2" cy="32.2" r="1" fill="#FFFFFF"/><circle cx="37.8" cy="32.2" r="1" fill="#FFFFFF"/>
    </g>
    <path data-part="happy" opacity="0" d="M23.7 34.8q3 -4.5 6 0M34.3 34.8q3 -4.5 6 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    ${hand('left-hand', HANDS.left)}${hand('right-hand', HANDS.right)}
  </g>
</svg>`;

/** Half a breath: it breathes out and in again in 2.4 seconds. */
const BREATH = 1200;
const BREATH_DEPTH = 0.012;

/** How long the wave takes, until the hand is down again. */
export const WAVE_DURATION = 1300;

/** When the eyes are happy during the wave. */
const HAPPY = [450, 1100] as const;

/** When it blinks, counted from the start of the wave. */
const BLINK = 2150;

const EASE_IN_OUT = 'cubic-bezier(0.333, 0, 0.667, 1)';
const EASE_OUT = 'cubic-bezier(0.333, 0.667, 0.667, 1)';

/** Where the left hand is during the wave: up beside the body, then out and in three times, and down again. */
const UP_OUT = [4.5, 24.5] as const;
const UP_IN = [8.5, 21.5] as const;
const WAVE = [
  [0, HANDS.left],
  [200, HANDS.left],
  [400, UP_OUT],
  [510, UP_IN],
  [620, UP_OUT],
  [730, UP_IN],
  [840, UP_OUT],
  [950, UP_IN],
  [1050, UP_OUT],
  [WAVE_DURATION, HANDS.left],
] as const;

export interface AgentLogo {
  element: HTMLElement;
  /** Waves once after `delay` milliseconds, and blinks a little later. */
  wave(delay: number): void;
}

/** Creates the logo. It breathes right away. */
export function createAgentLogo(): AgentLogo {
  const element = document.createElement('div');
  element.style.width = '100%';
  element.style.height = '100%';
  element.innerHTML = AGENT_SVG;
  const part = (name: string) => element.querySelector<SVGGraphicsElement>(`[data-part="${name}"]`)!;

  // About a point, since the origin of an SVG transform is that of the whole drawing.
  const scaleY = (scale: number, y: number) => `translate(0px, ${y}px) scale(1, ${scale}) translate(0px, ${-y}px)`;
  const FEET = 49.5;
  const EYES = 33.6;

  part('body').animate(
    { transform: [scaleY(1 - BREATH_DEPTH, FEET), scaleY(1 + BREATH_DEPTH, FEET)] },
    { duration: BREATH, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' },
  );

  return {
    element,
    wave(delay) {
      part('left-hand').animate(
        WAVE.map(([time, [x, y]]) => ({
          offset: time / WAVE_DURATION,
          transform: `translate(${x - HANDS.left[0]}px, ${y - HANDS.left[1]}px)`,
          // The easing towards the next position. Raising the hand starts fast.
          easing: time === 200 ? EASE_OUT : EASE_IN_OUT,
        })),
        { duration: WAVE_DURATION, delay },
      );
      const [start, end] = HAPPY;
      const smile = { duration: end - start, delay: delay + start };
      part('eyes').animate({ opacity: [0, 0] }, smile);
      part('happy').animate({ opacity: [1, 1] }, smile);
      part('eyes').animate(
        { transform: [scaleY(1, EYES), scaleY(0.1, EYES), scaleY(1, EYES)] },
        { duration: 90, delay: delay + BLINK - 45 },
      );
    },
  };
}
