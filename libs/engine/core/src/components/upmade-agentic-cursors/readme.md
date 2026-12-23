# upmade-agentic-cursors



<!-- Auto Generated Below -->


## Overview

Renders the cursors of the local agents (`UpmadeAgenticCursorManager`) and of collaborators' agents
(`UpmadeRemoteAgentManager`), the outline of each agent's selection (one box around several objects) and, while an agent rotates an
object, its rotation handle (with `showRotationHandles`, like a person's selection of one object, always). While an agent has objects selected, its labels sit above
the top-left corner of the selection, while the arrow stays at the cursor until the agent is idle (no action,
movement or press); on deselect the labels return to the arrow, which shows again. Everything is keyed by the cursor key, so the same agent ID
in two tabs never collides.

While an agent types into a text or a shape, its caret shows at the end of the text in the agent's colour (drawn by
the core's `UpmadeTextCaretManager`): solid while it types, blinking once it stops. While the caret is on screen,
its labels sit at its top-right instead, and its arrow and its selection's outline around that text are hidden,
until the agent's next action or move. The caret makes way while the person edits that text, and fades out once the
agent has idled for `--upmade-agentic-cursor-fade-delay`, also for the `activeAgentId` agent and one with a status;
the labels and the outline then return to the selection, or the labels to the arrow.

Like a person's cursor, the cursor of an agent that has been idle for a while (no action, movement, press or status,
for `--upmade-agentic-cursor-fade-delay`, 3.5s by default) fades, its edge indicator and labels with it. Unlike a
person's, it stays faintly visible (`--upmade-agentic-cursor-faded-opacity`, 0.5) and clickable, and so do the
outlines and handle of its selection. It shows fully again
as soon as the agent acts. The `activeAgentId` agent never fades.

A collaborator's agent that its owner sent home (e.g. with the "X" on its label) does not fly to its chip, which
shows only on the owner's screen: it fades out where it is, over `--upmade-agentic-cursor-fade-duration` (600ms),
labels and the outlines and handle of its selection with it, even when its owner removes it meanwhile. It stays hidden
until its first flight out from home ends, and fades in there.

Structural changes (added/removed cursors, name, color, icon, status, selections) re-render through
Stencil. Per-frame movement of on-screen cursors, outlines and handles is written directly to the
elements, in Stencil's write phase: the engine renders objects there too, so an outline is drawn in
the same frame as the object state it follows and never runs ahead of the object.

## Properties

| Property               | Attribute                | Description                                                                                                                                                                  | Type         | Default     |
| ---------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- |
| `activeAgentId`        | `active-agent-id`        | The local agent the user works with (in the editor: the one selected above the chat box); its cursor never fades.                                                            | `string`     | `undefined` |
| `core` _(required)_    | --                       |                                                                                                                                                                              | `UpmadeCore` | `undefined` |
| `edgeIndicatorPadding` | `edge-indicator-padding` |                                                                                                                                                                              | `number`     | `8`         |
| `showEdgeIndicators`   | `show-edge-indicators`   |                                                                                                                                                                              | `boolean`    | `true`      |
| `showRotationHandles`  | `show-rotation-handles`  | Whether a selection of one object shows its rotation handle, like a person's. Off by default: an agent's selection shows the handle only while the agent rotates the object. | `boolean`    | `false`     |


## Dependencies

### Used by

 - [upmade-engine](../upmade-engine)

### Depends on

- [upmade-icon](../upmade-icon)

### Graph
```mermaid
graph TD;
  upmade-agentic-cursors --> upmade-icon
  upmade-engine --> upmade-agentic-cursors
  style upmade-agentic-cursors fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
