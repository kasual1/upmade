import {
  UpmadeIframeObject,
  formatAgentToolResult,
  type UpmadeChatTool,
  type UpmadeIframeContent,
  type UpmadeScriptedToolCall,
} from '@upmade/react-editor';
import { wait, type Box } from './stage';

/**
 * The recorder widget of the agentic canvas infographics, and the app tools that agents work with it. A model gets such
 * tools next to the canvas tools: here one saves a take below the recorder, and one lets a recording run.
 */

/** Size of the recorder widget. */
export const RECORDER_SIZE = { width: 360, height: 116 };

/** The buttons an agent presses with `interact_with_element`. */
const RECORD_BUTTON = 'button';
const STAR_BUTTON = '.star';

/** Room between the recorder and the saved takes below it, and between the takes. */
const TAKES_GAP = 12;
const TAKE_GAP = 8;
const TAKE_HEIGHT = 48;

export interface Take {
  name: string;
  duration: string;
}

/** Where the take at `index` goes: in a list below the recorder. */
export function takeBox(recorder: Box, index: number): Box {
  return {
    x: recorder.x,
    y: recorder.y + recorder.height + TAKES_GAP + index * (TAKE_HEIGHT + TAKE_GAP),
    width: recorder.width,
    height: TAKE_HEIGHT,
  };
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

/** The recorder widget. It works by itself: its button starts a recording and stops it again. */
export const RECORDER: UpmadeIframeContent = {
  html: `<main>
  <header>
    <strong>Full Control</strong>
    <span class="time"><i></i><em class="clock">00:00</em></span>
  </header>
  <div class="take">
    <button type="button" aria-label="Record"><span></span></button>
    <div class="wave"><div class="strip"></div></div>
  </div>
</main>`,
  css: `html, body { height: 100%; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #18181b; background: #f4f4f5; }
main { display: flex; flex-direction: column; justify-content: center; gap: 12px; height: 100%; padding: 14px 18px;
  box-sizing: border-box; }
header { display: flex; align-items: center; justify-content: space-between; }
strong { font-size: 15px; font-weight: 600; }
header span { color: #71717a; font-size: 12px; }
.time { display: flex; align-items: center; gap: 6px; color: #18181b !important; font-variant-numeric: tabular-nums; }
.time i { width: 6px; height: 6px; border-radius: 50%; background: #d4d4d8; }
.live .time i { background: #ef4444; animation: blink 1.2s ease-in-out infinite; }
.take { display: flex; align-items: center; gap: 14px; }
button { display: grid; place-items: center; flex-shrink: 0; width: 38px; height: 38px; border: 0; border-radius: 50%;
  background: #ffffff; box-shadow: 0 1px 3px rgba(24, 24, 27, 0.12); }
button span { width: 14px; height: 14px; border-radius: 50%; background: #ef4444;
  transition: border-radius 0.25s ease, width 0.25s ease, height 0.25s ease; }
.live button span { width: 12px; height: 12px; border-radius: 3px; }
.wave { position: relative; flex: 1; height: 36px; overflow: hidden;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 14%); mask-image: linear-gradient(to right, transparent, #000 14%); }
/* A strip anchored at the right edge: the script appends one bar per sample and slides the strip left smoothly. */
.strip { position: absolute; top: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 2px; will-change: transform; }
.strip b { flex: none; width: 2px; height: 2px; border-radius: 1px; background: #a1a1aa; transform-origin: center;
  transition: height 0.35s ease, transform 0.14s ease-out; }
.strip b.new { transform: scaleY(0.2); }
.clock { font-style: normal; }
button.pressed { animation: press 0.22s ease-out; }
@keyframes press { 40% { transform: scale(0.92); } }
@keyframes blink { 50% { opacity: 0.3; } }`,
  // Idle until the button is clicked; the timer then counts the take, and the next click stops it.
  // While recording, the strip scrolls left at a steady speed, synced to the display, and every 4 px a new bar with a
  // fixed height grows in at the right edge, like in a voice memo app. Stopping lets the bars settle to a flat line.
  script: `const LEVELS = ${JSON.stringify(WAVE_LEVELS.map(level => Math.round(level * 100) / 100))};
const PITCH = 4;
const SPEED = 80;
const main = document.querySelector('main');
const clock = document.querySelector('.clock');
const button = document.querySelector('button');
const wave = document.querySelector('.wave');
const strip = document.querySelector('.strip');
const capacity = Math.ceil(wave.clientWidth / PITCH) + 2;
const bar = height => {
  const element = document.createElement('b');
  element.style.height = height + 'px';
  return element;
};
for (let i = 0; i < capacity; i++) strip.appendChild(bar(2));

let recording = false;
let started = 0;
let offset = 0;
let sample = 0;
let last = null;

const addSample = () => {
  const level = LEVELS[Math.min(sample, LEVELS.length - 1)] * (0.82 + 0.18 * Math.sin(sample * 1.9));
  sample++;
  const element = bar(Math.max(2, Math.round(level * wave.clientHeight)));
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
    for (const element of strip.children) element.style.height = '2px';
  }
  recording = next;
};

button.addEventListener('click', () => {
  button.classList.remove('pressed');
  void button.offsetWidth;
  button.classList.add('pressed');
  setRecording(!recording);
});`,
};

/** A saved take. Its star is a toggle button; the page's state (`{ isNew: true }`) marks the most recent take. */
function takeContent(take: { name: string; duration: string }): UpmadeIframeContent {
  return {
    html: `<main>
  <span class="play" aria-hidden="true"></span>
  <span class="name"><strong>${take.name}</strong><span class="new">New</span></span>
  <span class="duration">${take.duration}</span>
  <button type="button" class="star" aria-label="Favorite" aria-pressed="false"><svg viewBox="0 0 16 16" aria-hidden="true">
    <circle class="ring" cx="8" cy="8" r="16"/>
    <path d="M8.35 1.64L9.76 5.41Q9.9 5.78 10.3 5.8L14.32 5.98Q15.32 6.02 14.54 6.64L11.39 9.15Q11.08 9.4 11.18 9.78L12.26 13.67Q12.53 14.63 11.69 14.08L8.33 11.85Q8 11.63 7.67 11.85L4.31 14.08Q3.47 14.63 3.74 13.67L4.82 9.78Q4.92 9.4 4.61 9.15L1.46 6.64Q0.68 6.02 1.68 5.98L5.7 5.8Q6.1 5.78 6.24 5.41L7.65 1.64Q8 0.7 8.35 1.64Z"/>
  </svg></button>
</main>`,
    css: `html, body { height: 100%; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #18181b; background: #f4f4f5; }
main { display: flex; align-items: center; gap: 12px; height: 100%; padding: 0 18px; box-sizing: border-box; }
.play { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: #ffffff;
  box-shadow: 0 1px 3px rgba(24, 24, 27, 0.12); }
.play::after { content: ''; margin-left: 2px; border-left: 8px solid #18181b; border-top: 5px solid transparent;
  border-bottom: 5px solid transparent; }
strong { font-size: 14px; font-weight: 600; }
.name { flex: 1; display: flex; align-items: baseline; gap: 8px; }
.new { color: #4A7DFF; font-size: 12px; }
.new[hidden] { display: none; }
.duration { color: #71717a; font-size: 13px; font-variant-numeric: tabular-nums; }
/* The star dips under the click, springs up while it turns amber, and a thin ring ripples out from it. */
.star { display: block; width: 20px; height: 20px; padding: 0; border: 0; background: none; color: #d4d4d8; }
.star.favorite { color: #f59e0b; }
.star svg { display: block; width: 20px; height: 20px; overflow: visible; }
.star path { fill: currentColor; transform-origin: 8px 8.3px; }
.star .ring { fill: none; stroke: #f59e0b; stroke-width: 0; opacity: 0; transform-origin: 8px 8px; }
.star.pop path { animation: star-pop 520ms; }
.star.pop .ring { animation: star-ring 560ms cubic-bezier(0.25, 0.6, 0.35, 1) 40ms; }
@keyframes star-pop {
  0% { transform: scale(1); fill: #d4d4d8; animation-timing-function: cubic-bezier(0.4, 0, 0.6, 1); }
  14% { transform: scale(0.84); fill: #f59e0b; animation-timing-function: cubic-bezier(0.2, 0.6, 0.35, 1); }
  42% { transform: scale(1.14); animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1); }
  68% { transform: scale(0.97); animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1); }
  100% { transform: scale(1); fill: #f59e0b; }
}
@keyframes star-ring {
  0% { transform: scale(0.5); stroke-width: 3.2; opacity: 0; }
  12% { opacity: 0.32; }
  100% { transform: scale(1); stroke-width: 0; opacity: 0; }
}
@media (prefers-reduced-motion: reduce) { .star.pop path, .star.pop .ring { animation: none; } }`,
    script: `const star = document.querySelector('.star');
const label = document.querySelector('.new');
const render = state => { label.hidden = !(state && state.isNew); };
render(globalThis.upmade && globalThis.upmade.state);
globalThis.addEventListener('upmadestatechange', event => render(event.detail));
star.addEventListener('click', () => {
  const favorite = star.classList.toggle('favorite');
  star.classList.toggle('pop', favorite);
  star.setAttribute('aria-pressed', String(favorite));
});`,
  };
}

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
  return [pressRecord, waitFor(seconds), pressRecord, { tool: 'save_take', input: { ...take } }];
}

/** The call that lets time pass. */
export function waitFor(seconds: number): UpmadeScriptedToolCall {
  return { tool: 'wait', input: { seconds } };
}

/** The call that clicks the star of a saved take. */
export function starTake(takeId: string): UpmadeScriptedToolCall {
  return {
    tool: 'interact_with_element',
    input: { target: { objectId: takeId, selector: STAR_BUTTON }, interaction: { type: 'click' } },
  };
}

/** App tools of a chat session whose agent records takes with the recorder at `recorder`. */
export function createRecorderTools(recorder: Box): UpmadeChatTool[] {
  const takes: UpmadeIframeObject[] = [];
  return [
    {
      name: 'save_take',
      description: 'Saves the take that was just recorded, in the list below the recorder.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'e.g. "Take 1"' },
          duration: { type: 'string', description: 'e.g. "0:39"' },
        },
        required: ['name', 'duration'],
      },
      run: async (input, { actor }) => {
        const take = input as Take;
        const box = takeBox(recorder, takes.length);
        const page = new UpmadeIframeObject({
          name: take.name,
          title: take.name,
          content: takeContent(take),
          state: { isNew: true },
          translateX: box.x,
          translateY: box.y,
          width: box.width,
          height: box.height,
        });
        // The app builds the object; the session's actor places it, so it is the agent's change and undoes with it.
        const result = await actor.perform({ type: 'addObject', object: page });
        if (result.completed) {
          // Only the most recent take is marked as new.
          takes.at(-1)?.setState({ isNew: false });
          takes.push(page);
        }
        return formatAgentToolResult(result);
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
