import {
  UpmadeIframeObject,
  formatAgentToolResult,
  type HTMLUpmadeEditorElement,
  type UpmadeChatTool,
  type UpmadeIframeContent,
  type UpmadeScriptedToolCall,
} from '@upmade/react-editor';
import { wait, type Box } from './stage';
import { WIDGET_CSS } from './widget-style';

/**
 * The recorder widget of the agentic canvas infographics, and the app tools that agents work with it. A model gets such
 * tools next to the canvas tools: here one saves a take in the recorder, and one lets a recording run.
 */

/** Size of the recorder widget without takes. It grows with each take it lists, see `recorderBox`. */
export const RECORDER_SIZE = { width: 360, height: 132 };

/** The buttons an agent presses with `interact_with_element`. */
const RECORD_BUTTON = '.record';
const LAST_STAR_BUTTON = 'li:last-child .star';

/** Room between the recorder's deck and the takes below it, and between the takes. */
const TAKES_GAP = 12;
const TAKE_GAP = 8;
const TAKE_HEIGHT = 52;

export interface Take {
  name: string;
  duration: string;
}

/** The state of the recorder's page: the takes it lists, oldest first. */
interface RecorderState extends Record<string, unknown> {
  takes?: (Take & { isFavorite?: boolean })[];
}

/** The recorder at `box` once it lists `takes` takes below its deck. */
export function recorderBox(box: Box, takes: number): Box {
  const list = takes > 0 ? TAKES_GAP + takes * TAKE_HEIGHT + (takes - 1) * TAKE_GAP : 0;
  return { ...box, height: RECORDER_SIZE.height + list };
}

/**
 * Bar heights of the recorded take, from 0 to 1: a few overlapping phrases with some grain, so it reads like a real
 * recording rather than a regular pattern. Deterministic, so every recording of the scene is the same.
 */
const WAVE_LEVELS = Array.from({ length: 64 }, (_, i) => {
  const t = i / 63;
  const phrases = 0.55 + 0.45 * Math.sin(t * Math.PI * 3.2 + 0.4) * Math.sin(t * Math.PI * 1.3 + 0.9);
  const grain = 0.5 + 0.5 * Math.sin(i * 2.71 + Math.sin(i * 1.37) * 3);
  const fade = Math.min(1, t * 6, (1 - t) * 8);
  return Math.max(0.08, Math.min(1, (0.25 + 0.75 * phrases * (0.55 + 0.45 * grain)) * fade));
});

/**
 * The recorder widget. It works by itself: its button starts a recording and stops it again. Below the deck it lists the
 * takes of its state (`RecorderState`), each with a star that marks it as a favorite. Only the last one is marked as new.
 */
export const RECORDER: UpmadeIframeContent = {
  html: `<main>
  <header>
    <strong>Full Control</strong>
    <span class="time"><i></i><em class="clock">00:00</em></span>
  </header>
  <div class="deck">
    <button type="button" class="key record" aria-label="Record"><span></span></button>
    <div class="wave"><div class="strip"></div></div>
  </div>
</main>
<ul></ul>
<template><li>
  <span class="key play" aria-hidden="true"></span>
  <span class="name"><strong></strong><span class="badge">New</span></span>
  <span class="duration"></span>
  <button type="button" class="star" aria-label="Favorite" aria-pressed="false"><svg viewBox="0 0 16 16" aria-hidden="true">
    <circle class="ring" cx="8" cy="8" r="16"/>
    <path d="M8.35 1.64L9.76 5.41Q9.9 5.78 10.3 5.8L14.32 5.98Q15.32 6.02 14.54 6.64L11.39 9.15Q11.08 9.4 11.18 9.78L12.26 13.67Q12.53 14.63 11.69 14.08L8.33 11.85Q8 11.63 7.67 11.85L4.31 14.08Q3.47 14.63 3.74 13.67L4.82 9.78Q4.92 9.4 4.61 9.15L1.46 6.64Q0.68 6.02 1.68 5.98L5.7 5.8Q6.1 5.78 6.24 5.41L7.65 1.64Q8 0.7 8.35 1.64Z"/>
  </svg></button>
</li></template>`,
  css: `${WIDGET_CSS}body { overflow: hidden; }
main { display: flex; flex-direction: column; height: ${RECORDER_SIZE.height}px; background: linear-gradient(#ffffff 40%, #ffe3f1); }
header { display: flex; align-items: center; justify-content: space-between; padding: 8px 9px 8px 18px;
  border-bottom: 2.5px solid #0a0a0a; }
strong { font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
.time { display: flex; align-items: center; gap: 7px; padding: 3px 11px; border-radius: 999px; background: #f4f4f5;
  font-size: 13px; font-weight: 650; font-variant-numeric: tabular-nums; }
.time i { width: 8px; height: 8px; border-radius: 50%; background: #c9c9c4; }
.live .time i { background: #ef4444; animation: blink 1.2s ease-in-out infinite; }
.deck { flex: 1; display: flex; align-items: center; gap: 14px; padding: 0 18px 0 14px; }
.record { width: 48px; height: 48px; border-radius: 50%; transform-origin: 50% 100%; }
.record span { width: 18px; height: 18px; border-radius: 9px; background: #ef4444;
  transition: border-radius 0.25s ease, width 0.25s ease, height 0.25s ease; }
.live .record span { width: 15px; height: 15px; border-radius: 4px; }
.wave { position: relative; flex: 1; height: 44px; overflow: hidden;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 14%); mask-image: linear-gradient(to right, transparent, #000 14%); }
/* A strip anchored at the right edge: the script appends one bar per sample and slides the strip left smoothly. */
.strip { position: absolute; top: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 3px; will-change: transform; }
.strip b { flex: none; width: 3px; height: 3px; border-radius: 1.5px; background: #0a0a0a; transform-origin: center;
  transition: height 0.35s ease, transform 0.14s ease-out; }
.strip b.new { transform: scaleY(0.2); }
.clock { font-style: normal; }
.record.pressed { animation: press 0.32s cubic-bezier(0.3, 1.6, 0.5, 1); }
@keyframes press { 30% { transform: scale(1.04, 0.88); } }
@keyframes blink { 50% { opacity: 0.3; } }
ul { display: grid; gap: ${TAKE_GAP}px; margin: ${TAKES_GAP}px 0 0; padding: 0; list-style: none; }
li { box-sizing: border-box; display: flex; align-items: center; gap: 12px; height: ${TAKE_HEIGHT}px; padding: 0 16px 0 9px;
  border: 3px solid #0a0a0a; border-radius: 22px; background: linear-gradient(#ffffff, #fafaf8); }
li.added { animation: added 0.4s cubic-bezier(0.2, 0.8, 0.3, 1) backwards; }
@keyframes added { from { opacity: 0; transform: translateY(-10px) scale(0.97); } }
.play { width: 30px; height: 30px; border-radius: 50%; background: linear-gradient(#ff8bc5, #ff6ab5 65%); }
.play::after { content: ''; margin-left: 2px; border-left: 9px solid #0a0a0a; border-top: 5.5px solid transparent;
  border-bottom: 5.5px solid transparent; }
.name { flex: 1; display: flex; align-items: center; gap: 8px; }
.badge { padding: 1px 8px; border-radius: 999px; background: #d7eeff; font-size: 11.5px; font-weight: 700; }
.badge[hidden] { display: none; }
.duration { color: #5c5c5c; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
/* The star dips under the click, springs up while it turns yellow, and a thin ring ripples out from it. */
.star { display: block; width: 24px; height: 24px; padding: 0; border: 0; background: none; color: #ffffff; }
.star.favorite { color: #ffd60a; }
.star svg { display: block; width: 24px; height: 24px; overflow: visible; }
.star path { fill: currentColor; stroke: #0a0a0a; stroke-width: 1.6; stroke-linejoin: round; transform-origin: 8px 8.3px; }
.star .ring { fill: none; stroke: #ffd60a; stroke-width: 0; opacity: 0; transform-origin: 8px 8px; }
.star.pop path { animation: star-pop 520ms; }
.star.pop .ring { animation: star-ring 560ms cubic-bezier(0.25, 0.6, 0.35, 1) 40ms; }
@keyframes star-pop {
  0% { transform: scale(1); fill: #ffffff; animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  14% { transform: scale(0.84); fill: #ffd60a; animation-timing-function: cubic-bezier(0.2, 0.6, 0.35, 1); }
  42% { transform: scale(1.14); animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1); }
  68% { transform: scale(0.97); animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1); }
  100% { transform: scale(1); fill: #ffd60a; }
}
@keyframes star-ring {
  0% { transform: scale(0.5); stroke-width: 3.2; opacity: 0; }
  12% { opacity: 0.32; }
  100% { transform: scale(1); stroke-width: 0; opacity: 0; }
}
@media (prefers-reduced-motion: reduce) { .star.pop path, .star.pop .ring, li.added { animation: none; } }`,
  // Idle until the button is clicked; the timer then counts the take, and the next click stops it.
  // While recording, the strip scrolls left at a steady speed, synced to the display, and every 6 px a new bar with a
  // fixed height grows in at the right edge, like in a voice memo app. Stopping lets the bars settle to a flat line.
  script: `const LEVELS = ${JSON.stringify(WAVE_LEVELS.map(level => Math.round(level * 100) / 100))};
const PITCH = 6;
const SPEED = 90;
const main = document.querySelector('main');
const clock = document.querySelector('.clock');
const button = document.querySelector('.record');
const wave = document.querySelector('.wave');
const strip = document.querySelector('.strip');
const capacity = Math.ceil(wave.clientWidth / PITCH) + 2;
const bar = height => {
  const element = document.createElement('b');
  element.style.height = height + 'px';
  return element;
};
for (let i = 0; i < capacity; i++) strip.appendChild(bar(3));

let recording = false;
let started = 0;
let offset = 0;
let sample = 0;
let last = null;

const addSample = () => {
  const level = LEVELS[Math.min(sample, LEVELS.length - 1)] * (0.82 + 0.18 * Math.sin(sample * 1.9));
  sample++;
  const element = bar(Math.max(3, Math.round(level * wave.clientHeight)));
  element.classList.add('new');
  strip.appendChild(element);
  requestAnimationFrame(() => element.classList.remove('new'));
  while (strip.children.length > capacity) strip.firstElementChild.remove();
};

const tick = now => {
  const elapsed = last === null ? 0 : Math.min(now - last, 100);
  last = now;
  if (recording) {
    offset += SPEED * elapsed / 1000;
    while (offset >= PITCH) {
      offset -= PITCH;
      addSample();
    }
    strip.style.transform = 'translateX(' + (-offset).toFixed(2) + 'px)';
    const seconds = Math.floor((now - started) / 1000);
    clock.textContent = '00:' + String(seconds).padStart(2, '0');
  }
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

const setRecording = next => {
  main.classList.toggle('live', next);
  button.setAttribute('aria-label', next ? 'Stop recording' : 'Record');
  clock.textContent = '00:00';
  if (next && !recording) {
    started = performance.now();
    sample = 0;
  }
  if (!next) {
    for (const element of strip.children) element.style.height = '3px';
  }
  recording = next;
};

button.addEventListener('click', () => {
  button.classList.remove('pressed');
  void button.offsetWidth;
  button.classList.add('pressed');
  setRecording(!recording);
});

const list = document.querySelector('ul');
const template = document.querySelector('template');
const takes = () => (upmade.state && upmade.state.takes) || [];
const addRow = () => {
  const row = template.content.firstElementChild.cloneNode(true);
  const star = row.querySelector('.star');
  star.addEventListener('click', () => {
    const index = [...list.children].indexOf(row);
    const isFavorite = !takes()[index].isFavorite;
    star.classList.toggle('pop', isFavorite);
    upmade.setState({ ...upmade.state, takes: takes().map((take, i) => (i === index ? { ...take, isFavorite } : take)) });
    render();
  });
  list.appendChild(row);
  return row;
};
const render = () => {
  while (list.children.length > takes().length) list.lastElementChild.remove();
  takes().forEach((take, index) => {
    const row = list.children[index] || addRow();
    const star = row.querySelector('.star');
    row.querySelector('strong').textContent = take.name;
    row.querySelector('.duration').textContent = take.duration;
    row.querySelector('.badge').hidden = index < takes().length - 1;
    star.classList.toggle('favorite', !!take.isFavorite);
    star.setAttribute('aria-pressed', String(!!take.isFavorite));
  });
};
render();
globalThis.addEventListener('upmadestatechange', () => {
  const known = list.children.length;
  render();
  [...list.children].slice(known).forEach(row => row.classList.add('added'));
});`,
};

/** `create_iframe` input for the recorder widget. Position and size come first, so its placeholder shows right away. */
export function recorderInput(box: Box): Record<string, unknown> {
  return { name: 'Recorder', ...box, ...RECORDER };
}

/** The calls that record a take: start it, let it run for `seconds`, stop it, save it. */
export function recordTake(recorderId: string, take: Take, seconds: number): UpmadeScriptedToolCall[] {
  const pressRecord = {
    tool: 'interact_with_element',
    input: { target: { objectId: recorderId, selector: RECORD_BUTTON }, interaction: { type: 'click' } },
  };
  return [pressRecord, waitFor(seconds), pressRecord, { tool: 'save_take', input: { recorderId, ...take } }];
}

/** The call that lets time pass. */
export function waitFor(seconds: number): UpmadeScriptedToolCall {
  return { tool: 'wait', input: { seconds } };
}

/** The call that clicks the star of the last take. */
export function starLastTake(recorderId: string): UpmadeScriptedToolCall {
  return {
    tool: 'interact_with_element',
    input: { target: { objectId: recorderId, selector: LAST_STAR_BUTTON }, interaction: { type: 'click' } },
  };
}

/** App tools of a chat session whose agent records takes with a recorder in the editor. */
export function createRecorderTools(getEditor: () => HTMLUpmadeEditorElement | null): UpmadeChatTool[] {
  return [
    {
      name: 'save_take',
      description: 'Saves the take that was just recorded, in the list of the recorder.',
      inputSchema: {
        type: 'object',
        properties: {
          recorderId: { type: 'string', description: 'The ID of the recorder.' },
          name: { type: 'string', description: 'e.g. "Take 1"' },
          duration: { type: 'string', description: 'e.g. "0:39"' },
        },
        required: ['recorderId', 'name', 'duration'],
      },
      run: async input => {
        const { recorderId, name, duration } = input as Take & { recorderId: string };
        const recorder = await getEditor()?.getObjectById(recorderId);
        if (!(recorder instanceof UpmadeIframeObject)) {
          return formatAgentToolResult({ completed: false, reason: 'invalid-target', objectIds: [recorderId] });
        }
        const state = recorder.state as RecorderState;
        const takes = [...(state.takes ?? []), { name, duration }];
        // The page lists the take, so it belongs to the widget, which grows to show it. `setState` saves both.
        recorder.height = recorderBox({ x: 0, y: 0, ...RECORDER_SIZE }, takes.length).height;
        recorder.setState({ ...state, takes });
        return formatAgentToolResult({ completed: true, objectIds: [recorderId] });
      },
    },
    {
      name: 'wait',
      description: 'Lets time pass, e.g. while a recording runs.',
      inputSchema: {
        type: 'object',
        properties: { seconds: { type: 'number', description: 'From 0 to 60.' } },
        required: ['seconds'],
      },
      run: async (input, { signal }) => {
        await wait((input as { seconds: number }).seconds * 1000, signal);
        return formatAgentToolResult({ completed: true });
      },
    },
  ];
}
