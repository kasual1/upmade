---
sidebar_label: Agent
displayed_sidebar: tutorialSidebar
title: "Agent API Reference | Upmade for Angular"
description: "API reference for UpmadeAgent: constructor options, properties, state, presence and action methods, events, errors, and related types."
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
| cursorIcon | string | Icon shown before the name on the cursor label: SVG markup (`'<svg …>…</svg>'`) or an image URL (`http:`, `https:`, `data:image/`, or relative). When omitted, a circle in the agent's `color` is shown. See [Cursor Label](#cursor-label). |
| speed | number | Default speed of moves and actions in screen pixels per second. Defaults to `1200`. |
| broadcast | boolean | Whether collaborators see the agent. See [Collaboration](../advanced/ai-agents.md#collaboration). Defaults to `true`. |
| status | string | What the agent is doing (e.g. `'Thinking…'`), shown in place of its name on the cursor label until cleared. |
| cursorActions | UpmadeCursorLabelAction[] | Buttons after the name or status on the cursor label. By default an "X" that removes the agent; `[]` shows none. See [Cursor Label](#cursor-label). Defaults to `[UPMADE_REMOVE_AGENT_CURSOR_ACTION]`. |
| visible | boolean | Whether the cursor is visible. Defaults to `true`. |
| position | UpmadeAgenticTarget | Where the cursor starts when the agent is added. Without it, while the editor's chat box shows, the agent appears behind it and flies out to just above it; otherwise it starts at the center of the viewport. An object target sticks the cursor to that object. An element target starts at the center of the object and sticks the cursor to the element once the page has reported it. If the object does not exist then, for example because it was deleted or the editor shows another document, the cursor starts at the center of the viewport. |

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
| cursorIcon | string \| null | Icon shown before the name on the cursor label. Setting it updates the label; `null` shows the default circle in the agent's color. |
| cursorActions | readonly UpmadeCursorLabelAction[] | Buttons after the name or status on the cursor label. Setting it updates the label; `null` or `[]` shows none. |
| profileImageUrl | string \| undefined | Read-only. Same as `avatarUrl`. |
| speed | number \| undefined | Default speed of moves and actions in screen pixels per second. `undefined` uses `1200`. |
| broadcast | boolean | Whether collaborators see the agent. Setting it takes effect at once: `false` removes the agent from the presence of collaborators, `true` shares it again. Objects that the agent changes sync either way. |
| isAdded | boolean | Read-only. Whether the agent is added to an editor. |
| state | UpmadeAgentState | Read-only. A snapshot of the agent's state. See [State](#state). |

### Cursor Label

The cursor label is a white, rounded pill next to the cursor arrow, with the agent's name after a circle in the agent's `color`. Pass `cursorIcon` to show another icon in place of the circle, for example the agent's logo:

```ts
const agent = new UpmadeAgent({
  name: 'Agent',
  color: '#F472B6',
  cursorIcon: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="15" rx="6" fill="#F472B6"/></svg>',
});
```

The icon is drawn as an image, 18px by default, so markup without an `xmlns` attribute works too, and scripts or event handlers in it never run. Collaborators see the icon as well; it is limited to 8192 characters. Users get the same label: set `cursorIcon` on the [`user`](./editor.md#user-management) (`IUpmadeUser`) to show an icon on their cursor in the editors of collaborators.

#### At the caret

While an agent types into a text or a shape (`createText`, `typeText`, or `createShape` with `text`), its caret shows at the end of the text in the agent's `color`: solid while it types, blinking once it is done. While the caret is on screen, the label sits at its top-right, and the arrow and the outline of the agent's selection around that text hide. The caret stays until the agent's next action or move, or until the text is removed, and makes way while a person edits the text. Once the agent has been idle for `--upmade-agentic-cursor-fade-delay` (default `3.5s`), the caret fades out completely, also for the engine's `activeAgentId` and an agent with a status, and the label goes back to the agent's selection or its arrow. Where the caret can't be placed exactly, such as in a line with right-to-left text or past the edge of a shape that cuts its text off, it isn't drawn, and the label stays above the agent's selection or at its arrow. Collaborators see the caret too. The caret is as wide as the theme's [`text.caretWidth`](./theming.md#text).

#### Label buttons

Buttons can follow the name or status on the label, set with `cursorActions`. By default an agent shows an "X" that removes it from the editor (`UPMADE_REMOVE_AGENT_CURSOR_ACTION`). Each action has an `id`, an `icon` (a registered icon name such as `'x'`, SVG markup, or an image URL), an optional `label` for the tooltip, and an optional `onClick`. A click calls `onClick`, then the editor emits `cursorLabelAction` with the action's `id` and the agent's ID. An `onClick` on the remove action replaces the removal.

```ts
const agent = new UpmadeAgent({
  name: 'Agent',
  cursorActions: [
    { id: 'stop', icon: 'x', label: 'Stop', onClick: () => agent.cancel() },
  ],
});

// Keep the X and add a button before it.
agent.cursorActions = [{ id: 'chat', icon: '/icons/chat.svg', label: 'Open chat' }, UPMADE_REMOVE_AGENT_CURSOR_ACTION];
```

The buttons stay hidden until the label is hovered (on touch screens, which cannot hover, they always show). Only the editor the agent is added to shows its buttons; collaborators see its label without them. Pressing a button never starts a drag or a selection on the canvas. Collaborators' cursors can have buttons too, with the editor's `userCursorActions` prop (none by default).

Restyle the label with the CSS variables `--upmade-agentic-cursor-label-background-color`, `-text-color`, `-border-color`, `-border-radius`, `-box-shadow`, `-font-size`, `-icon-size`, `-action-color`, and `-action-hover-background-color` (for collaborators' cursors: `--upmade-awareness-cursor-label-…`).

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

Presence methods change what the cursor shows. They take effect at once and never wait for running actions.

### setStatus

Shows what the agent is doing (e.g. `'Thinking…'`) in place of its name on the cursor label, with the default circle pulsing. `null` or an empty string shows the name again. A long status ends with an ellipsis at 240px (`--upmade-agentic-cursor-status-max-width`). While a status shows, the cursor never fades out for being idle.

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

Animates the cursor to a point in world coordinates, to an anchor on an object, or to an element inside an object's content, such as a button in an iframe object (`{ objectId, selector, anchor?, offset? }`), where it sticks by default. Resolves when the cursor arrives; `completed` is `false` when another move, the removal of the agent, or the deletion of the target interrupted it. A running action of the agent stops with `'agent-moved'`. Rejects when the agent is not added, for an invalid target, for an object that does not exist, and when an element target's object isn't mounted or has no visible element that matches the selector. See [Driving Agents from Code](../advanced/ai-integration.md#driving-agents-from-code).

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

---

## Actions

In an action, the cursor flies to the target, presses, and animates the change. Changes are saved and synced like the user's edits, but they are recorded in the agent's own history. Actions of one agent run one after another, in the order they are called, while different agents work at the same time.

Every action resolves with a [`UpmadeAgenticActionResult`](#upmadeagenticactionresult) when it ends. `completed` is `false` with a `reason` when the action was refused or stopped. The promise rejects for an invalid action (`TypeError`) and when the agent is not added to an editor. An action that starts while a [`task()`](#task) runs belongs to that task: if it does not complete and the task is still running when it ends, it rejects with a [`UpmadeAgentActionError`](#upmadeagentactionerror) instead.

Object IDs must belong to top-level objects. Every action takes [`UpmadeAgenticActionOptions`](#upmadeagenticactionoptions) as its last argument.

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

Uses an element inside an object's content as a user would, for example the play button of an iframe widget. The cursor flies to the element and presses while the content performs the [interaction](#upmadeobjectelementinteraction): a click, hover, fill, check, key press, or scroll. Before the cursor moves, the content scrolls the element into view and checks that it is visible, enabled, and not covered. On success, `objectIds` holds the object and `element` the element afterwards, with its state and value; the cursor stays on the element. When the element refuses, the result has `reason: 'element-interaction-failed'`, an [`elementReason`](#upmadeobjectelementinteractionfailurereason), and a `message`.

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

Selects objects for the agent. Agent selections are outlined in the agent's color and never change the user's selection. `additive: true` adds to the agent's selection instead of replacing it.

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

Drags a corner handle (default `'bottom-right'`) until the object has the new size; the opposite corner stays in place. Sizes are in world units of the unrotated object. At least one of `width` and `height` is required. `keepAspectRatio` defaults to `true` when only one of them is given.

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

Drags out a new shape with its top-left corner at `x`, `y` and optionally types `text` into it, in one step of the agent's history. `shapeType` and unset `style` fields default to the shape tool's current settings. `objectIds` holds the ID of the new shape.

```ts
createShape(
  shape: { x: number; y: number; width: number; height: number; shapeType?: ShapeType; text?: string; style?: UpmadeAgenticShapeStyle },
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### createText

Creates a text object with its top-left corner at `x`, `y` and types `text` into it. `\n` starts a new paragraph. `objectIds` holds the ID of the new text.

```ts
createText(
  text: { x: number; y: number; text: string; style?: UpmadeAgenticTextStyle },
  options?: UpmadeAgenticActionOptions,
): Promise<UpmadeAgenticActionResult>
```

### typeText

Types into a text or a shape. `mode: 'append'` (default) types after the existing content, `mode: 'replace'` clears it first.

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

---

## Control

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

---

## Events

### on

Subscribes to an event of the agent and returns a function that unsubscribes. Errors thrown by a listener are logged and don't affect other listeners.

```ts
on<K extends keyof UpmadeAgentEventMap>(event: K, listener: (payload: UpmadeAgentEventMap[K]) => void): () => void
```

| Event | Payload Type | Description |
|-------|--------------|-------------|
| change | UpmadeAgentState | The state changed: the agent was added or removed (`isAdded`), or its status, visibility, name, color, avatar, `broadcast`, activity, selection, history, or attachment changed. Also emitted for these changes while the agent is not added, and when a workspace switch drops the history (`canUndo` and `canRedo`). Not emitted for plain cursor motion. |
| detached | UpmadeAgentDetachedEvent | The cursor stopped sticking to an object or an element inside it, because the object was deleted (`'object-removed'`) or after `detach()` (`'manual'`). |
| interrupted | UpmadeAgentInterruptedEvent | Someone took over the objects of a running action: the user selected or grabbed them, a collaborator started editing them, or they were changed elsewhere. |
| removed | void | The agent was removed from its editor. |

The editor emits `agentsChange` with a [`UpmadeAgentsChangeEvent`](#upmadeagentschangeevent) when agents are added or removed, or when their presence changes.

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

Runtime conditions, such as a user who has a target selected, never reject. They resolve with `completed: false` and a [failure reason](#upmadeagenticactionfailurereason).

---

## Related Types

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
  visible?: boolean;
  position?: UpmadeAgenticTarget;
}
```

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

The `state` of an element in a [`UpmadeCanvasElement`](./llm-tools.md#upmadecanvaselement) and in element descriptions: what the element's attributes don't show. Only the fields that apply are set.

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
  | { type: 'setStyle'; objectIds: string[]; style: UpmadeAgenticObjectStyle }
  | { type: 'addObject'; object: UpmadeBaseObject; fill?: Promise<UpmadeAgenticFill> }
  | { type: 'deleteObjects'; objectIds: string[] }
  | { type: 'undo' }
  | { type: 'redo' };

type UpmadeAgenticActionType = UpmadeAgenticAction['type'];

type UpmadeAgenticResizeHandle = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';

type UpmadeAgenticOrder = 'front' | 'back' | 'forward' | 'backward';
```

Each member is also exported as its own interface, for example `UpmadeAgenticMoveObjectAction`, `UpmadeAgenticSetStyleAction`, and `UpmadeAgenticAddObjectAction`.

### UpmadeAgenticFill

What fills in the placeholder of an `addObject` action with a `fill`. See [addObject](#addobject).

```ts
interface UpmadeAgenticFill {
  /** The object the placeholder stands in for. It is prepared like an added object, but never inserted. */
  content: UpmadeBaseObject;
  /** Copies `content` onto the placeholder, for example a widget's code. Runs synchronously inside the action. */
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
  /** For 'element-interaction-failed': what went wrong, in words. */
  message?: string;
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
  | 'element-interaction-failed';
```

| Reason | Description |
|--------|-------------|
| `'aborted'` | The `signal` was aborted or `cancel()` was called. |
| `'agent-moved'` | `moveTo()` was called while the action was running. |
| `'agent-removed'` | The agent was removed while the action was queued or running. |
| `'object-removed'` | A target was deleted while the action was running. |
| `'user-selected'` | The user has a target selected. If the user selects a target while the agent works on it, the agent stops and keeps what it has done so far as one step of its history. |
| `'user-interaction'` | The user is dragging, resizing, rotating, drawing on, editing, or erasing a target. The agent keeps what it has done so far, as for `'user-selected'`. |
| `'collaborator-editing'` | A collaborator has a target selected or is editing it. |
| `'claimed-by-agent'` | Another agent's running action or selection covers a target, also an agent of a collaborator. |
| `'workspace-changed'` | The workspace was switched, reloaded, or deleted. |
| `'not-allowed'` | The object configuration forbids the change, for example resizing or rotating. |
| `'invalid-target'` | An ID is unknown, belongs to an object inside a group, or has the wrong type. |
| `'conflict'` | A target was changed elsewhere during the action, or the history step of the agent is outdated. |
| `'nothing-to-undo'`, `'nothing-to-redo'` | The agent has no step to undo or redo. |
| `'engine-disconnected'` | No workspace is ready, for example while the editor is loading or after it was removed from the page. |
| `'element-interaction-failed'` | An element inside an object refused an interaction; `elementReason` and `message` say why, for example because it is disabled or covered. |

### UpmadeAgentChangeSource

The `source` of the `objectsAdded`, `objectsUpdated`, and `objectsRemoved` events when an agent made the change. `actionType` is `'undo'` or `'redo'` for changes from the agent's own history. Changes by the user, collaborators, sync, and the user's undo and redo have no `source`.

```ts
interface UpmadeAgentChangeSource {
  type: 'agent';
  agentId: string;
  actionType: UpmadeAgenticActionType;
}
```
