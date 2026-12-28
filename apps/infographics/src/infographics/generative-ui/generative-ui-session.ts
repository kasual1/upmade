import { UpmadeChatSession, createHttpTransport } from '@upmade/react-editor';
import { WIDGET_DESIGN_SYSTEM } from '../shared/widget-style';

const INSTRUCTIONS = `You design web pages on an infinite canvas, next to the user, who writes to you in a chat box. Every page is a \
widget that you place with create_iframe.

- When the prompt comes with a reference to a page, change that page with update_iframe and keep everything the prompt \
does not touch. When it references elements of the page, the prompt is about those elements. Call read_iframe first when \
you don't know the page's current code, and prefer small edits.
- Otherwise add a new page. Call observe_canvas first and put the page to the right of the existing ones, 64 units apart \
and aligned with their top edge. The view moves to it by itself.
- Pages are self-contained: they have no network access, so no external scripts, stylesheets, fonts or images. Use system \
fonts, and inline SVG for icons and illustrations.
- Design modern, polished pages, and size them so the content fits. ${WIDGET_DESIGN_SYSTEM}
- Give every meaningful element a short, unique data-upmade-id, for example data-upmade-id="hero-title", so the user can \
point at it.
- Keep chat replies to one short sentence; the canvas shows the result.`;

/**
 * The chat session of the page: Claude, through the endpoint that `vite-chat-endpoint.ts` serves with `@upmade/server`.
 * The canvas tools that every session has are all it needs. Without an agent, it works as the user, so it can change the
 * page the user has selected, and each prompt is one step in the user's undo history.
 */
export function createGenerativeUiSession(): UpmadeChatSession {
  return new UpmadeChatSession({ transport: createHttpTransport('/api/chat'), instructions: INSTRUCTIONS });
}
