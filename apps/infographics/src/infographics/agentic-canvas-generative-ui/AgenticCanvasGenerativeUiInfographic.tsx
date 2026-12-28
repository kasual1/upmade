import { AgenticInfographic } from '../shared/AgenticInfographic';
import { createRecorderSession, playRecorderScene } from './recorder-scene';

/**
 * Generative UI on the agentic canvas: the prompt "Please generate a recorder widget" adds the recorder widget in the
 * middle of the canvas, which is cleared again shortly after. The scene plays once when the editor is ready; reload to play it again.
 */
export function AgenticCanvasGenerativeUiInfographic() {
  return (
    <AgenticInfographic
      id="agentic-canvas-generative-ui"
      name="Agentic canvas generative UI"
      createSession={createRecorderSession}
      play={playRecorderScene}
    />
  );
}
