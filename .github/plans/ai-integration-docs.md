# Plan: AI Integration documentation

Working notes for restructuring the AI integration docs (Angular, React, Vue). Branch: `ccr-a4849cf9-p71ob4`.

## Done so far

- **`@upmade/server`** (`libs/server`): converts the Upmade chat protocol to Anthropic, OpenAI or Gemini on the
  server and streams the answer back. Published as `0.7.0-preview.4`. `apps/app` uses it. The current
  `advanced/ai-integration.md` "Your Server" section documents it.
- **Decision:** the documentation demos stay **mocked** (`createScriptedTransport`), with no live server: the results
  are consistent and there is no API-key or budget overhead.
- **New editor props** (all documented in `api-reference/editor.md`):
  - `chatBoxValue`: text to put in the chat box, e.g. a suggested prompt.
  - `isChatBoxAddAgentVisible` (default `false`): shows "Add agent" above the chat box. The chat box's own prop is `isAddAgentVisible`.
  - `chatBoxAgentItems` (`UpmadeChatBoxAgentItem[]`): the agents "Add agent" and the `@` menu offer (`id`, `label`,
    `color`, `shape`). Defaults to pink, green and yellow (`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`). `[]` offers none.
  - `agents` (`UpmadeAgent[]`): agents to put on the board. Additive: a new array removes only the agents this prop
    added; agents added with `addAgent()` or by the user stay. Pass a new array to change it.
  - `chatBoxAgentId`: the agent the chat box's prompts start addressed to: the `id` of an item of `chatBoxAgentItems`
    (`'pink'` by default), or the ID of a local agent on the board, e.g. one of `agents`. An ID that matches neither yet
    waits until it does. It is applied once per value.
- **Demos** (in the Angular, React and Vue demo apps, with an e2e test in `apps/demos/_e2e/tests/advanced-ai-integration.spec.ts`):
  - `/advanced/ai-integration/chat`: one `UpmadeChatSession` with a mocked transport (`chat-script.ts`). The chat box
    starts with "Please add a rectangle at the center of the viewport". The mock model calls `observe_canvas`, then
    `create_shape` (a rectangle at the viewport center), then answers "Done…".
  - `/advanced/ai-integration/agents`: the same, with Pink preselected (`chatBoxAgentId="pink"`) and "Add agent" on.
    Pink carries out the prompt in its own session (`session.forAgent`).
- **Sidebar:** Advanced → **AI Integration** (category) → **Chat** (`advanced/ai-chat`), **Agents**
  (`advanced/ai-agents`), **Generative UI** (`advanced/generative-ui`). All three are empty stubs for now.
  - The old `advanced/ai-integration` page is still there, but no longer in the sidebar, so its links keep working.
    Once its content has moved, redirect it (`static/_redirects`; a redirect keeps `#anchors`) and update the links
    from the blog, the skill, `libs/server/README.md` and `examples/generative-ui.md`.

## Page structure (agreed roughly, to be refined)

Each page has the same `#`/`##` headings in all three frameworks (`tests/live-demo-contract.spec.ts` checks this).

### 1. Chat (`advanced/ai-chat`)

The basics: connecting an LLM to the editor with a chat session, then connecting a real server.

1. **Overview**: what happens on each prompt: chat box → `UpmadeChatSession` → transport → your server → model →
   canvas tools run in the browser. Optionally a diagram. Link to the Agents and Generative UI pages.
2. **Creating a Chat Session**: LiveDemo `/advanced/ai-integration/chat`, then the code:
   - create the session once;
   - `chatSession`, `isChatBoxVisible`, `chatBoxValue`;
   - what the model can do out of the box (the canvas tools).
3. **Understanding the Tool Loop**: the steps of a prompt (a sequence diagram, and the demo's three steps as a table),
   `### How a Prompt Ends` (the statuses, undo, stop) and `### Following the Loop` (the session's events).
4. **Connecting Your Server**:
   - `createHttpTransport('/api/chat')` and `@upmade/server`;
   - install, Next.js and Express snippets, choosing a provider;
   - `onRequest` for auth and rate limits, and the trusted context;
   - keep `### Streaming` and `### Servers in Other Languages`, moved over from the old page.
5. **Session Options**: `system`, `context`, `messages` (saving and continuing a conversation), and the chips of
   selected objects (`chatContext`).
6. **Adding Your Own Tools**: moved over from the old page.
7. **Testing Without a Model**: `createScriptedTransport()`, with a fixed script and a pointer to the demo's script.
8. **API Details**: links to Chat Session, Editor and `@upmade/server`.

### 2. Agents (`advanced/ai-agents`)

Who works on the canvas, and how many at once.

1. **Overview**: working as the user vs. as an agent. Use the comparison table from the old "Working as an Agent"
   section (undo, selection, animation).
2. **Agents in the Chat Box**: LiveDemo `/advanced/ai-integration/agents`:
   - `chatBoxAgentId`, `isChatBoxAddAgentVisible`, `@` mentions;
   - each agent runs in its own `session.forAgent()`, so several can work at once and their messages aren't in
     `session.messages`.
3. **A Fixed Assistant**: `new UpmadeChatSession({ agent })` for an app with exactly one assistant, and switching
   between the user and agent modes.
4. **Driving Agents from Code**: moved over from the old page, with LiveDemo `/advanced/agents/actions`. An agent
   doesn't need a model.
5. **Conflicts**: moved over from the old page.
6. **Collaboration**: moved over from the old page.
7. **API Details**: Agent, `UpmadeChatSession.forAgent`.

### 3. Generative UI (`advanced/generative-ui`)

The model builds widgets (iframe objects), then reads and uses them.

1. **Overview**: what a widget is, and why it runs in a sandbox.
2. **Turning It On**: `canvasTools: { iframes: true }` and the tools this adds. Possibly a small mocked demo in the
   style of the other two, prefilled with e.g. "Build a counter widget".
3. **How the Model Builds a Widget**: streaming placeholder, then the finished HTML/CSS/JS; updating a widget later.
4. **Users and Agents Using Widgets**: `interactWithElement`, and element chips (picking elements inside a widget for
   the prompt).
5. **Security**: the sandbox, CSP, and what generated code can and can't reach.
6. **Titlebars and Fullscreen**: moved over from `examples/generative-ui.md`.
7. **Next Steps**: link to the Generative UI showcase in Examples.

`examples/generative-ui.md` stays as the showcase (bring-your-own-key and mocked modes). Its "Featured Concepts" links
then point at this page.

## Open questions

1. Generative UI: should the concept page sit next to the example page (the current plan), or replace it?
2. Should the Generative UI page get a small mocked demo like the other two, or embed the big showcase?
3. Should the Chat overview have a diagram, or just the four-step sentence?
4. Should the Chat page's URL be `advanced/ai-chat` (current) or `advanced/chat`?

## Checks when writing the pages

- `npm run test -w apps/website` checks:
  - identical headings across the frameworks;
  - LiveDemo `repoFiles` exist and demo paths are routed;
  - no Angular-specific text on the React and Vue pages.
- Also run `npm run test:llms -w apps/website` and `npm run build -w apps/website`.
- No column-0 `# ` comments in code blocks: the contract test reads them as headings.
