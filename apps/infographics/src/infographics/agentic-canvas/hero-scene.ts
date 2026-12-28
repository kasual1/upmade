import { UpmadeChatSession, type UpmadeChatBoxAgentItem, type UpmadeChatRequest, type UpmadeScriptedToolCall } from '@upmade/react-editor';
import type { SceneContext } from '../shared/AgenticInfographic';
import { AGENT_COLORS } from '../shared/agent-colors';
import { RECORDER_SIZE, createRecorderTools, recordTake, recorderBox, recorderInput, starLastTake, waitFor, type Take } from '../shared/recorder';
import { createPromptTransport, createdId, resultsOf, sendPrompt, type SentPrompt } from '../shared/scripted-chat';
import { cameraFor, frame, union, wait, type Box } from '../shared/stage';
import { WIDGET_CSS } from '../shared/widget-style';
import { ALBUM_COVERS } from './album-covers';

/**
 * The hero of the "What is an agentic canvas?" post. A musician asks three agents for help with the release of their
 * jazz song "Full Control": one builds a recording widget, one draws four album covers, one writes a social media post.
 * A pointer adds each agent with "Add agent" above the chat box, then its prompt is typed. The agents work at the same
 * time, each in its own session. What they answer is scripted (`createHeroSession`), so every recording is the same; what
 * they do on the canvas are real tool calls. `playHeroScene` only adds the agents, types the prompts and says when the
 * agents leave. Coordinates are world units around the origin.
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

/** How long the empty canvas shows before the first agent is added. */
const OPENING_PAUSE = 1000;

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
 * on the square. For the widget that includes the two takes it lists: 132 + 12 + 2 * 52 + 8 = 256 tall.
 */
const STUDIO_BOX: Box = { x: -640, y: -128, ...RECORDER_SIZE };
const SOCIAL_BOX: Box = { x: 300, y: -215, width: 300, height: 430 };

/** The covers' square is centered between the widget and the post, so the gaps on both sides are the same. */
const COVERS_SHIFT_X = (STUDIO_BOX.x + STUDIO_BOX.width + SOCIAL_BOX.x) / 2;

const COVER_BOXES: Box[] = ALBUM_COVERS.map((_, index) => ({
  x: COVERS_ORIGIN + COVERS_SHIFT_X + (index % COVER_COLUMNS) * (COVER_SIZE + COVER_GAP),
  y: COVERS_ORIGIN + Math.floor(index / COVER_COLUMNS) * (COVER_SIZE + COVER_GAP),
  width: COVER_SIZE,
  height: COVER_SIZE,
}));

/** The takes Studio saves in the widget. It stars the last one as its favorite before it leaves. */
const TAKES: Take[] = [
  { name: 'Take 1', duration: '0:39' },
  { name: 'Take 2', duration: '0:42' },
];

/** How long Studio records each take before it presses stop, and how long it waits before the next one, in seconds. */
const TAKE_SECONDS = 2.6;
const TAKE_PAUSE_SECONDS = 0.6;

/** The widget with its saved takes. */
const STUDIO_WORK = recorderBox(STUDIO_BOX, TAKES.length);

const SOCIAL_POST = {
  html: `<main>
  <header>
    <div class="avatar">LM</div>
    <div><strong>Luca Moulin Beau</strong><span>@lucamoulinbeau · now</span></div>
  </header>
  <article>
    <p>My new single <b>Full Control</b> is out this Friday. Late nights, a tenor sax and a lot of heart. Pre-save it now!</p>
    <div class="cover" role="img" aria-label="Album cover of Full Control">${ALBUM_COVERS[0].svg}</div>
    <footer>
      <span><svg viewBox="0 0 24 24" aria-label="Likes"><path fill="#ff6ab5" d="M12 20.5S3 15.2 3 9a4.8 4.8 0 0 1 9-2.3A4.8 4.8 0 0 1 21 9c0 6.2-9 11.5-9 11.5Z"/></svg>1.2k</span>
      <span><svg viewBox="0 0 24 24" aria-label="Reposts"><path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M15.5 2.5 19 6l-3.5 3.5M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8.5 21.5 5 18l3.5-3.5"/></svg>318</span>
      <span><svg viewBox="0 0 24 24" aria-label="Comments"><path fill="#6fc3ff" d="M6.5 4h11A3.5 3.5 0 0 1 21 7.5v5a3.5 3.5 0 0 1-3.5 3.5H12l-5 4.5V16h-.5A3.5 3.5 0 0 1 3 12.5v-5A3.5 3.5 0 0 1 6.5 4Z"/></svg>64</span>
    </footer>
  </article>
</main>`,
  css: `${WIDGET_CSS}main { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 2.5px solid #0a0a0a; }
header div:last-child { display: flex; flex-direction: column; line-height: 1.3; }
header strong { font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
header span { color: #5c5c5c; font-size: 12px; }
.avatar { box-sizing: border-box; display: grid; place-items: center; width: 40px; height: 40px; border: 2.5px solid #0a0a0a;
  border-radius: 50%; background: linear-gradient(#8fd0ff, #6fc3ff 65%); font-size: 13px; font-weight: 700; }
article { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; }
p { margin: 0; }
/* Takes the height left in the card and stays square. */
.cover { flex: 1 1 0; min-height: 0; align-self: center; aspect-ratio: 1; max-width: 100%; }
.cover svg { display: block; width: 100%; height: 100%; }
footer { display: flex; justify-content: space-between; }
footer span { display: flex; align-items: center; gap: 6px; padding: 4px 11px 4px 8px; border-radius: 999px;
  background: #f4f4f5; font-size: 13px; font-weight: 650; }
footer svg { width: 17px; height: 17px; fill: none; stroke: #0a0a0a; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }`,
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
export function createHeroSession(getEditor: () => HTMLUpmadeEditorElement | null): UpmadeChatSession {
  return new UpmadeChatSession({
    tools: createRecorderTools(getEditor),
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
        request => ({ toolCalls: [starLastTake(createdId(request, 'create_iframe'))] }),
        'I added the recorder and saved two takes. The second one is my favorite.',
      ],
      // Covers makes room in the view and draws the covers one by one.
      [PROMPTS.covers]: [
        { toolCalls: [{ tool: 'observe_canvas' }] },
        request => ({
          toolCalls: [
            showCall(request, [STUDIO_WORK, ...COVER_BOXES]),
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
            showCall(request, [STUDIO_WORK, ...COVER_BOXES, SOCIAL_BOX]),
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

  // Covers is added while Studio records its first take, and Social while the covers are being drawn.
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
