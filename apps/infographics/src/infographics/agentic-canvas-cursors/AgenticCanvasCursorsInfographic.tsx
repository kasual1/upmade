import { AgenticInfographic } from '../shared/AgenticInfographic';
import { RECORD_TRACK_AGENTS, createRecordTrackSession, createRecorder, playRecordTrackScene } from './record-track-scene';

const createObjects = () => [createRecorder()];

/**
 * Agentic cursors on a generative UI page: the recorder is on the canvas from the start. A pointer adds Studio with
 * "Add agent", the user asks it for a new track, and Studio's cursor records one with the recorder's record button and
 * leaves. The scene plays once when the editor is ready; reload the page to play it again.
 */
export function AgenticCanvasCursorsInfographic() {
  return (
    <AgenticInfographic
      id="agentic-canvas-cursors"
      name="Agentic canvas"
      agents={RECORD_TRACK_AGENTS}
      createObjects={createObjects}
      createSession={createRecordTrackSession}
      play={playRecordTrackScene}
    />
  );
}
