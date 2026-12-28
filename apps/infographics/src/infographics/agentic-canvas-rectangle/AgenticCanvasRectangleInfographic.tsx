import { AgenticInfographic } from '../shared/AgenticInfographic';
import { createRectangleSession, playRectangleScene } from './rectangle-scene';

/**
 * The agentic canvas at its simplest: the prompt "Please add a rectangle" adds a rectangle in the middle of the canvas,
 * which is removed again 1.5 seconds later. The scene plays once when the editor is ready; reload to play it again.
 */
export function AgenticCanvasRectangleInfographic() {
  return (
    <AgenticInfographic
      id="agentic-canvas-rectangle"
      name="Agentic canvas rectangle"
      createSession={createRectangleSession}
      play={playRectangleScene}
    />
  );
}
