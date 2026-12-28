import { AgenticInfographic } from '../shared/AgenticInfographic';
import { RECORD_TRACK_AGENTS, createRecordTrackSession, createRecorderWidget, playRecordTrackScene } from './record-track-scene';

const createObjects = () => [createRecorderWidget()];

/**
 * Agentic cursors on a generative UI page: the recorder widget is on the canvas from the start. Once Studio is added with
 * "Add agent", the scene asks it for a new track, and Studio's cursor records one with the widget's record button and
 * leaves. The scene plays once; reload the page to play it again.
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
