import { ShapeType, UpmadeChatSession, UpmadeShape, formatAgentToolResult, type UpmadeChatTool } from '@upmade/react-editor';
import type { SceneContext } from '../shared/AgenticInfographic';
import { createPromptTransport, sendPrompt } from '../shared/scripted-chat';
import { centeredBox, frame, wait, type Box } from '../shared/stage';

/**
 * The agentic canvas at its simplest: the editor starts with an empty chat box, the prompt "Please add a rectangle" is
 * typed, and the chat session adds a rectangle in the middle of the view with the app's `add_rectangle` tool. It
 * has no agent, so it works as the user, without a cursor. 1.5 seconds later the rectangle is removed again. What the
 * model answers is scripted, so every recording is the same.
 */

const PROMPT = 'Please add a rectangle';

/** How long the empty editor shows before the prompt is typed. */
const OPENING_PAUSE = 1200;

/** How long the chat box shows that the model is thinking before the rectangle is added. */
const THINKING_TIME = 600;

/** How long the rectangle stays before it is removed. */
const CLEAR_DELAY = 1500;

const RECTANGLE_BOX = centeredBox(240, 160);

/**
 * An app tool next to the canvas tools. The app builds the rectangle and the session places it as an object, so it plays
 * Upmade's appear animation; the shapes of the built-in `create_shape` show at once when a session works as the user.
 */
const addRectangleTool: UpmadeChatTool = {
  name: 'add_rectangle',
  description: "Adds a rectangle in the app's style. The box is in world units.",
  inputSchema: {
    type: 'object',
    properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
    required: ['x', 'y', 'width', 'height'],
  },
  run: async (input, { actor }) => {
    const { x, y, width, height } = input as Box;
    const rectangle = new UpmadeShape({
      shapeType: ShapeType.Rectangle,
      translateX: x,
      translateY: y,
      width,
      height,
      fillColor: { light: '#e3f2fd', dark: '#1a237e' },
      strokeColor: { light: '#1565c0', dark: '#90caf9' },
      strokeWidth: 3,
    });
    return formatAgentToolResult(await actor.perform({ type: 'addObject', object: rectangle }));
  },
};

export function createRectangleSession(): UpmadeChatSession {
  return new UpmadeChatSession({
    tools: [addRectangleTool],
    transport: createPromptTransport({
      [PROMPT]: [
        {
          delayMs: THINKING_TIME,
          toolCalls: [{ tool: 'add_rectangle', input: { ...RECTANGLE_BOX } }],
        },
        'I added a rectangle.',
      ],
    }),
  });
}

/** Plays the scene once. */
export async function playRectangleScene({ editor, session, signal }: SceneContext): Promise<void> {
  await frame(editor, RECTANGLE_BOX, 0, signal);
  await wait(OPENING_PAUSE, signal);

  const { done } = await sendPrompt(editor, session, PROMPT, signal);
  await done;

  await wait(CLEAR_DELAY, signal);
  await editor.removeObjects(await editor.getAllObjects());
}
