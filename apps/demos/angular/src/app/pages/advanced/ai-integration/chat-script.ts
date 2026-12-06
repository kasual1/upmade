import { createScriptedTransport, type UpmadeChatRequest, type UpmadeScriptedAnswer } from '@upmade/angular-editor';

/** The prompt the chat box starts with. */
export const SUGGESTED_PROMPT = 'Please add a rectangle at the center of the viewport';

const WIDTH = 200;
const HEIGHT = 120;

/** The center of the visible area, from the `observe_canvas` result (world units). */
function viewportCenter(output: string): { x: number; y: number } {
  try {
    const { viewport } = JSON.parse(output);
    return { x: viewport.x + viewport.width / 2, y: viewport.y + viewport.height / 2 };
  } catch {
    return { x: 0, y: 0 };
  }
}

/**
 * Stands in for your server and its model, so the demo works without an API key. A real model gets the same
 * request (the conversation, the system prompt and the canvas tools) and answers the same way: it looks at the
 * canvas, adds the rectangle and says it is done, working as the user or as the agent the prompt is addressed to.
 * A real app uses `createHttpTransport('/api/chat')` instead.
 */
export function createDemoTransport() {
  return createScriptedTransport(
    (request: UpmadeChatRequest): string | UpmadeScriptedAnswer => {
      const last = request.messages.at(-1);
      const result = last?.role === 'tool' ? last.parts.find(part => part.type === 'tool-result') : undefined;
      if (result?.name === 'observe_canvas') {
        const center = viewportCenter(result.output);
        return {
          text: 'Adding a rectangle at the center.',
          toolCalls: [
            {
              tool: 'create_shape',
              input: { shapeType: 'rectangle', x: center.x - WIDTH / 2, y: center.y - HEIGHT / 2, width: WIDTH, height: HEIGHT },
            },
          ],
        };
      }
      if (result) {
        return request.mode === 'agent' ? "Done. Undo it with the agent's history." : 'Done. Press Ctrl+Z to take it back.';
      }
      return { text: 'Let me look at the canvas.', toolCalls: [{ tool: 'observe_canvas', input: { scope: 'viewport' } }] };
    },
    { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } },
  );
}
