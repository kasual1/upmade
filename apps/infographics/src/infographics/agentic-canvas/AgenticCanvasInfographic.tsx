import { AgenticInfographic } from '../shared/AgenticInfographic';
import { HERO_AGENTS, createHeroSession, playHeroScene } from './hero-scene';

/**
 * Hero of the "What is an agentic canvas?" blog post: three agents help a musician release the jazz song "Full Control".
 * The scene plays once, as the agents are added with "Add agent"; reload the page to play it again.
 */
export function AgenticCanvasInfographic() {
  return (
    <AgenticInfographic
      id="agentic-canvas"
      name="Agentic canvas"
      agents={HERO_AGENTS}
      createSession={createHeroSession}
      play={playHeroScene}
    />
  );
}
