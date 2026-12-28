import { UpmadeChatSession, UpmadeIframeObject, type HTMLUpmadeEditorElement, type UpmadeChatBoxAgentItem } from '@upmade/react-editor';
import type { SceneContext } from '../shared/AgenticInfographic';
import { AGENT_COLORS } from '../shared/agent-colors';
import { RECORDER, RECORDER_SIZE, createRecorderTools, recordTake, starLastTake } from '../shared/recorder';
import { createPromptTransport, sendPrompt } from '../shared/scripted-chat';
import { centeredBox, frame, wait } from '../shared/stage';

/**
 * Agentic cursors on a generative UI page: the recorder widget of the agentic canvas post is already on the canvas. The
 * scene's pointer adds Studio with "Add agent" above the chat box, and the prompt for a new track is typed. Studio comes
 * out of the chat box, starts a recording with the widget's record button, stops it 2.5 seconds later and
 * saves the track in the widget. Then it selects the widget, clicks the track's star and goes back to the chat box. The
 * widget stays, with its track. What Studio answers is scripted, so every recording is the same.
 */

const PROMPT = 'Please record a new track';

export const RECORD_TRACK_AGENTS: UpmadeChatBoxAgentItem[] = [{ id: 'studio', label: 'Studio', color: AGENT_COLORS.pink, shape: 'squircle' }];

/** The track the recording saves in the widget. */
const TRACK = { name: 'Track 1', duration: '0:03' };

const WIDGET_ID = 'recorder';
const WIDGET_BOX = centeredBox(RECORDER_SIZE.width, RECORDER_SIZE.height);

/** How long the recorder shows before Studio is added. */
const OPENING_PAUSE = 1200;
/** How long Studio records before it presses stop, in seconds. */
const RECORDING_SECONDS = 2.5;
/** How long Studio stays on the star before it leaves. */
const AFTER_STAR = 250;

/**
 * The recorder widget, part of the workspace's initial objects: it is on the canvas from the start, without the appear
 * animation of objects added later.
 */
export function createRecorderWidget(): UpmadeIframeObject {
  const widget = new UpmadeIframeObject({
    name: 'Recorder',
    title: 'Recorder',
    content: RECORDER,
    translateX: WIDGET_BOX.x,
    translateY: WIDGET_BOX.y,
    width: WIDGET_BOX.width,
    height: WIDGET_BOX.height,
  });
  widget.id = WIDGET_ID;
  return widget;
}

/** The chat session of the editor. Studio answers the prompt in a session of its own that the editor starts from it. */
export function createRecordTrackSession(getEditor: () => HTMLUpmadeEditorElement | null): UpmadeChatSession {
  return new UpmadeChatSession({
    tools: createRecorderTools(getEditor),
    transport: createPromptTransport({
      [PROMPT]: [
        { toolCalls: recordTake(WIDGET_ID, TRACK, RECORDING_SECONDS) },
        { toolCalls: [{ tool: 'select', input: { objectIds: [WIDGET_ID] } }, starLastTake(WIDGET_ID)] },
        'I recorded Track 1 and added it to your favorites.',
      ],
    }),
  });
}

/** Plays the scene once, starting from the widget alone. */
export async function playRecordTrackScene({ editor, session, signal }: SceneContext): Promise<void> {
  // The view does not move later.
  await frame(editor, WIDGET_BOX, 0, signal);
  await wait(OPENING_PAUSE, signal);

  const { agent, done } = await sendPrompt(editor, session, PROMPT, signal, 'studio');
  await done;
  await wait(AFTER_STAR, signal);
  if (agent) {
    await editor.removeAgent(agent);
  }
}
