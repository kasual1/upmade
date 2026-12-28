import { UpmadeChatSession } from '@upmade/react-editor';
import type { SceneContext } from '../shared/AgenticInfographic';
import { RECORDER_SIZE, recorderInput } from '../shared/recorder';
import { createPromptTransport, sendPrompt } from '../shared/scripted-chat';
import { centeredBox, frame, wait } from '../shared/stage';

/**
 * Generative UI on the agentic canvas, in its shortest form: one prompt in the chat box adds the recorder widget of the
 * agentic canvas post in the middle of the canvas. The chat session has no agent, so it works as the user, without a
 * cursor. The widget comes from `create_iframe`, which shows its placeholder while the model still writes the code.
 * What the model answers is scripted, so every recording is the same.
 */

const PROMPT = 'Please generate a recorder widget';

/** How long the empty canvas shows before the prompt is typed. */
const OPENING_PAUSE = 1200;

/** How long the finished widget stays before every object is removed. */
const CLEAR_DELAY = 1500;

const WIDGET_BOX = centeredBox(RECORDER_SIZE.width, RECORDER_SIZE.height);

export function createRecorderSession(): UpmadeChatSession {
  return new UpmadeChatSession({
    transport: createPromptTransport({
      [PROMPT]: [{ toolCalls: [{ tool: 'create_iframe', input: recorderInput(WIDGET_BOX) }] }, 'Your recorder is ready.'],
    }),
  });
}

/** Plays the scene once. */
export async function playRecorderScene({ editor, session, signal }: SceneContext): Promise<void> {
  await frame(editor, WIDGET_BOX, 0, signal);
  await wait(OPENING_PAUSE, signal);

  const { done } = await sendPrompt(editor, session, PROMPT, signal);
  await done;

  await wait(CLEAR_DELAY, signal);
  await editor.removeObjects(await editor.getAllObjects());
}
