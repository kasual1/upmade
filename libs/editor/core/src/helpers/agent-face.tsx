import { h } from '@stencil/core';
import { UpmadeAgentShape } from '../utils/chat/chat-box.interface';

/** The agents' body outlines in a 64×64 box (as on the website's agents), where their eyes start and their hands rest. */
export const AGENT_SHAPES: Record<UpmadeAgentShape, { d: string; eyesY: number; hands: [[number, number], [number, number]] }> = {
  squircle: {
    d: 'M52.60 31.50L52.56 37.13L52.45 39.32L52.26 40.96L52.00 42.30L51.66 43.44L51.24 44.44L50.73 45.31L50.14 46.08L49.47 46.76L48.69 47.35L47.81 47.87L46.81 48.31L45.67 48.68L44.36 48.97L42.82 49.21L40.95 49.37L38.45 49.47L32.00 49.50L25.55 49.47L23.05 49.37L21.18 49.21L19.64 48.97L18.33 48.68L17.19 48.31L16.19 47.87L15.31 47.35L14.53 46.76L13.86 46.08L13.27 45.31L12.76 44.44L12.34 43.44L12.00 42.30L11.74 40.96L11.55 39.32L11.44 37.13L11.40 31.50L11.44 25.87L11.55 23.68L11.74 22.04L12.00 20.70L12.34 19.56L12.76 18.56L13.27 17.69L13.86 16.92L14.53 16.24L15.31 15.65L16.19 15.13L17.19 14.69L18.33 14.32L19.64 14.03L21.18 13.79L23.05 13.63L25.55 13.53L32.00 13.50L38.45 13.53L40.95 13.63L42.82 13.79L44.36 14.03L45.67 14.32L46.81 14.69L47.81 15.13L48.69 15.65L49.47 16.24L50.14 16.92L50.73 17.69L51.24 18.56L51.66 19.56L52.00 20.70L52.26 22.04L52.45 23.68L52.56 25.87Z',
    eyesY: 30.5,
    hands: [
      [9.2, 43],
      [54.8, 43],
    ],
  },
  circle: {
    d: 'M32 11.6A19 19 0 0 1 32 49.6A19 19 0 0 1 32 11.6Z',
    eyesY: 30.1,
    hands: [
      [13.6, 42],
      [50.4, 42],
    ],
  },
  triangle: {
    d: 'M25.82 16.10L26.43 15.23L27.17 14.46L28.00 13.81L28.92 13.29L29.91 12.91L30.94 12.68L32.00 12.60L33.06 12.68L34.09 12.91L35.08 13.29L36.00 13.81L36.83 14.46L37.57 15.23L38.18 16.10L39.68 18.61L41.19 21.12L42.69 23.63L44.20 26.14L45.70 28.65L47.21 31.16L48.71 33.68L50.22 36.19L51.73 38.70L52.21 39.62L52.55 40.60L52.74 41.62L52.79 42.66L52.68 43.69L52.43 44.70L52.03 45.65L51.50 46.54L50.84 47.34L50.07 48.03L49.21 48.61L48.27 49.05L47.28 49.36L46.25 49.53L45.21 49.56L41.48 49.56L37.75 49.56L34.02 49.56L30.30 49.56L26.57 49.56L22.84 49.56L19.11 49.56L17.83 49.53L16.80 49.36L15.81 49.05L14.87 48.61L14.01 48.03L13.24 47.34L12.58 46.54L12.05 45.65L11.65 44.70L11.40 43.69L11.29 42.66L11.34 41.62L11.53 40.60L11.87 39.62L12.35 38.70L13.86 36.19L15.37 33.68L16.87 31.16L18.38 28.65L19.88 26.14L21.39 23.63L22.89 21.12L24.40 18.61Z',
    eyesY: 33.3,
    hands: [
      [9, 45],
      [55, 45],
    ],
  },
  bullet: {
    d: 'M12.2 30.2A19.8 19.8 0 0 1 51.8 30.2L51.8 43.2A6.4 6.4 0 0 1 45.4 49.6L18.6 49.6A6.4 6.4 0 0 1 12.2 43.2Z',
    eyesY: 31.3,
    hands: [
      [9.4, 44],
      [54.6, 44],
    ],
  },
  pill: {
    d: 'M24.7 19.4L39.3 19.4A15.1 15.1 0 0 1 39.3 49.6L24.7 49.6A15.1 15.1 0 0 1 24.7 19.4Z',
    eyesY: 32.5,
    hands: [
      [9.7, 44],
      [54.3, 44],
    ],
  },
};

/** How big the agents' round hands are and how thick they are outlined, as on the website's agents. */
const HAND_RADIUS = 4.6;
const HAND_STROKE = 2.4;

/** The colour of a face drawn as an image when its own can't be used there. */
const FALLBACK_FACE_COLOR = '#FF6AB5';

/**
 * The colour a face drawn as markup is filled with: a hex colour as it is, any other CSS colour the browser knows as
 * written, else the fallback. An image sees none of the page's custom properties, and markup must not be broken out of.
 */
function agentFaceFill(color: string): string {
  if (/^#[0-9a-f]{3,8}$/i.test(color)) {
    return color;
  }
  const value = typeof color === 'string' ? color.trim() : '';
  if (!value || /[<>"'&]|var\(|currentcolor/i.test(value)) {
    return FALLBACK_FACE_COLOR;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', value) ? value : FALLBACK_FACE_COLOR;
  }
  return /^[a-z0-9#(),.%\s/+-]+$/i.test(value) ? value : FALLBACK_FACE_COLOR;
}

/**
 * An agent's face as standalone SVG markup, e.g. for the `cursorIcon` of its cursor label (which draws it as an
 * image): its body in its colour, lit from the top, with its eyes and round hands, without cheeks, as the picker shows
 * it. The view box takes in the hands, since an image cuts off what lies outside it.
 */
export function agentFaceMarkup(shape: UpmadeAgentShape, color: string): string {
  const { d, eyesY: y, hands } = AGENT_SHAPES[shape] ?? AGENT_SHAPES.squircle;
  const fill = agentFaceFill(color);
  const hand = ([cx, cy]: [number, number]) =>
    `<circle cx="${cx}" cy="${cy}" r="${HAND_RADIUS}" fill="${fill}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${HAND_RADIUS}" fill="url(#l)" stroke="#0A0A0A" stroke-width="${HAND_STROKE}"/>`;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="2 8 60 46">' +
    '<defs><linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.3"/>' +
    '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
    `<path d="${d}" fill="${fill}"/>` +
    `<path d="${d}" fill="url(#l)" stroke="#0A0A0A" stroke-width="3.6" stroke-linejoin="round"/>` +
    `<rect x="24.55" y="${y}" width="4.3" height="6.2" rx="2.15" fill="#0A0A0A"/>` +
    `<rect x="35.15" y="${y}" width="4.3" height="6.2" rx="2.15" fill="#0A0A0A"/>` +
    `<circle cx="27.2" cy="${y + 1.7}" r="1" fill="#fff"/><circle cx="37.8" cy="${y + 1.7}" r="1" fill="#fff"/>` +
    hands.map(hand).join('') +
    '</svg>'
  );
}

/**
 * An agent's face, as on the website's agents: its body in its colour, lit from the top, with blushing cheeks (unless
 * `cheeks` is `false`) and, with `hands`, its round hands in front of it. Its eyes (`.chat-agent-eyes`) and happy eyes
 * (`.chat-agent-happy`) are both drawn, so a stylesheet can swap them, e.g. on hover, and its left hand
 * (`.chat-agent-hand-left`) can be lifted. `key` makes the gradient's id unique within its shadow root.
 */
export function renderAgentFace(shape: UpmadeAgentShape, color: string, key: string, options: { hands?: boolean; cheeks?: boolean } = {}) {
  const { d, eyesY: y, hands } = AGENT_SHAPES[shape] ?? AGENT_SHAPES.squircle;
  const { hands: withHands = false, cheeks = true } = options;
  const light = `chat-agent-light-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  return (
    <svg class="chat-agent-face" viewBox="8 8 48 46" aria-hidden="true">
      <defs>
        <linearGradient id={light} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffffff" stop-opacity="0.3" />
          <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d={d} fill={color} />
      <path d={d} fill={`url(#${light})`} stroke="#0A0A0A" stroke-width="3.6" stroke-linejoin="round" />
      {cheeks && <ellipse cx="20.6" cy={y + 9} rx="3.6" ry="2.1" fill="#FF7E9F" />}
      {cheeks && <ellipse cx="43.4" cy={y + 9} rx="3.6" ry="2.1" fill="#FF7E9F" />}
      <g class="chat-agent-eyes">
        <rect x="24.55" y={y} width="4.3" height="6.2" rx="2.15" fill="#0A0A0A" />
        <rect x="35.15" y={y} width="4.3" height="6.2" rx="2.15" fill="#0A0A0A" />
        <circle cx="27.2" cy={y + 1.7} r="1" fill="#FFFFFF" />
        <circle cx="37.8" cy={y + 1.7} r="1" fill="#FFFFFF" />
      </g>
      <path
        class="chat-agent-happy"
        d={`M23.7 ${y + 4.3}q3 -4.5 6 0M34.3 ${y + 4.3}q3 -4.5 6 0`}
        fill="none"
        stroke="#0A0A0A"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      {withHands &&
        hands.map(([cx, cy], index) => (
          <g class={{ 'chat-agent-hand': true, 'chat-agent-hand-left': index === 0 }}>
            <circle cx={cx} cy={cy} r={HAND_RADIUS} fill={color} />
            <circle cx={cx} cy={cy} r={HAND_RADIUS} fill={`url(#${light})`} stroke="#0A0A0A" stroke-width={HAND_STROKE} />
          </g>
        ))}
    </svg>
  );
}
