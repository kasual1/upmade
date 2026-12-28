# Infographics

A React app where every route hosts its own `upmade-editor` showing one infographic. The pages
are meant to be recorded with the [recorder](../../tools/recorder/README.md).

Each editor gets its initial scene through the `workspaces` property only, without a sync provider, and shows the
editor's default look. The pages with a chat box change one thing: their widgets draw their own frame, so the themes in
`src/infographics/shared/widget-style.ts` round the widgets like it and leave out the default shadow.

The pages with a chat box use Upmade's own chat: the editor sends each prompt to an `UpmadeChatSession` (`chatSession`),
which runs the model's tool calls on the canvas. The agentic canvas pages answer from a script, so every recording is
the same; the generative UI page talks to Claude.

## Run

Build the libraries first (`npm run build` at the repo root, or at least `libs/engine/react`,
`libs/editor/core` and `libs/editor/react`, plus `libs/server` for the generative UI page), then:

```bash
npm run infographics
```

## Routes

| Route       | Infographic                                     |
| ----------- | ----------------------------------------------- |
| `#/welcome` | The animated "Welcome" path from `apps/app`.   |
| `#/open-source` | The animated outline of the open source logo. |
| `#/agentic-canvas` | Hero of the agentic canvas post: three agents help release the jazz song "Full Control". |
| `#/agentic-canvas-generative-ui` | Generative UI on the agentic canvas: one prompt adds the recorder widget. |
| `#/agentic-canvas-cursors` | Agentic cursors: Studio records a track with the recorder widget after the prompt "Please record a new track", and stars it. |
| `#/agentic-canvas-rectangle` | The agentic canvas at its simplest: "Please add a rectangle" adds a rectangle in the middle of the view. |
| `#/generative-ui` | Generative UI: Claude adds pages from the chat box, and edits the element you pick in one. |

## Agentic canvas pages

The four agentic canvas pages share `src/infographics/shared/`:

- `AgenticInfographic.tsx` renders the editor with its chat box, binds the chat session and plays the scene once when the
  editor is ready. Reload the page to play it again.
- `scripted-chat.ts` has both sides of the chat. `createPromptTransport()` stands in for the server and its model: it
  answers each prompt with the steps written for it, streamed like a model writes them (`createScriptedTransport()`).
  `sendPrompt()` types a prompt into the chat box and presses Enter; the editor does the rest. For a prompt to an agent, a
  pointer first adds that agent with "Add agent" above the chat box.
- `pointer.ts` is that pointer: a scene moves it and clicks with it, so one sees where the agents come from. It looks like
  the pointer that the recorder draws for your own mouse, so keep your mouse out of the window while you record, or record
  with `--no-cursor`.
- `recorder.ts` is the recorder widget, which works by itself, and the app tools agents use with it: `save_take` adds a
  take to the recorder's own list (the page's state) and makes the widget taller, `wait` lets a recording run.
- `widget-style.ts` has the look of the generated widgets, the same as on Upmade's website: the CSS each widget starts
  with, the editor's themes for them, and the look in words for the generative UI page's instructions.
- `stage.ts` has the camera and timing helpers.

Only the model's choice of tool calls is scripted. The tools run for real, and progress, placeholders, cursors and agents
are the editor's own. To let a real model answer instead, replace the transport with `createHttpTransport('/api/chat')`.

### Agentic canvas

`src/infographics/agentic-canvas/` is the hero of the "What is an agentic canvas?" blog post, and uses the same jazz
record as the generative UI and agentic cursor posts. A pointer adds the three agents one after another: it clicks "Add
agent" above the chat box (later the "+" after the agents) and picks Studio, then Covers, then Social. After each pick
that agent's prompt is typed and sent. The agents work at the same time, each in its own session (`forAgent()`), from
left to right: widget, covers, post.

- **Studio** builds a small recorder with `create_iframe`, then records two takes with its record button
  (`interact_with_element`), saves each with `save_take` and stars its favorite.
- **Covers** looks at the canvas (`observe_canvas`), makes room in the view (`set_viewport`) and draws four jazz covers for
  "Full Control" with `create_image`.
- **Social** zooms out to the final view, which keeps all three results centered, and writes a social media post about the
  release with `create_iframe`.

Each agent comes out of the chat box when its prompt is sent and goes back behind it (`editor.removeAgent()`) as soon as
it has answered. 1.5 seconds after the last one has left, the canvas is cleared. The scene and the answers are in
`hero-scene.ts`; the covers are the SVG files in `covers/`, listed in `album-covers.ts`.

### Agentic canvas generative UI

`src/infographics/agentic-canvas-generative-ui/` shows generative UI on the same canvas, without agentic cursors. "Please
generate a recorder widget" is typed into the chat box, and `create_iframe` adds the recorder in the middle of the canvas:
its placeholder shows while the code is still being written, then the widget. The session has no agent, so it works as the
user. 1.5 seconds later the canvas is cleared. It is scripted in `recorder-scene.ts`.

### Agentic canvas cursors

`src/infographics/agentic-canvas-cursors/` shows an agentic cursor working on a generative UI page. The recorder is on the
canvas from the start, as an initial object of the workspace. After 1.2 seconds a pointer clicks "Add agent" above the
chat box and picks Studio, and "Please record a new track" is typed into the chat box. Studio comes out of the chat box,
clicks the record button, waits for 2.5 seconds and clicks it again, saves the track in the widget, selects the widget
and clicks the track's star, which turns yellow. Then it goes back to the chat box. The widget stays on the canvas with
its track. It is scripted in `record-track-scene.ts`.

### Agentic canvas rectangle

`src/infographics/agentic-canvas-rectangle/` shows the editor with an empty chat box. After 1.2 seconds "Please add a
rectangle" is typed into the chat box, the chat box shows that the model is thinking, and the app tool `add_rectangle` adds
a rectangle in the middle of the view. The tool places it as an object, so it plays Upmade's appear animation. 1.5 seconds
later it is removed again. It is scripted in `rectangle-scene.ts`.

## Generative UI API key

The generative UI page calls the Claude API. To try it, copy `.env.example` at the repository root to `.env` and set your
Anthropic API key:

```bash
ANTHROPIC_API_KEY=sk-ant-...
```

The page sends its prompts to `/api/chat`, which the dev server and `vite preview` answer with `@upmade/server`
(`vite-chat-endpoint.ts`). The key stays there: it is neither in the page nor in a `vite build`. A build you host
elsewhere needs its own endpoint. Whoever can open the dev server can use the key, so don't expose it (`--host`).

The key is read from the env files at the repository root only (`.env`, `.env.local` and the mode files, as Vite orders
them), never from your shell environment, so a key you export for other tools is not used by accident. Values are taken as
written (`${OTHER}` is not expanded). The files are read with each prompt, so a new key works right away.

## Generative UI

`src/infographics/generative-ui/` uses the chat box and the API key above. The canvas starts with a music player
(`music-player.ts`), so there is something to pick before the first prompt. Without a selection, a prompt adds a new
page. Select a page and it starts picking elements: hovering highlights the element under the pointer and a
click picks it. Cmd-, Ctrl- or Shift-click adds an element to the picked ones or removes it again, while a plain click
starts over. An inline SVG icon is picked as a whole, and an icon inside a button or link picks the button or link.
The chat box chips show what the next prompt changes: one chip per picked element, or a page chip when none is picked.
An element chip's close button drops that element, the page chip's deselects the page.

The session (`generative-ui-session.ts`) is an `UpmadeChatSession` with `createHttpTransport('/api/chat')` and
instructions, which ask for pages in the look of Upmade's website; the tools are the canvas tools every session has. Claude adds pages with `create_iframe`, whose placeholder
shows while Claude still writes the page, and changes them with `read_iframe` and `update_iframe`. The editor sends the
chips along, so Claude knows which page and elements a prompt is about. The app moves the view to a new page, with room
for the chat box. The prompts share one conversation.

The session has no agent: Claude works as the user, without a cursor of its own. An agent can't change objects the user
has selected, and here the selected page is the one to change. Each prompt is one step in the user's undo history. The
pages Claude writes run without network access, so they use system fonts and inline SVG.

## Record

```bash
npm run record -- --url=http://localhost:5180/#/welcome --width=1280 --height=720 --name=welcome
```

## Add an infographic

Create a component under `src/infographics/<name>/` that renders an `UpmadeEditor` with its scene in
`workspaces`, and register it in `src/infographic-routes.ts`. For a scene with a chat box, render `AgenticInfographic`
with a session and a scene. For an SVG path that should draw itself
on load, render `PathDrawingInfographic` from `src/infographics/shared/` with a drawing factory.
