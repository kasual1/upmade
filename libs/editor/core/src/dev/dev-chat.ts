// TEMP: dev-only global script (see `globalScript` in stencil.config.ts). Gives the <upmade-editor> of the dev page
// a chat session that talks to Gemini directly, instead of going through a chat server. Delete this folder when done.
//
// The session works as the user; agents join the board as they are picked with "Add agent" above the chat box, and a
// prompt sent to an agent runs as that agent.
//
// URL options of the dev page (http://localhost:3333):
//   ?model=gemini-3.1-pro-preview  another Gemini model (default: GEMINI_MODEL from .env, else gemini-3-flash-preview)
//   ?fallback=a,b        models tried when it is overloaded (default: GEMINI_FALLBACK_MODELS from .env, else a lite chain)
//   ?instant             agents skip the cursor animation
//   ?log=0               no request/answer logging in the console
//   ?widget=0            no calculator widget placed on the workspace at startup (see dev-calculator.ts)
import { Env } from '@stencil/core';
import { UPMADE_DEFAULT_OBJECT_TITLEBAR, UpmadeChatSession, UpmadeIframeObject } from '@upmade/core';
import { addDevCalculator } from './dev-calculator';
import { createGeminiTransport } from './gemini-transport';

const INSTRUCTIONS = `You draw on a whiteboard. Look at the canvas before you change it. Build anything interactive or \
data-like, such as a weather card, a timer or a chart, as a widget with create_iframe.`;

/** What a real chat server would add to the app's instructions. */
const SERVER_INSTRUCTIONS = `You work on an infinite whiteboard through the tools you are given. When the user's message \
lists objects (chips), the request is about those objects. Use the object IDs returned by earlier tool calls to refer \
to what you created. Reply in one short sentence; the canvas shows the result.`;

export default function setupDevChat() {
  if (typeof window === 'undefined') {
    return;
  }
  const params = new URLSearchParams(location.search);
  const apiKey = Env.GEMINI_API_KEY ?? '';
  // gemini-flash-latest is often overloaded (503) on the free tier; these answered reliably in Nov 2026.
  const model = params.get('model') || Env.GEMINI_MODEL || 'gemini-3-flash-preview';
  const fallbackModels = (params.get('fallback') || Env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite')
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);

  if (!apiKey) {
    console.warn('[dev-chat] GEMINI_API_KEY is not set in the root .env: the chat box cannot reach the model.');
  }

  const session = new UpmadeChatSession({
    transport: createGeminiTransport({ apiKey, model, fallbackModels, serverInstructions: SERVER_INSTRUCTIONS, log: params.get('log') !== '0' }),
    instructions: INSTRUCTIONS,
    canvasTools: { iframes: true },
    instant: params.has('instant'),
  });
  // Logs the main session and the sessions of the chat box's agent chip (forAgent), which have their own events.
  const log = (target: UpmadeChatSession, who: string) => {
    target.on('tool-call', update => {
      if (update.state === 'done') {
        console.debug(`[dev-chat]${who} ${update.name}`, update.input, '→', update.result?.isError ? 'ERROR' : 'ok', update.result?.output);
      }
    });
    target.on('end', result => console.info(`[dev-chat]${who} prompt ended:`, result.status, result.error ?? ''));
  };
  log(session, '');
  session.on('agent-session', agentSession => log(agentSession, ` [${agentSession.agent?.name}]`));

  // For poking at it from the console.
  (window as unknown as { upmadeDevChat: unknown }).upmadeDevChat = session;
  console.info(`[dev-chat] Gemini ${model} (fallbacks: ${fallbackModels.join(', ') || 'none'}). The session is window.upmadeDevChat.`);

  const attach = () => {
    document.querySelectorAll('upmade-editor').forEach(el => {
      el.chatSession = session;
      el.isChatBoxVisible = false;
      el.objectConfig ??= {
        hasTitlebar: (object: unknown) => object instanceof UpmadeIframeObject,
        isRotatable: (object: unknown) => !(object instanceof UpmadeIframeObject),
      };
      el.objectTitlebar ??= UPMADE_DEFAULT_OBJECT_TITLEBAR;
      if (params.get('widget') !== '0') {
        addDevCalculator(el);
      }
    });
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attach, { once: true });
  } else {
    attach();
  }
}
