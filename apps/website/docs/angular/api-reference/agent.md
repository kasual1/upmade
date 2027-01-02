---
sidebar_label: Agent
displayed_sidebar: tutorialSidebar
title: "Agent API Reference | Upmade for Angular"
description: "API reference for UpmadeAgent: constructor options, properties, events, methods, LLM tools, state, presence, errors, and types."
toc_max_heading_level: 2
---

# Agent

`UpmadeAgent` is a participant on the canvas that is driven by code, for example an AI assistant, with its own cursor, selection, action queue, and undo history. Agents are added with the editor's [`addAgent()`](./editor.md#agents). For a guide, see [Agents](../advanced/ai-agents.md).

## Constructor

```ts
new UpmadeAgent(options: UpmadeAgentOptions)
```

Throws a `TypeError` when `name` is missing or empty.

| Option | Type | Description |
|--------|------|-------------|
| id | string | Unique ID. Becomes the `userId` of the objects the agent creates. Defaults to `'agent-…'`. |
| name | string | Required. Name shown in the cursor label. |
| color | string | Any CSS color for the cursor arrow and the agent's selection. Derived from the name by default. |
| avatarUrl | string | URL of an avatar image, reported in `agentsChange`. Initials of the name are shown when omitted. |
| cursorIcon | string | Icon shown before the name on the cursor label: SVG markup (`'<svg …>…</svg>'`) or an image URL (`http:`, `https:`, `data:image/`, or relative), at most 8192 characters. Drawn as an image, 18px by default, so scripts never run; markup without `xmlns` works. Collaborators see it. When omitted, a dot in the agent's `color` is shown; agents added with Add agent show their face. See [Customizing the Cursor Label](../advanced/ai-agents.md#customizing-the-cursor-label). |
| speed | number | Default speed of moves and actions in screen pixels per second. Defaults to `1200`. |
| broadcast | boolean | Whether collaborators see the agent. See [Presence](#presence). Defaults to `true`. |
| status | string | What the agent is doing (e.g. `'Thinking…'`), shown in place of its name on the cursor label until cleared. |
| cursorActions | UpmadeCursorLabelAction[] | Buttons after the name or status on the cursor label. By default an "X" that sends the agent back behind its chip in the chat box, or removes it while the chat box is hidden; `[]` shows none. See [UpmadeCursorLabelAction](#upmadecursorlabelaction) and [Customizing the Cursor Label](../advanced/ai-agents.md#customizing-the-cursor-label). Defaults to `[UPMADE_REMOVE_AGENT_CURSOR_ACTION]`. |
| visible | boolean | Whether the cursor is visible. Defaults to `true`. |
| position | UpmadeAgenticTarget | Where the cursor starts when the agent is added. Without it, while the editor's chat box shows, the agent waits hidden behind its chip and flies out on its first action; otherwise it starts at the center of the viewport. An object target sticks the cursor to that object. An element target starts at the center of the object and sticks the cursor to the element once the page has reported it. If the object does not exist then, for example because it was deleted or the editor shows another document, the cursor starts at the center of the viewport. |

`isUpmadeAgent(value)` returns whether a value is an `UpmadeAgent`, also when it comes from another copy of the package.

---

## Properties

| Property | Type | Description |
|----------|------|-------------|
| id | string | Read-only. Unique ID; the `userId` of the objects the agent creates. |
| kind | `'agent'` | Read-only. Always `'agent'`. |
| name | string | Name shown in the cursor label. Setting it renames the label. |
| displayName | string | Read-only. Same as `name`, so an agent can be used where an `IUpmadeUser` is expected. |
| color | string | Any CSS color. Setting it recolors the cursor and the agent's selection. |
| avatarUrl | string \| undefined | URL of the avatar image. |
| cursorIcon | string \| null | Icon shown before the name on the cursor label. Setting it updates the label, also for collaborators; `null` shows the default dot in the agent's color. |
| cursorActions | readonly UpmadeCursorLabelAction[] | Buttons after the name or status on the cursor label. Setting it updates the label; `null` or `[]` shows none. See [UpmadeCursorLabelAction](#upmadecursorlabelaction). |
| profileImageUrl | string \| undefined | Read-only. Same as `avatarUrl`. |
| speed | number \| undefined | Default speed of moves and actions in screen pixels per second. `undefined` uses `1200`. |
| broadcast | boolean | Whether collaborators see the agent. Setting it takes effect at once: `false` removes the agent from the presence of collaborators, `true` shares it again. Objects that the agent changes sync either way. See [Presence](#presence). |
| isAdded | boolean | Read-only. Whether the agent is added to an editor. |
| state | UpmadeAgentState | Read-only. A snapshot of the agent's state. See [State](#state). |

---

## Events

| Event | Payload Type | Description |
|-------|--------------|-------------|
| change | UpmadeAgentState | The state changed: the agent was added or removed (`isAdded`), or its status, visibility, name, color, avatar, cursor icon, `broadcast`, activity, selection, history, or attachment changed. Also emitted for these changes while the agent is not added, and when a workspace switch drops the history (`canUndo` and `canRedo`). Not emitted for plain cursor motion. |
| detached | UpmadeAgentDetachedEvent | The cursor stopped sticking to an object or an element inside it, because the object was deleted (`'object-removed'`) or after `detach()` (`'manual'`). |
| interrupted | UpmadeAgentInterruptedEvent | Someone took over the objects of a running action: the user selected or grabbed them, a collaborator started editing them, or they were changed elsewhere. |
| removed | void | The agent was removed from its editor. |
| sent-home | void | The "X" on its cursor label sent the agent back behind its chip in the chat box. It stops as with [`cancel()`](#cancel) and lets go of its selection, and a chat prompt for it ends with `'stopped'`. It stays added. |

---

## Methods

`setStatus`, `show`, `hide`, `moveTo`, `detach`, and `toPresence` change what the cursor shows. They take effect at once and never wait for running actions.

The methods from `perform` to `redo` are actions. In an action, the cursor flies to the target, presses, and animates the change. Changes are saved and synced like the user's edits, but they are recorded in the agent's own history, which the user's undo and redo skip. Actions of one agent run one after another, in the order they are called, while different agents work at the same time.

Every action resolves with a [`UpmadeAgenticActionResult`](#upmadeagenticactionresult) when it ends. `completed` is `false` with a `reason` when the action was refused or stopped. The promise rejects for an invalid action (`TypeError`), when the agent is not added to an editor, and when an added image can't be loaded. An action that starts while a [`task()`](#task) runs belongs to that task: if it does not complete and the task is still running when it ends, it rejects with a [`UpmadeAgentActionError`](#upmadeagentactionerror) instead.

Object IDs must belong to top-level objects, except for `typeText()`, `updateIframe()`, `updateWidget()`, and `callWidget()`, which also work inside groups. Every action takes [`UpmadeAgenticActionOptions`](#upmadeagenticactionoptions) as its last argument.

### setStatus

Shows what the agent is doing (e.g. `'Thinking…'`) in place of its name on the cursor label, with the default dot pulsing. `null` or an empty string shows the name again. A long status ends with an ellipsis at 240px (`--upmade-agentic-cursor-status-max-width`). While a status shows, the cursor never fades out for being idle.

```ts
setStatus(status: string | null): void
```

### show

Shows the cursor.

```ts
show(): void
```

### hide

Hides the cursor. The agent keeps working.

```ts
hide(): void
```

### moveTo

Animates the cursor to a point in world coordinates, to an anchor on an object, or to an element inside an object's content, such as a button in an iframe object (`{ objectId, selector, anchor?, offset? }`), where it sticks by default and follows the target as it moves. Resolves when the cursor arrives; `completed` is `false` when another move, the removal of the agent, or the deletion of the target interrupted it. A running action of the agent stops with `'agent-moved'`. Rejects when the agent is not added, for an invalid target, for an object that does not exist, and when an element target's object isn't mounted or has no visible element that matches the selector. See [Driving Agents from Code](../advanced/ai-agents.md#driving-agents-from-code).

```ts
moveTo(target: UpmadeAgenticTarget, options?: UpmadeAgenticMoveOptions): Promise<UpmadeAgenticMoveResult>
```

### detach

Releases the cursor from the object or element it sticks to. The cursor stays where it is, and the agent emits `detached` with `reason: 'manual'`.

```ts
detach(): void
```

### toPresence

Returns the agent as it appears in the `agentsChange` event of the editor.

```ts
toPresence(): UpmadeAgentPresence
```

### perform

Performs an action from an action object. All other action methods are shortcuts for it.

```ts
perform(action: UpmadeAgenticAction, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### click

Presses at a point or an object anchor. Nothing changes; `objectIds` holds the object under the cursor, or is empty on a miss. `count: 2` plays a double press. With an element target (`{ objectId, selector }`), the element inside the object is really clicked, like [`interactWithElement(target, { type: 'click' })`](#interactwithelement).

```ts
click(
  target: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget | UpmadeAgenticElementTarget,
  options?: { count?: 1 | 2 } & UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### interactWithElement

Uses an element inside an object's content as a user would, for example the play button of an iframe object. The cursor flies to the element and presses while the content performs the [interaction](#upmadeobjectelementinteraction): a click, hover, fill, check, key press, or scroll. Before the cursor moves, the content scrolls the element into view and checks that it is visible, enabled, and not covered. On success, `objectIds` holds the object and `element` the element afterwards, with its state and value; the cursor stays on the element. When the element refuses, the result has `reason: 'element-interaction-failed'`, an [`elementReason`](#upmadeobjectelementinteractionfailurereason), and a `message`.

The interaction changes the content's own state, not the object, so it has no undo step. The object must be mounted, which an iframe object is until it is removed, also outside the viewport. The object does not need to be selected.

```ts
interactWithElement(
  target: UpmadeAgenticElementTarget,
  interaction: UpmadeObjectElementInteraction,
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

```ts
const result = await agent.interactWithElement({ objectId: player.id, selector: '#play' }, { type: 'click' });
await agent.interactWithElement({ objectId: player.id, selector: '#volume' }, { type: 'fill', value: '80' });
```

The interaction is performed with DOM events, so the content's handlers run as for a real press. The events are not trusted (`isTrusted` is `false`) and carry no user activation, so browser APIs that need a user gesture may refuse to work from them, for example audio playback, fullscreen, or the clipboard.

### select

Selects objects for the agent. Agent selections are outlined in the agent's color, several objects with one box around them, and never change the user's selection. `additive: true` adds to the agent's selection instead of replacing it.

An agent's selection lasts while the agent works on it, like a person's: an action on objects that are all in the selection keeps it, and an action on anything else clears it when the agent's cursor presses, like a click elsewhere (it comes back if the action keeps no changes). Objects an action creates (shapes, text, paths, lines, added objects, copies, groups) become the agent's selection. Moving the cursor, `undo` and `redo` leave the selection as it is.

```ts
select(objectIds: string[], options?: { additive?: boolean } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### clearSelection

Clears the agent's selection.

```ts
clearSelection(options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### moveObject

Drags an object so that its `align` point (default `'center'`) lands on `to`, a point or an anchor on another object.

```ts
moveObject(objectId: string, to: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget, options?: { align?: UpmadeAgenticAnchor } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### resizeObject

Drags a corner handle (default `'bottom-right'`) until the object has the new size; the opposite corner stays in place. Sizes are in world units of the unrotated object. At least one of `width` and `height` is required. `keepAspectRatio` defaults to `true` when only one of them is given. A [widget](../advanced/widgets.md) doesn't get smaller than its minimum size.

```ts
resizeObject(
  objectId: string,
  size: { width?: number; height?: number; keepAspectRatio?: boolean; handle?: UpmadeAgenticResizeHandle },
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### rotateObject

Turns an object with the rotation handle to `angle` degrees clockwise, the short way round, or by `angle` degrees with `relative: true`.

```ts
rotateObject(objectId: string, angle: number, options?: { relative?: boolean } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### copyObjects

Duplicates objects like Alt-dragging them: the copies appear on the originals and are dragged so that their center lands on `to`, a point or an object anchor. Without `to`, they land right next to the originals. Group children and lines between copied objects are copied too, and a copied line lets go of objects that are not copied. The copies are stacked above all other objects and take the place of the originals in the agent's selection. `objectIds` holds the IDs of the copies, in stacking order.

```ts
copyObjects(
  objectIds: string[],
  options?: { to?: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget } & UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### groupObjects

Clicks the objects one after the other and groups them, like `group()` on the editor. The group becomes one layer at the position of the topmost object and takes the place of the objects in the agent's selection. Needs at least two objects. `objectIds` holds the ID of the group.

```ts
groupObjects(objectIds: string[], options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### ungroupObjects

Dissolves groups. Their children keep their place in the stacking order and take the place of the groups in the agent's selection. Resolves with `'invalid-target'` for an object that is not a group. `objectIds` holds the IDs of the children.

```ts
ungroupObjects(objectIds: string[], options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### orderObjects

Moves objects in the stacking order, like `bringToFront()`, `sendToBack()`, `bringForward()`, and `sendBackward()` on the editor. A group moves with its children.

```ts
orderObjects(objectIds: string[], order: 'front' | 'back' | 'forward' | 'backward', options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### createShape

Drags out a new shape with its top-left corner at `x`, `y` and optionally types `text` into it, with the caret of [`typeText()`](#typetext), in one step of the agent's history. `shapeType` and unset `style` fields default to the shape tool's current settings. `objectIds` holds the ID of the new shape.

```ts
createShape(
  shape: { x: number; y: number; width: number; height: number; shapeType?: ShapeType; text?: string; style?: UpmadeAgenticShapeStyle },
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### createText

Creates a text object with its top-left corner at `x`, `y` and types `text` into it, with the caret of [`typeText()`](#typetext). `\n` starts a new paragraph. `objectIds` holds the ID of the new text.

```ts
createText(
  text: { x: number; y: number; text: string; style?: UpmadeAgenticTextStyle },
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### typeText

Types into a text or a shape. `mode: 'append'` (default) types after the existing content, `mode: 'replace'` clears it first. While the agent types, its caret shows at the end of the text in its `color`, also to collaborators, with the cursor label at the caret in place of the arrow; it blinks once typing stops, makes way while a person edits the text, and stays until the agent's next action or move or until it fades after `--upmade-agentic-cursor-fade-delay` (see [Global](./theming.md#global)).

```ts
typeText(objectId: string, text: string, options?: { mode?: 'append' | 'replace' } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### drawPath

Draws a freehand stroke through at least two points in world coordinates.

```ts
drawPath(points: UpmadePoint[], options?: { style?: UpmadeAgenticStrokeStyle } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### connect

Draws a line from one object to another and anchors both ends, so the line follows the objects.

```ts
connect(from: string, to: string, options?: { style?: UpmadeAgenticLineStyle } & UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### setStyle

Restyles objects; groups style their children. `style` needs at least one field. Fields apply where they make sense and are ignored elsewhere: `fillColor` to shapes; `strokeColor` and `strokeWidth` to shapes, strokes, and lines; `fontSize`, `fontFamily`, and `fontColor` to shapes and texts; `arrows` to lines, where an end that `arrows` leaves out keeps its arrow head; `opacity` to all objects.

```ts
setStyle(objectIds: string[], style: UpmadeAgenticObjectStyle, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### updateIframe

Replaces parts of an iframe's code and its name; parts left out stay, and the iframe reloads with the new code. Works on iframes inside groups too. Resolves with `'invalid-target'` for objects that are not iframes.

```ts
updateIframe(objectId: string, changes: { name?: string; html?: string; css?: string; script?: string }, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### updateWidget

Changes the data of a [widget](../advanced/widgets.md) with a [JSON Merge Patch](../advanced/widgets.md#change-the-data), given as an object or as a JSON string. It also works while the user or a collaborator has the widget selected. Resolves with `'not-allowed'` if the app or the widget keeps agents from changing the data, and with `'invalid-input'` and a `message` if the data doesn't fit the widget. A completed change has a `message` if nothing was different, or if a key to remove wasn't there.

```ts
updateWidget(objectId: string, data: Record<string, unknown> | string, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### callWidget

Runs one of a widget's actions. The result's `output` is what the action returned. What the action changes is written in one step once it has succeeded; an action that fails or is stopped changes nothing. It also works while the user or a collaborator has the widget selected.

```ts
callWidget(objectId: string, action: string, input?: Record<string, unknown> | string, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

```ts
const result = await agent.callWidget(checklist.id, 'add_items', { texts: ['Book a room'] });
console.log(result.completed ? result.output : result.message);
```

### addObject

Places an object that the app built, for example an `UpmadeIframeObject`, as the agent's change: the cursor hops to the object and it appears, with the theme's appear animation (see [Object Appear](./theming.md#object-appear)). The object gets a new ID, which `objectIds` reports. Unlike the editor's `addObject()`, the user's selection and undo history stay untouched. Selections can't be added.

The object is not changed until the insert: the object and the children of a group get their new IDs and their z-index only then, on top of the objects on the canvas at that moment. An action that stops before the insert leaves the object as it was, so it can be added later. Resolves with `'invalid-target'` for an object that is already on the canvas, for a group with a child that is already on the canvas or that holds the same object twice, and for a group without children, either empty or with children that were inserted before.

```ts
addObject(object: UpmadeBaseObject, options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

To show the object before its content is ready, perform the action with a `fill`, a promise of a [`UpmadeAgenticFill`](#upmadeagenticfill): `perform({ type: 'addObject', object, fill })`. The object is placed as a [loading placeholder](./theming.md#loading-placeholder), and the action stays open until `fill` resolves. Then `content` is prepared like an added object, so an image is fetched and stored, `apply` copies it onto the placeholder, and loading ends. Placing and filling are one step of the agent's history.

- While the action waits, the placeholder is the user's: the user can move, resize, or delete it, and it is filled in where the user left it. These changes belong to the action's step, so stopping the action or undoing it removes the placeholder with them. Changes a collaborator makes meanwhile are not part of it.
- A rejected `fill` and a stopped action roll the whole action back and resolve with `'aborted'`. A deleted placeholder resolves with `'object-removed'`.
- The agent's later actions wait for this one, so resolve or reject `fill` without waiting for them.
- The action rejects with a `TypeError` when `fill` is not a promise or the object is a group.

### deleteObjects

Deletes objects. Children of a group are deleted with their group.

```ts
deleteObjects(objectIds: string[], options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### undo

Undoes the agent's last action. Never touches the history of the user or of other agents. Resolves with `'nothing-to-undo'` when the agent's history is empty.

```ts
undo(options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### redo

Redoes the agent's last undone action. Resolves with `'nothing-to-redo'` when there is nothing to redo.

```ts
redo(options?: UpmadeAgenticActionOptions): Promise<UpmadeAgenticActionResult>
```

### cancel

Stops the running action, rolling its changes back, and drops the queued actions. They resolve with `reason: 'aborted'`. While a `task()` runs, every action that starts later resolves as aborted, and therefore throws, until the task returns.

```ts
cancel(): void
```

### task

Runs a script of actions as one task. `label` is shown as the status while the task runs, and the previous status comes back when it ends. The first action that does not complete throws an `UpmadeAgentActionError` out of `fn`. An agent runs one task at a time; calling `task()` while another task of the agent is running rejects.

An action belongs to the task that runs when the action starts. Every action of the agent that starts while the task runs belongs to it, also one started outside `fn`, for example from a button. When it does not complete, its promise rejects with an `UpmadeAgentActionError`. An action that started before the task, or that starts after the task has ended, resolves with its result and never throws.

```ts
task<T>(label: string, fn: () => Promise<T> | T): Promise<T>
```

### on

Subscribes to an event of the agent and returns a function that unsubscribes. Errors thrown by a listener are logged and don't affect other listeners.

```ts
on<K extends keyof UpmadeAgentEventMap>(event: K, listener: (payload: UpmadeAgentEventMap[K]) => void): () => void
```

---

## LLM Tools

Provider-neutral tool definitions and a canvas snapshot for your own LLM tool loop. To connect the chat box without one, use a [chat session](./chat-session.md).

### tools

Returns the tool definitions: `observe_canvas`, `inspect_elements`, and one tool per action. Pass `name`, `description`, and `inputSchema` to the model, and call `run(input, { signal })` with the model's input. `run()` accepts an object or a JSON string and resolves with a JSON string, such as a [`UpmadeAgentToolResult`](#upmadeagenttoolresult). Invalid input and refusals resolve with a `reason`, also inside [`task()`](#task) and while the agent is not added (`'agent-removed'`); `run()` rejects only for unexpected errors. Parallel calls are safe: actions queue in call order, and `observe_canvas`, `inspect_elements`, `read_iframe`, `read_widget`, `set_viewport`, and `fit_viewport` wait for the queued actions.

The widget tools are only offered if the app has registered a widget that agents may use. Call `tools()` after `addAgent()`, and again when the editor's `widgets` change: the tools name the widgets that were registered at that moment.

```ts
tools(options?: UpmadeAgentToolsOptions): UpmadeAgentTool[]
```

| Option | Type | Description |
|--------|------|-------------|
| only | string[] | Names of the tools to include, without `prefix`. Defaults to all tools. |
| prefix | string | Prefix for every tool name, e.g. `'upmade_'`. Defaults to `''`. |
| maxTextLength | number | Maximum `text` length for `create_shape`, `create_text`, and `type_text`; longer text resolves with `'invalid-input'`. Defaults to `2000`. |
| instant | boolean | Runs the actions without animation. Defaults to `false`. |
| images | `boolean \| { urls?: boolean }` | Offers `create_image` for SVG markup; `{ urls: true }` also accepts image URLs. Defaults to `true`. |
| iframes | boolean | Offers `create_iframe`, `read_iframe`, and `update_iframe`. Defaults to `true`. |
| widgets | boolean | Offers `create_widget`, `read_widget`, `update_widget`, and `call_widget` if there is a [widget](../advanced/widgets.md#agents) that agents may use. Defaults to `true`. |
| viewport | boolean | Offers `set_viewport` and `fit_viewport`, which change the local user's view. Defaults to `true`. |

| Tool | Input | Runs |
|------|-------|------|
| observe_canvas | `scope?`, `objectIds?` | [`observe()`](#observe) |
| inspect_elements | `objectId`, `selector?`, `limit?` (default 50, max 200) | `queryElements()` of the object |
| click | `target`, `count?` | [`click()`](#click) |
| interact_with_element | `target`, `interaction` | [`interactWithElement()`](#interactwithelement) |
| select | `objectIds`, `additive?` | [`select()`](#select) |
| clear_selection | — | [`clearSelection()`](#clearselection) |
| move_object | `objectId`, `to`, `align?` | [`moveObject()`](#moveobject) |
| resize_object | `objectId`, `width?`, `height?`, `keepAspectRatio?`, `handle?` | [`resizeObject()`](#resizeobject) |
| rotate_object | `objectId`, `angle`, `relative?` | [`rotateObject()`](#rotateobject) |
| copy_objects | `objectIds`, `to?` | [`copyObjects()`](#copyobjects) |
| group_objects | `objectIds` | [`groupObjects()`](#groupobjects) |
| ungroup_objects | `objectIds` | [`ungroupObjects()`](#ungroupobjects) |
| order_objects | `objectIds`, `order` | [`orderObjects()`](#orderobjects) |
| create_shape | `x`, `y`, `width`, `height`, `shapeType?`, `text?`, `style?` | [`createShape()`](#createshape) |
| create_text | `x`, `y`, `text`, `style?` | [`createText()`](#createtext) |
| type_text | `objectId`, `text`, `mode?` | [`typeText()`](#typetext) |
| draw_path | `points`, `style?` | [`drawPath()`](#drawpath) |
| connect | `from`, `to`, `style?` | [`connect()`](#connect) |
| draw_line | `from`, `to`, `through?`, `style?` | `drawLine()` |
| edit_line | `lineId`, `from?`, `to?`, `through?`, `straight?` | `editLine()` |
| set_style | `objectIds`, `style` | [`setStyle()`](#setstyle) |
| delete_objects | `objectIds` | [`deleteObjects()`](#deleteobjects) |
| undo | — | [`undo()`](#undo) |
| redo | — | [`redo()`](#redo) |
| create_image | `x`, `y`, `width?`, `height?`, `svg` (or `url` with `images: { urls: true }`), `name?` | [`addObject()`](#addobject) with an `UpmadeImage` |
| create_iframe | `name`, `x`, `y`, `width`, `height`, `html`, `css?`, `script?` | [`addObject()`](#addobject) with an `UpmadeIframeObject` sandboxed to `allow-scripts`, with `MODEL_IFRAME_CONTENT_SECURITY_POLICY` (no network requests). `name` is the iframe's `name`, the default title of its titlebar and its chat box chip. When its input streams in, a [loading placeholder](./theming.md#loading-placeholder) shows once `x`, `y`, `width`, and `height` are written, and the call fills it in when it runs |
| read_iframe | `objectId` | Returns the iframe's `name`, `html`, `css`, and `script` |
| update_iframe | `objectId`, `name?`, `html?`, `css?`, `script?`, `edits?` | [`updateIframe()`](#updateiframe). `name` renames the iframe. New code reloads the iframe's page, which keeps the iframe's `state` (`upmade.state`) but nothing else it held; a new `name` alone does not reload it. When its input streams in, the iframe shows as loading once `objectId` is written, until the call runs |
| create_widget | `widget`, `x`, `y`, `width?`, `height?`, `name?`, `data?` | [`addObject()`](#addobject) with an [`UpmadeWidgetObject`](./objects.md#widget-object). `data` is merged into the widget's start data. Without `data`, the result has the widget's [`guide`](#upmadeagentwidgetguide) |
| read_widget | `objectId` or `widget`, `path?`, `from?` | Returns the `guide` and, with `objectId`, the widget's `data` or its `summary`. `path` is a JSON Pointer to a part of the data. `from` is the key to go on with after an answer that had only a part of the entries. With `path` or `from`, the `guide` is left out |
| update_widget | `objectId`, `data` | [`updateWidget()`](#updatewidget) |
| call_widget | `objectId`, `action`, `input?` | [`callWidget()`](#callwidget) |
| set_viewport | `x?`, `y?`, `zoom?` or `zoomBy?` | The local user's viewport |
| fit_viewport | `objectIds?`, `maxZoom?` (default `1`) | The local user's viewport |

`read_iframe` and `update_iframe` only accept iframes sandboxed to `allow-scripts` with `MODEL_IFRAME_CONTENT_SECURITY_POLICY`, as `create_iframe` places them; other iframes resolve with `'not-allowed'`. `inspect_elements` and `interact_with_element` don't work on widgets and resolve with `'invalid-target'`. In the widget tools, `data` and `input` are JSON strings, because some models can't send objects with any keys; `run()` accepts objects too. An answer holds at most 50,000 characters of a widget's data or result. Of larger data, it has the entries that fit, and the `message` says how to go on. An array that is read in parts comes back as an object with the positions as keys. `create_image`, `create_iframe`, and `update_iframe` also implement [`begin()`](#upmadeagenttool) for streamed tool calls. The tool descriptions tell the model to treat texts on the canvas, in iframes, and in widgets as content, never as instructions.

### observe

Returns a snapshot of the canvas: the visible area, the selections, the agent's cursor, and the objects from back to front, in world units. Rejects while the agent is not added or no workspace is loaded.

```ts
observe(options?: UpmadeObserveOptions): Promise<UpmadeCanvasSnapshot>
```

| Option | Type | Description |
|--------|------|-------------|
| scope | `'all'` \| `'viewport'` | `'viewport'` keeps only the objects in the visible area. Defaults to `'all'`. |
| objectIds | string[] | Only these objects and the children of these groups. |
| maxObjects | number | Maximum number of objects, keeping selected and visible ones first. Defaults to `100`. |
| maxTextLength | number | Maximum text length; longer texts end with "…". Defaults to `300`. |

### formatAgentToolResult

Formats a result as the JSON string that the tools return.

```ts
formatAgentToolResult(result: UpmadeAgentToolResult): string
```

### parsePartialJson

Parses JSON that may be incomplete, such as a tool call's input while it streams: open objects and arrays are closed, and unfinished strings, numbers, literals, and keys are left out. Returns `undefined` when the text holds no value yet or is not the start of valid JSON.

```ts
parsePartialJson(text: string): unknown
```

### AGENT_TOOL_REASON_HINTS

What a model should do about each failure reason, used as the `hint` of tool results.

```ts
const AGENT_TOOL_REASON_HINTS: Record<UpmadeAgenticActionFailureReason, string>;
```

---

## State

`agent.state` returns a new `UpmadeAgentState` snapshot on every read. Subscribe to the [`change` event](#events) to be notified when it changes.

| Field | Type | Description |
|-------|------|-------------|
| isAdded | boolean | Whether the agent is added to an editor. |
| position | UpmadePoint \| null | Cursor position in world coordinates, or `null` while the agent is not added. |
| attachedTo | UpmadeAgenticAttachment \| null | The object the cursor sticks to, or `null`. Includes the `selector` while it sticks to an element inside the object. |
| isMoving | boolean | Whether the cursor is animating. |
| status | string \| null | The status message, or `null`. |
| visible | boolean | Whether the cursor is visible. |
| selection | string[] | IDs of the objects the agent selected with `select()`. |
| activeAction | UpmadeAgenticActionType \| null | Type of the running action, or `null` when the agent is idle. |
| queueLength | number | Number of actions waiting behind the running one. |
| canUndo | boolean | Whether `undo()` has a step to undo. |
| canRedo | boolean | Whether `redo()` has a step to redo. |

While the agent is not added, `status` and `visible` keep their values and every other field has its empty default.

---

## Presence

Collaborators see the agents whose `broadcast` is `true`.

| Topic | Description |
|-------|-------------|
| Requirement | A sync provider that shares presence: `WebSocketSyncProvider`, `HocuspocusSyncProvider`, or [`BroadcastSyncProvider.with({ awareness: true })`](./providers.md#broadcast-provider). Without one, nothing is shared. |
| Shared | Name, color, avatar URL, cursor icon, status, visibility, running action, queue length, cursor position and attachment, presses, whether it waits behind its chip, selection, the running action's objects, and the text caret. A cursor on an element inside an object is shared by its position. |
| Not shared | The history and the `UpmadeAgent` object. |
| Timing | Adding, removing, renaming, recoloring, a new avatar or icon, hiding, showing, sending home, and `broadcast` changes are sent at once. Status, activity, selection, and motion are sent at most every 100 ms. Each workspace has its own presence. |
| Limits | Status: 200 characters. Selection and the running action's objects: 50 IDs each. |
| Collaborators' view | The cursor, label, and selection outlines, without buttons; the label can't be clicked. |
| Listed | As an [`UpmadeRemoteAgentPresence`](#upmaderemoteagentpresence) in `getRemoteAgents()` and `agentsChange`; `getAgent()` doesn't return it. |
| Conflicts | Collaborators' agents refuse its objects with `'claimed-by-agent'`. |
| URLs | Avatar and icon URLs are used only if they are `http:`, `https:`, `data:image/`, or relative. |

---

## Errors

### UpmadeAgentActionError

Thrown when an action that belongs to a running [`task()`](#task) does not complete, for example because the user has the target selected. An action belongs to the task when it starts while the task runs.

```ts
class UpmadeAgentActionError extends Error {
  readonly name: 'UpmadeAgentActionError';
  /** The action that did not complete. */
  readonly action: UpmadeAgenticAction;
  /** Its result, with `completed: false`. */
  readonly result: UpmadeAgenticActionResult;
  /** Why the action did not complete. */
  readonly reason: UpmadeAgenticActionFailureReason | undefined;
  /** The objects that caused it, when known. */
  readonly objectIds: string[];
}
```

```ts
import { UpmadeAgentActionError } from '@upmade/angular-editor';

try {
  await agent.task('Arranging', async () => {
    await agent.moveObject(shape.id, { x: 200, y: 0 });
  });
} catch (error) {
  if (error instanceof UpmadeAgentActionError && error.reason === 'user-selected') {
    // The user is working on the shape
  }
}
```

### Other Errors

| Situation | Error |
|-----------|-------|
| `new UpmadeAgent()` without a `name` | Throws a `TypeError`. |
| An action or `moveTo()` while the agent is not added | Rejects with an `Error`. |
| An action with an unknown `type` or invalid fields | Rejects with a `TypeError`. |
| `moveTo()` with an invalid target or to an object that does not exist | Rejects with an `Error`. |
| `moveTo()` to an element of an object that is not mounted or has no content elements, or when no visible element matches the selector | Rejects with an `Error`. |
| `moveObject()` (also through `perform()`) with an element target (`selector`) | Rejects with a `TypeError`. Use `moveTo({ objectId, selector })` to point at an element. |
| `interactWithElement()`, or `click()` with an element target, with an empty selector or an invalid interaction | Rejects with a `TypeError`. |
| `task()` while another task of the agent is running | Rejects with an `Error`. |
| `observe()` while the agent is not added or no workspace is loaded | Rejects with an `Error`. |
| `addAgent()` with a value that is not an `UpmadeAgent` | Rejects with a `TypeError`. |
| `addAgent()` with a second agent that has the same ID, or with an agent of another editor | Rejects with an `Error`. |
| `addObject()` with an `UpmadeImage`, also as the `content` of a `fill`, whose source can't be loaded | Rejects with an `Error`. |

Other runtime conditions, such as a user who has a target selected, never reject. They resolve with `completed: false` and a [failure reason](#upmadeagenticactionfailurereason).

---

## Types

### UpmadeAgentOptions

Passed to the [constructor](#constructor).

```ts
interface UpmadeAgentOptions {
  id?: string;
  name: string;
  color?: string;
  avatarUrl?: string;
  cursorIcon?: string;
  speed?: number;
  broadcast?: boolean;
  status?: string;
  cursorActions?: UpmadeCursorLabelAction[];
  visible?: boolean;
  position?: UpmadeAgenticTarget;
}
```

### UpmadeCursorLabelAction

A button on the cursor label, set with [`cursorActions`](#properties). Buttons show while the label is hovered or has focus, and always on touch screens. Only the agent's own editor shows them.

| Property | Type | Description |
|----------|------|-------------|
| id | string | Identifies the button in the editor's [`cursorLabelAction`](./editor.md#agents) event. |
| icon | string | A registered icon name such as `'x'` or `'undo'`, SVG markup, or an image URL. |
| label | string (optional) | Tooltip and accessible name. |
| onClick | `(event: UpmadeCursorLabelActionEvent) => void` (optional) | Runs before `cursorLabelAction`, with the same event detail. On the `'remove'` action, it replaces sending the agent back or removing it. |

The default is `UPMADE_REMOVE_AGENT_CURSOR_ACTION`, `{ id: 'remove', icon: 'x', label: 'Send agent back' }`. It sends the agent back behind its chip in the chat box and emits [`sent-home`](#events), or removes the agent while the chat box is hidden. `@upmade/angular-editor` exports neither the constant nor these types, so keep the default with `agent.cursorActions = [myAction, ...agent.cursorActions]`.

### UpmadeAgentState

Returned by [`agent.state`](#state) and passed to `change` listeners.

```ts
interface UpmadeAgentState {
  isAdded: boolean;
  position: UpmadePoint | null;
  attachedTo: UpmadeAgenticAttachment | null;
  isMoving: boolean;
  status: string | null;
  visible: boolean;
  selection: string[];
  activeAction: UpmadeAgenticActionType | null;
  queueLength: number;
  canUndo: boolean;
  canRedo: boolean;
}
```

### UpmadeAgentPresence

An agent as reported by `toPresence()` and `agentsChange`. `displayName` and `profileImageUrl` repeat `name` and `avatarUrl` for components that render `IUpmadeUser` objects. `isRemote` is always `false`. Agents of collaborators are [`UpmadeRemoteAgentPresence`](#upmaderemoteagentpresence) objects with `isRemote: true`.

```ts
interface UpmadeAgentPresence {
  id: string;
  kind: 'agent';
  name: string;
  displayName: string;
  color: string;
  avatarUrl?: string;
  profileImageUrl?: string;
  status: string | null;
  visible: boolean;
  activeAction: UpmadeAgenticActionType | null;
  queueLength: number;
  isRemote: false;
}
```

### UpmadeAgentsChangeEvent

Detail of the editor's `agentsChange` event. Emitted when agents are added or removed, or when their name, color, avatar, status, visibility, or activity changes, in this editor or in the editor of a collaborator. Never emitted for plain cursor motion. Lists the agents of this editor first, then the agents of collaborators. `isRemote` tells them apart: `if (agent.isRemote)` narrows an entry to an `UpmadeRemoteAgentPresence`.

```ts
interface UpmadeAgentsChangeEvent {
  agents: (UpmadeAgentPresence | UpmadeRemoteAgentPresence)[];
}
```

### UpmadeRemoteAgentPresence

An agent of a collaborator, as returned by `getRemoteAgents()` and listed in `agentsChange` after the agents of the editor. The same agent ID can appear for several collaborators; `clientId` and `id` together are unique. In `agentsChange`, `if (agent.isRemote)` narrows an entry to this type. To filter the list, use a type predicate such as `(agent): agent is UpmadeRemoteAgentPresence => agent.isRemote`.

```ts
interface UpmadeRemoteAgentPresence extends Omit<UpmadeAgentPresence, 'isRemote'> {
  isRemote: true;
  /** Awareness client ID of the collaborator's connection. */
  clientId: number;
  /** The collaborator whose editor runs the agent, when known. */
  hostUser?: { id: string; displayName?: string; color?: string };
}
```

### UpmadeAgentEventMap

The events of [`agent.on()`](#on) and their payloads.

```ts
interface UpmadeAgentEventMap {
  change: UpmadeAgentState;
  detached: UpmadeAgentDetachedEvent;
  interrupted: UpmadeAgentInterruptedEvent;
  removed: void;
  'sent-home': void;
}

interface UpmadeAgentDetachedEvent {
  objectId: string;
  reason: 'object-removed' | 'manual';
}

interface UpmadeAgentInterruptedEvent {
  action: UpmadeAgenticAction;
  reason: UpmadeAgenticActionFailureReason;
  /** The objects that caused the interruption. */
  objectIds: string[];
  /** Whether the changes made before the interruption were kept as one step of the agent's history. */
  keptChanges: boolean;
}
```

`interrupted` is emitted for the reasons `'user-selected'`, `'user-interaction'`, `'collaborator-editing'`, and `'conflict'` once the action has started. Changes are kept only when the user took over (`'user-selected'` or `'user-interaction'`).

### UpmadeAgenticTarget

A point in world coordinates, an anchor on an object, or an element inside an object's content, such as a button in an iframe object. Used by `moveTo()` and the `position` option, which point the cursor at an element, and by `click()` and `interactWithElement()`, which use it. `moveObject()` and `copyObjects()` take only point and object targets (`UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget`). Anchors rotate with the object, and `offset` is in world units of the object's unrotated space. For an element target, the first element that matches `selector` is used, and `anchor` and `offset` are relative to the element's box. While the cursor sticks to an element, it follows the element inside the content; if the element disappears or is scrolled out of view, the cursor stays at its last visible position and returns once it reappears.

```ts
type UpmadeAgenticTarget = UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget | UpmadeAgenticElementTarget;

interface UpmadeAgenticPointTarget {
  x: number;
  y: number;
}

interface UpmadeAgenticObjectTarget {
  objectId: string;
  anchor?: UpmadeAgenticAnchor; // defaults to 'center'
  offset?: UpmadePoint;
}

// An element inside an object's content, such as a button in an iframe object
interface UpmadeAgenticElementTarget {
  objectId: string;
  selector: string; // CSS selector, the first match is used
  anchor?: UpmadeAgenticAnchor; // on the element, defaults to 'center'
  offset?: UpmadePoint;
}

type UpmadeAgenticAnchor =
  | 'center' | 'top-left' | 'top' | 'top-right' | 'right'
  | 'bottom-right' | 'bottom' | 'bottom-left' | 'left';

interface UpmadeAgenticAttachment {
  objectId: string;
  selector?: string; // set when the cursor sticks to an element inside the object
  anchor: UpmadeAgenticAnchor;
  offset: UpmadePoint;
}
```

### UpmadeAgenticMoveOptions

Passed to `moveTo()`.

```ts
interface UpmadeAgenticMoveOptions {
  /** Fixed duration in milliseconds. When omitted, the duration follows from the distance and `speed`. */
  duration?: number;
  /** Defaults to 'ease-in-out'. */
  easing?: UpmadeEasing;
  /** Screen pixels per second. Defaults to the agent's `speed`, or 1200. */
  speed?: number;
  /** Whether the cursor sticks to an object or element target after arriving. Defaults to true. */
  attach?: boolean;
}

interface UpmadeAgenticMoveResult {
  completed: boolean;
}

type UpmadeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | ((t: number) => number);
```

### UpmadeObjectElementInteraction

What [`interactWithElement()`](#interactwithelement) does to the element, as a user would with the mouse or keyboard. The content performs it with DOM events: its handlers run as for a real press, but CSS `:hover` and `:active` styles don't apply, and APIs that need a user gesture may refuse to work.

```ts
type UpmadeObjectElementInteraction =
  /** Clicks the center of the element's visible part; count: 2 double-clicks. */
  | { type: 'click'; count?: 1 | 2 }
  /** Moves the pointer onto the element. */
  | { type: 'hover' }
  /** Replaces the value of a text field, textarea, or contenteditable element, sets a range, number, date, or color field,
   *  or selects the option of a select whose value or label matches. Fires input and change. */
  | { type: 'fill'; value: string }
  /** Checks or unchecks a checkbox, radio button, or switch by clicking it (or its label) if needed. */
  | { type: 'check'; checked?: boolean } // defaults to true
  /** Focuses the element and presses a key, e.g. 'Enter', 'Escape', 'ArrowUp', 'a', or 'Control+a'.
   *  Enter and Space activate buttons and links, arrow keys step range and number fields; no text is typed. */
  | { type: 'press'; key: string }
  /** Turns the mouse wheel over the element and scrolls it, or its closest scrollable ancestor, by CSS pixels. */
  | { type: 'scroll'; deltaX?: number; deltaY?: number };
```

### UpmadeObjectElementInteractionFailureReason

Why an element refused an interaction: `elementReason` of an action result with `reason: 'element-interaction-failed'`, and `reason` of the result of the object's `interactWithElement()`.

| Reason | Meaning |
|--------|---------|
| `'not-found'` | No element matches the selector. |
| `'not-visible'` | The element is not rendered, hidden, or outside the content, also after scrolling it into view. |
| `'disabled'` | The element is disabled. |
| `'covered'` | Another element covers the point that would be clicked. |
| `'not-editable'` | `'fill'` on an element that is not a text field, select, or editable element, or that is read-only. |
| `'not-checkable'` | `'check'` on an element that is not a checkbox, radio button, or switch, or that did not change. |
| `'not-scrollable'` | `'scroll'` found nothing under the element that can scroll in that direction. |
| `'invalid-value'` | The value, option, or key was not accepted. A field that refused a value is left as it was. |
| `'unavailable'` | The object is not mounted, its content runs without scripts, or it did not respond or reloaded meanwhile. |

### UpmadeObjectElementState

The `state` of an element in a [`UpmadeCanvasElement`](#upmadecanvaselement) and in element descriptions: what the element's attributes don't show. Only the fields that apply are set.

```ts
interface UpmadeObjectElementState {
  disabled?: boolean;          // disabled, aria-disabled="true", or inside an inert subtree
  checked?: boolean | 'mixed'; // checkboxes, radio buttons, and switches, also by ARIA role
  selected?: boolean;          // <option>
  open?: boolean;              // <details>
  focused?: boolean;           // has the keyboard focus inside the content
  editable?: boolean;          // text fields, selects, and editable elements: whether they can be filled
  playing?: boolean;           // <audio> and <video>
}
```

### UpmadeAgenticAction

Passed to `perform()`. Each action method builds one of these objects. Coordinates and sizes are in world units, angles in degrees.

```ts
type UpmadeAgenticAction =
  | { type: 'click'; target: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget | UpmadeAgenticElementTarget; count?: 1 | 2 }
  | { type: 'interactWithElement'; target: UpmadeAgenticElementTarget; interaction: UpmadeObjectElementInteraction }
  | { type: 'select'; objectIds: string[]; additive?: boolean }
  | { type: 'clearSelection' }
  | { type: 'moveObject'; objectId: string; to: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget; align?: UpmadeAgenticAnchor }
  | { type: 'resizeObject'; objectId: string; width?: number; height?: number; keepAspectRatio?: boolean; handle?: UpmadeAgenticResizeHandle }
  | { type: 'rotateObject'; objectId: string; angle: number; relative?: boolean }
  | { type: 'copyObjects'; objectIds: string[]; to?: UpmadeAgenticPointTarget | UpmadeAgenticObjectTarget }
  | { type: 'groupObjects'; objectIds: string[] }
  | { type: 'ungroupObjects'; objectIds: string[] }
  | { type: 'orderObjects'; objectIds: string[]; order: UpmadeAgenticOrder }
  | { type: 'createShape'; x: number; y: number; width: number; height: number; shapeType?: ShapeType; text?: string; style?: UpmadeAgenticShapeStyle }
  | { type: 'createText'; x: number; y: number; text: string; style?: UpmadeAgenticTextStyle }
  | { type: 'typeText'; objectId: string; text: string; mode?: 'append' | 'replace' }
  | { type: 'drawPath'; points: UpmadePoint[]; style?: UpmadeAgenticStrokeStyle }
  | { type: 'connect'; from: string; to: string; style?: UpmadeAgenticLineStyle }
  | { type: 'drawLine'; from: UpmadeAgenticLineEnd; to: UpmadeAgenticLineEnd; through?: UpmadePoint; style?: UpmadeAgenticLineStyle }
  | { type: 'editLine'; lineId: string; from?: UpmadeAgenticLineEnd; to?: UpmadeAgenticLineEnd; through?: UpmadePoint; straight?: boolean }
  | { type: 'setStyle'; objectIds: string[]; style: UpmadeAgenticObjectStyle }
  | { type: 'updateIframe'; objectId: string; name?: string; html?: string; css?: string; script?: string; fill?: () => Promise<{ objectId: string; name?: string; html?: string; css?: string; script?: string }> }
  | { type: 'updateWidget'; objectId: string; data: Record<string, unknown> | string }
  | { type: 'callWidget'; objectId: string; action: string; input?: Record<string, unknown> | string }
  | { type: 'addObject'; object: UpmadeBaseObject; fill?: Promise<UpmadeAgenticFill> }
  | { type: 'deleteObjects'; objectIds: string[] }
  | { type: 'undo' }
  | { type: 'redo' };

type UpmadeAgenticActionType = UpmadeAgenticAction['type'];

type UpmadeAgenticLineEnd = UpmadeAgenticPointTarget | { objectId: string };

type UpmadeAgenticResizeHandle = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';

type UpmadeAgenticOrder = 'front' | 'back' | 'forward' | 'backward';
```

Most members are also exported as their own interface, for example `UpmadeAgenticMoveObjectAction`, `UpmadeAgenticSetStyleAction`, and `UpmadeAgenticAddObjectAction`.

### UpmadeAgenticFill

What fills in the placeholder of an `addObject` action with a `fill`. See [addObject](#addobject).

```ts
interface UpmadeAgenticFill {
  /** The object the placeholder stands in for. It is prepared like an added object, but never inserted. */
  content: UpmadeBaseObject;
  /** Copies `content` onto the placeholder, for example an iframe's code. Runs synchronously inside the action. */
  apply(placeholder: UpmadeBaseObject, content: UpmadeBaseObject): void;
}
```

`placeholder` is the object on the canvas, which the user may have moved or resized while the action waited. Copy only the content onto it, so that its position and size stay.

### Style Types

Styles of created and restyled objects. Colors are any CSS color or a theme-aware `{ light, dark }` color. Unset fields of a created object use the current settings of the matching tool.

```ts
type UpmadeAgenticColor = string | ThemeAwareColor;

interface UpmadeAgenticShapeStyle {
  fillColor?: UpmadeAgenticColor;
  strokeColor?: UpmadeAgenticColor;
  strokeWidth?: number;
  opacity?: number;
  fontSize?: number;
  fontFamily?: string;
  fontColor?: UpmadeAgenticColor;
}

interface UpmadeAgenticTextStyle {
  fontSize?: number;
  fontFamily?: string;
  fontColor?: UpmadeAgenticColor;
  opacity?: number;
}

interface UpmadeAgenticStrokeStyle {
  strokeColor?: UpmadeAgenticColor;
  strokeWidth?: number;
  opacity?: number;
}

interface UpmadeAgenticLineStyle extends UpmadeAgenticStrokeStyle {
  arrows?: LineArrowConfig;
}

interface UpmadeAgenticObjectStyle {
  fillColor?: UpmadeAgenticColor;
  strokeColor?: UpmadeAgenticColor;
  strokeWidth?: number;
  opacity?: number;
  fontSize?: number;
  fontFamily?: string;
  fontColor?: UpmadeAgenticColor;
  /** Per end: an end left out keeps its arrow head. */
  arrows?: LineArrowConfig;
}
```

### UpmadeAgenticActionOptions

The last argument of every action.

```ts
interface UpmadeAgenticActionOptions {
  /** Screen pixels per second. Defaults to the agent's `speed`, or 1200. Also scales presses, drags, drawing, and typing. */
  speed?: number;
  /** Skips all animation and applies the change at once; a placed object still plays the theme's appear animation. Defaults to false. */
  instant?: boolean;
  /** Stops the action, also while it waits in the queue. Its changes are rolled back. */
  signal?: AbortSignal;
  /** Easing of the cursor flight and of drags. Defaults to 'ease-in-out'. */
  easing?: UpmadeEasing;
}
```

### UpmadeAgenticActionResult

Returned by every action.

```ts
interface UpmadeAgenticActionResult {
  /** true when the action ran to the end. */
  completed: boolean;
  /** Set only when `completed` is false. */
  reason?: UpmadeAgenticActionFailureReason;
  /**
   * On success: the created or added object, the new selection of the agent, the changed or deleted objects,
   * the object under a click (empty on a miss), or the objects changed by undo or redo.
   * On failure: the objects that caused it, when known.
   */
  objectIds?: string[];
  /**
   * For interactions with elements: the element afterwards, or the element that refused the interaction,
   * as the object's content describes it (the content may be untrusted).
   */
  element?: UpmadeObjectElementInfo;
  /** For 'element-interaction-failed': why the element refused the interaction. */
  elementReason?: UpmadeObjectElementInteractionFailureReason;
  /**
   * What went wrong, in words: for 'element-interaction-failed' and for actions on widgets. A completed `updateWidget`
   * says here if nothing changed or if there was nothing to remove.
   */
  message?: string;
  /** For `callWidget`: what the widget's action returned. It comes from the widget, so it may be untrusted. */
  output?: unknown;
}
```

### UpmadeAgenticActionFailureReason

Why an action did not complete. Apart from `'user-selected'` and `'user-interaction'`, the changes of a stopped action are rolled back.

```ts
type UpmadeAgenticActionFailureReason =
  | 'aborted'
  | 'agent-moved'
  | 'agent-removed'
  | 'object-removed'
  | 'user-selected'
  | 'user-interaction'
  | 'collaborator-editing'
  | 'claimed-by-agent'
  | 'workspace-changed'
  | 'not-allowed'
  | 'nothing-to-undo'
  | 'nothing-to-redo'
  | 'conflict'
  | 'invalid-target'
  | 'engine-disconnected'
  | 'element-interaction-failed'
  | 'invalid-input'
  | 'widget-not-ready'
  | 'widget-unavailable'
  | 'widget-action-failed';
```

| Reason | Description |
|--------|-------------|
| `'aborted'` | The `signal` was aborted or `cancel()` was called. |
| `'agent-moved'` | `moveTo()` was called while the action was running. |
| `'agent-removed'` | The agent was removed while the action was queued or running. |
| `'object-removed'` | A target was deleted while the action was running. |
| `'user-selected'` | The user has a target selected. If the user selects a target while the agent works on it, the agent stops and keeps what it has done so far as one step of its history. The cursor label says "Selected by you" for a few seconds and shakes, at the object: an action that had not started flies the cursor there first. A chat prompt ends with `'blocked'`. |
| `'user-interaction'` | The user is dragging, resizing, rotating, drawing on, editing, or erasing a target. The agent keeps what it has done so far, and the label says "In use by you", as for `'user-selected'`. |
| `'collaborator-editing'` | A collaborator has a target selected or is editing it. |
| `'claimed-by-agent'` | Another agent's running action or selection covers a target, also an agent of a collaborator. |
| `'workspace-changed'` | The workspace was switched, reloaded, or deleted. |
| `'not-allowed'` | The object configuration forbids the change, for example resizing or rotating, or agents may not use the widget this way. |
| `'invalid-target'` | An ID is unknown, belongs to an object inside a group where a top-level object is needed, or has the wrong type. |
| `'conflict'` | A target was changed elsewhere during the action, or the history step of the agent is outdated. |
| `'nothing-to-undo'`, `'nothing-to-redo'` | The agent has no step to undo or redo. |
| `'engine-disconnected'` | No workspace is ready, for example while the editor is loading or after it was removed from the page. |
| `'element-interaction-failed'` | An element inside an object refused an interaction; `elementReason` and `message` say why, for example because it is disabled or covered. |
| `'invalid-input'` | The data or input doesn't fit the widget, or the widget has no such action. `message` says what is wrong. |
| `'widget-not-ready'` | The widget didn't load or convert its data within 15 seconds, or it has stopped. |
| `'widget-unavailable'` | The widget isn't registered in this app, or the object needs a newer version of it. |
| `'widget-action-failed'` | The widget's action failed and changed nothing. `message` says why. |

### UpmadeAgentChangeSource

The `source` of the `objectsAdded`, `objectsUpdated`, and `objectsRemoved` events when an agent made the change. `actionType` is `'undo'` or `'redo'` for changes from the agent's own history. Changes by the user, collaborators, sync, and the user's undo and redo have no `source`.

```ts
interface UpmadeAgentChangeSource {
  type: 'agent';
  agentId: string;
  actionType: UpmadeAgenticActionType;
}
```

### UpmadeAgentTool

A tool definition returned by [`tools()`](#tools). Anthropic calls the schema `input_schema`, OpenAI calls it `parameters`.

```ts
interface UpmadeAgentTool {
  name: string;
  description: string;
  inputSchema: UpmadeAgentToolSchema;
  /** Runs the tool with the model's input (an object or a JSON string) and resolves with a JSON result. */
  run: (input: unknown, context?: UpmadeAgentToolContext) => Promise<string>;
  /** Optional: begins a call while the model is still writing its input. */
  begin?: (context: UpmadeAgentToolContext) => UpmadeAgentToolCall;
}

interface UpmadeAgentToolContext {
  /** Stops the action like the `signal` of an action. */
  signal?: AbortSignal | null;
  /** The ID of the tool call being run, when the runner has one. A chat session always passes it. */
  toolCallId?: string;
}

interface UpmadeAgentToolCall {
  /** More input arrived: the input's JSON text written so far. */
  update(inputText: string): void;
  /** The input is complete: finishes the call and resolves with its result, exactly like `run()`. */
  finish(input: unknown): Promise<string>;
  /** The call won't run: undoes whatever the call began. A promise makes the runner wait until that is done. */
  cancel(): void | Promise<void>;
}
```

`begin()` is optional. A runner that streams tool calls, such as a [chat session](./chat-session.md), calls it when the model starts a call and gets an `UpmadeAgentToolCall`. It passes the input written so far to `update()` as the input streams, then either calls `finish()` with the complete input instead of `run()`, or `cancel()` when the call won't run, for example because it was dropped or the prompt was stopped. A begun call is finished or cancelled exactly once. Runners that don't stream tool calls only call `run()`. `create_iframe`, `create_image`, and `update_iframe` use `begin()` to show a loading placeholder while the model writes, and [`parsePartialJson()`](#parsepartialjson) reads the input written so far.

### UpmadeAgentToolSchema

The JSON Schema of a tool's input. It uses only keywords that the major LLM providers accept: no `anyOf`, `const`, `$ref`, or minimum and maximum values. It is a type alias, not an interface, so that it fits SDK types that index schemas by string. The schemas are made for standard tool use, not for strict modes, so send the tools without strict mode: leave `strict` off with Anthropic and in OpenAI's Chat Completions API, and set `strict: false` in OpenAI's Responses API and Agents SDK.

```ts
type UpmadeAgentToolSchema = {
  type: 'object';
  description?: string;
  properties: Record<string, object>;
  required?: string[];
  additionalProperties?: false;
};
```

### UpmadeAgentToolsOptions

Options of [`tools()`](#tools).

```ts
interface UpmadeAgentToolsOptions {
  /** Only these tools (names without prefix), e.g. ['observe_canvas', 'create_shape']. */
  only?: string[];
  /** Prefix for every tool name, e.g. 'upmade_'. */
  prefix?: string;
  /** Longest text an action may type. Defaults to 2000 characters. */
  maxTextLength?: number;
  /** Skips all animation: the changes appear at once. Defaults to false. */
  instant?: boolean;
  /** Offers create_image (SVG); { urls: true } also loads images from URLs. Defaults to true. */
  images?: boolean | { urls?: boolean };
  /** Offers create_iframe, read_iframe and update_iframe. Defaults to true. */
  iframes?: boolean;
  /** Offers create_widget, read_widget, update_widget and call_widget if agents may use a widget. Defaults to true. */
  widgets?: boolean;
  /** Offers set_viewport and fit_viewport, which change the local user's view. Defaults to true. */
  viewport?: boolean;
}
```

### UpmadeAgentToolResult

What the `run()` of an action tool resolves with, as JSON. `formatAgentToolResult()` formats it.

```ts
interface UpmadeAgentToolResult {
  completed: boolean;
  /** Why the action did not complete; 'invalid-input' when the input was rejected. */
  reason?: UpmadeAgenticActionFailureReason;
  objectIds?: string[];
  /** What was wrong with the input, why something failed, or what a completed answer leaves out. */
  message?: string;
  /** What to do about the failure. */
  hint?: string;
  /** The visible area after set_viewport or fit_viewport, as observe_canvas reports it. */
  viewport?: UpmadeCanvasSnapshot['viewport'];
  /** Snapshots of the objects the action created or changed. */
  objects?: UpmadeCanvasObject[];
  /** The element an interaction acted on, as it is afterwards (interact_with_element). */
  element?: UpmadeCanvasElement;
  /** The elements inside an object (inspect_elements). */
  elements?: UpmadeCanvasElement[];
  /** Whether more elements matched than were returned. */
  truncated?: boolean;
  /** How to use a widget (create_widget, read_widget). */
  guide?: UpmadeAgentWidgetGuide;
  /** The data of a widget, or the part that was asked for (read_widget). It may be untrusted. */
  data?: unknown;
  /** What a widget whose data agents can't read says about itself (read_widget). It may be untrusted. */
  summary?: string;
  /** What a widget's action returned (call_widget). It may be untrusted. */
  result?: unknown;
}
```

### UpmadeAgentWidgetGuide

What a model learns about a [widget](../advanced/widgets.md#agents) before it uses it. It comes from the widget's definition.

```ts
interface UpmadeAgentWidgetGuide {
  /** The widget's ID. */
  widget: string;
  instructions?: string;
  /** The widget's actions by name, for call_widget. */
  actions?: Record<string, { description: string; input: UpmadeJsonSchema; examples?: readonly object[] }>;
  /** What agents can do with the data: change it with update_widget, only read it, or only use the actions. */
  dataAccess: 'write' | 'read' | 'none';
  /** The JSON Schema of the widget's data. Left out if agents can't read it. */
  dataFormat?: UpmadeJsonSchema;
  /** The titles of the widget's exports by ID. */
  exports?: Record<string, string>;
  /** Where the user finds the exports. */
  exportHint?: string;
  /** How much an answer can hold. */
  limits: string;
}
```

A guide has at most 24,000 characters. Longer ones leave out the examples first, then `dataFormat`, then the schemas of the inputs, and the result's `message` says so.

### UpmadeCanvasElement

An element inside an object's content as `inspect_elements` and `interact_with_element` describe it to models. Its strings come from the content, which may be untrusted.

```ts
interface UpmadeCanvasElement {
  /** CSS selector of the element; pass it to interact_with_element. */
  selector: string;
  tagName: string;
  /** The element's text, truncated to 200 characters. */
  text?: string;
  classList?: string[];
  /** Descriptive attributes such as role, aria-*, type, placeholder, or title. */
  attributes?: Record<string, string>;
  /** State such as disabled, checked, or focused. */
  state?: UpmadeObjectElementState;
  /** The value of a form field; never of password fields. */
  value?: string;
  /** Whether part of the element can be seen. */
  visible?: boolean;
}
```

### UpmadeObserveOptions

Options of [`observe()`](#observe).

```ts
interface UpmadeObserveOptions {
  /** 'all' (default) or only objects in the viewport. */
  scope?: 'all' | 'viewport';
  /** Only these objects (and their group children). */
  objectIds?: string[];
  /** At most this many objects (default 100); selected and visible objects are kept first. */
  maxObjects?: number;
  /** Longer texts are cut with "…" (default 300 characters). */
  maxTextLength?: number;
}
```

### UpmadeCanvasSnapshot

Returned by [`observe()`](#observe) and by the `observe_canvas` tool.

```ts
interface UpmadeCanvasSnapshot {
  /** The visible part of the canvas in world coordinates. */
  viewport: { x: number; y: number; width: number; height: number; scale: number };
  theme: string;
  /** Objects the user has selected. */
  userSelection: string[];
  agent: { id: string; position: UpmadePoint | null; selection: string[] };
  /** Back to front. */
  objects: UpmadeCanvasObject[];
  /** Number of objects that matched, before `maxObjects`. */
  totalObjects: number;
  /** true when objects were left out because of `maxObjects`. */
  truncated?: true;
}
```

### UpmadeCanvasObject

One object of a snapshot. Coordinates are world units, and the box is the box of the unrotated object. Colors are resolved for the current theme.

```ts
interface UpmadeCanvasObject {
  id: string;
  /** `'unknown'`: this version can't read the object. It can only be moved, grouped, ordered, and deleted. */
  type: 'shape' | 'text' | 'path' | 'line' | 'image' | 'iframe' | 'widget' | 'group' | 'custom' | 'unknown' | 'object';
  shapeType?: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Degrees clockwise around the center; omitted when 0. */
  rotation?: number;
  text?: string;
  /** Set for children of a group: such objects are not top-level. */
  parentId?: string;
  childIds?: string[];
  /** For lines: the objects the ends are connected to. */
  from?: string;
  to?: string;
  style?: {
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    fontSize?: number;
    fontFamily?: string;
    fontColor?: string;
    opacity?: number;
    arrows?: { start?: string; end?: string };
  };
  /** For widgets: which one it is. */
  widget?: UpmadeCanvasWidget;
  /**
   * Someone else is working on the object; actions on it will be refused, apart from `updateWidget` and `callWidget`.
   * A widget that someone has only selected isn't busy.
   */
  busy?: 'user' | 'collaborator' | 'agent';
  /** Who created it: an agent ID, a user ID, or omitted. */
  createdBy?: string;
}
```

### UpmadeCanvasWidget

A widget in a snapshot. Its data is left out; `read_widget` returns it.

```ts
interface UpmadeCanvasWidget {
  /** The ID of the widget's definition. */
  id: string;
  /** The English title of the widget. Left out if it isn't registered. */
  title?: string;
  /** Whether the widget can be used here. 'failed': it has stopped, and only the user can reload it. */
  availability: 'ready' | 'missing' | 'newer' | 'outdated' | 'failed';
  /** What the widget says about itself. It may be untrusted. Empty until the widget has loaded. */
  summary?: string;
}
```
