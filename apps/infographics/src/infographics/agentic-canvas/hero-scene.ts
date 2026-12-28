import { UpmadeChatSession, type UpmadeChatBoxAgentItem, type UpmadeChatRequest, type UpmadeScriptedToolCall } from '@upmade/react-editor';
import type { SceneContext } from '../shared/AgenticInfographic';
import { AGENT_COLORS } from '../shared/agent-colors';
import { RECORDER_SIZE, createRecorderTools, recordTake, recorderInput, starTake, takeBox, waitFor, type Take } from '../shared/recorder';
import { createPromptTransport, createdId, resultsOf, sendPrompt, type SentPrompt } from '../shared/scripted-chat';
import { cameraFor, frame, union, wait, type Box } from '../shared/stage';
import { ALBUM_COVERS } from './album-covers';

/**
 * The hero of the "What is an agentic canvas?" post. A musician asks three agents for help with the release of their
 * jazz song "Full Control": one builds a recording widget, one draws four album covers, one writes a social media post.
 * Each prompt is typed into the chat box and addressed to one of its agents, which work at the same time, each in its own
 * session. What the agents answer is scripted (`createHeroSession`), so every recording is the same; what they do on the
 * canvas are real tool calls. `playHeroScene` only types the prompts and says when the agents leave. Coordinates are
 * world units around the origin.
 */

/** The agents of the chat box: the recording widget first, then the covers, then the social media post. */
export const HERO_AGENTS: UpmadeChatBoxAgentItem[] = [
  { id: 'studio', label: 'Studio', color: AGENT_COLORS.pink, shape: 'squircle' },
  { id: 'covers', label: 'Covers', color: AGENT_COLORS.blue, shape: 'circle' },
  { id: 'social', label: 'Social', color: AGENT_COLORS.green, shape: 'triangle' },
];

const PROMPTS = {
  studio: 'Please add a small widget that allows me to record my jazz song "Full Control"',
  covers: 'Help me create a new cover album for the song',
  social: 'Please craft a featured post for social media, that talks about the release of the new song',
};

/** How long the empty canvas shows before the first prompt is typed. */
const OPENING_PAUSE = 1200;

/** How long a cursor rests on its finished work before it goes back to the chat box. */
const LEAVE_DELAY = 150;

/** How long the finished scene stays after the last cursor has left, before the canvas is cleared. */
const CLEAR_DELAY = 1500;

/** The covers form a square of two rows and two columns in the middle of the canvas. */
const COVER_SIZE = 200;
const COVER_GAP = 24;
const COVER_COLUMNS = 2;
const COVERS_ORIGIN = -(COVER_COLUMNS * COVER_SIZE + (COVER_COLUMNS - 1) * COVER_GAP) / 2;

/**
 * The work goes from left to right: the widget left of the covers and the post right of them, both vertically centered
 * on the square. For the widget that includes its two takes below it: 116 + 12 + 2 * 48 + 8 = 232 tall.
 */
const STUDIO_BOX: Box = { x: -640, y: -116, ...RECORDER_SIZE };
const SOCIAL_BOX: Box = { x: 300, y: -215, width: 300, height: 430 };

/** The covers' square is centered between the widget and the post, so the gaps on both sides are the same. */
const COVERS_SHIFT_X = (STUDIO_BOX.x + STUDIO_BOX.width + SOCIAL_BOX.x) / 2;

const COVER_BOXES: Box[] = ALBUM_COVERS.map((_, index) => ({
  x: COVERS_ORIGIN + COVERS_SHIFT_X + (index % COVER_COLUMNS) * (COVER_SIZE + COVER_GAP),
  y: COVERS_ORIGIN + Math.floor(index / COVER_COLUMNS) * (COVER_SIZE + COVER_GAP),
  width: COVER_SIZE,
  height: COVER_SIZE,
}));

/** The takes Studio saves below the widget. It stars the last one as its favorite before it leaves. */
const TAKES: Take[] = [
  { name: 'Take 1', duration: '0:39' },
  { name: 'Take 2', duration: '0:42' },
];

/** How long Studio records each take before it presses stop, and how long it waits before the next one, in seconds. */
const TAKE_SECONDS = 2.6;
const TAKE_PAUSE_SECONDS = 0.6;

/** The widget with its saved takes below it. */
const STUDIO_WORK = [STUDIO_BOX, ...TAKES.map((_, index) => takeBox(STUDIO_BOX, index))];

const SOCIAL_POST = {
  html: `<article>
  <header>
    <div class="avatar">LM</div>
    <div><strong>Luca Moulin Beau</strong><span>@lucamoulinbeau · now</span></div>
  </header>
  <p>My new single <b>Full Control</b> is out this Friday. Late nights, a tenor sax and a lot of heart. Pre-save it now!</p>
  <div class="cover" role="img" aria-label="Album cover of Full Control">${ALBUM_COVERS[0].svg}</div>
  <footer><span>♥ 1.2k</span><span>↻ 318</span><span>💬 64</span></footer>
</article>`,
  css: `html, body { height: 100%; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1c1917; background: #ffffff; }
article { display: flex; flex-direction: column; gap: 12px; height: 100%; padding: 18px; box-sizing: border-box; }
header { display: flex; align-items: center; gap: 10px; }
header div:last-child { display: flex; flex-direction: column; font-size: 14px; }
header span { color: #78716c; font-size: 12px; }
.avatar { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: #4A7DFF;
  color: #ffffff; font-size: 14px; font-weight: 400; }
p { margin: 0; font-size: 14px; line-height: 1.45; }
/* Takes the height left in the card and stays square. */
.cover { flex: 1 1 0; min-height: 0; align-self: center; aspect-ratio: 1; max-width: 100%; border-radius: 12px; overflow: hidden; }
.cover svg { display: block; width: 100%; height: 100%; }
footer { display: flex; gap: 18px; color: #78716c; font-size: 13px; }`,
};

/**
 * The call that moves the view so everything in the boxes shows, centered. Follows an `observe_canvas` call, which says
 * how large the user's view is.
 */
function showCall(request: UpmadeChatRequest, boxes: Box[]): UpmadeScriptedToolCall {
  const viewport = resultsOf(request, 'observe_canvas')[0]?.viewport;
  if (!viewport) {
    throw new Error('observe_canvas returned no viewport.');
  }
  const screen = { width: viewport.width * viewport.scale, height: viewport.height * viewport.scale };
  return { tool: 'set_viewport', input: { ...cameraFor(union(boxes), screen) } };
}

/** The chat session of the editor. Each agent answers its prompt in a session of its own that the editor starts from it. */
export function createHeroSession(): UpmadeChatSession {
  return new UpmadeChatSession({
    tools: createRecorderTools(STUDIO_BOX),
    transport: createPromptTransport({
      // Studio builds the recorder, records two takes with its button and stars its favorite.
      [PROMPTS.studio]: [
        { toolCalls: [{ tool: 'create_iframe', input: recorderInput(STUDIO_BOX) }] },
        request => {
          const recorder = createdId(request, 'create_iframe');
          return {
            toolCalls: TAKES.flatMap((take, index) => [
              ...(index > 0 ? [waitFor(TAKE_PAUSE_SECONDS)] : []),
              ...recordTake(recorder, take, TAKE_SECONDS),
            ]),
          };
        },
        request => ({ toolCalls: [starTake(createdId(request, 'save_take', TAKES.length - 1))] }),
        'I added the recorder and saved two takes. The second one is my favorite.',
      ],
      // Covers makes room in the view and draws the covers one by one.
      [PROMPTS.covers]: [
        { toolCalls: [{ tool: 'observe_canvas' }] },
        request => ({
          toolCalls: [
            showCall(request, [...STUDIO_WORK, ...COVER_BOXES]),
            ...ALBUM_COVERS.map(({ name, svg }, index) => ({ tool: 'create_image', input: { name, ...COVER_BOXES[index], svg } })),
          ],
        }),
        'Here are four covers for "Full Control".',
      ],
      // Social zooms out to the final view, which keeps all three results centered, and writes the post.
      [PROMPTS.social]: [
        { toolCalls: [{ tool: 'observe_canvas' }] },
        request => ({
          toolCalls: [
            showCall(request, [...STUDIO_WORK, ...COVER_BOXES, SOCIAL_BOX]),
            { tool: 'create_iframe', input: { name: 'Social media post', ...SOCIAL_BOX, ...SOCIAL_POST } },
          ],
        }),
        'The post is ready to go out.',
      ],
    }),
  });
}

/** Plays the scene once. */
export async function playHeroScene({ editor, session, signal }: SceneContext): Promise<void> {
  // An agent goes back behind the chat box as soon as it has answered.
  const leave = async ({ agent, done }: SentPrompt) => {
    await done;
    await wait(LEAVE_DELAY, signal);
    if (agent) {
      await editor.removeAgent(agent);
    }
  };
  const leaving: Promise<void>[] = [];
  const leaveWhenDone = (sent: SentPrompt) => {
    const left = leave(sent);
    // Awaited at the end of the scene, which may stop before that.
    left.catch(() => undefined);
    leaving.push(left);
  };

  await frame(editor, STUDIO_BOX, 0, signal);
  await wait(OPENING_PAUSE, signal);

  const studio = await sendPrompt(editor, session, PROMPTS.studio, signal, 'studio');
  leaveWhenDone(studio);

  // The cover prompt is typed while Studio records its first take, and the next one while the covers are being drawn.
  await studio.toolDone('create_iframe');
  await wait(250, signal);
  const covers = await sendPrompt(editor, session, PROMPTS.covers, signal, 'covers');
  leaveWhenDone(covers);

  await covers.toolDone('create_image');
  leaveWhenDone(await sendPrompt(editor, session, PROMPTS.social, signal, 'social'));

  await Promise.all(leaving);
  await wait(CLEAR_DELAY, signal);
  await editor.removeObjects(await editor.getAllObjects());
}
