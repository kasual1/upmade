---
sidebar_label: Agents
displayed_sidebar: tutorialSidebar
title: "Agents | Upmade for Angular"
description: "Let an LLM work on the canvas as agents with their own cursors, selections, and undo histories, several at once."
---

# Agents

## Agents Above the Chat Box

The agents of this editor on the board show above the chat box, at the top left above the chips, in the order they were added, each as a circle with a dot in its colour, like the one on its cursor label. Only the selected agent opens up into a pill with its name and a remove button on the right; the others show their name as a tooltip.

- Agents work at once: while one works on a prompt, its dot pulses, as on its cursor label, and selecting another agent lets you send that one a prompt right away. While the selected agent works, the chat box shows its progress and the stop button stops that agent only.
- Clicking an agent selects it: the chat box's prompts go to it ("Message Pink..."), and it stays selected for the next prompts. Clicking it again, or Backspace in the empty input, lets go of it; it stays on the board.
- Alt+Q (Option+Q on macOS) selects the next agent, and the first after the last; held down, it keeps going. It works anywhere on the page, but not while typing in another text field or in a dialog.
- With `isChatBoxAddAgentVisible`, the right Alt key with "+" (AltGr+"+" on keyboards with AltGr, the right Option key with "+" on macOS) opens or closes the row of agents' faces of "Add agent", from anywhere on the page but a dialog; the key's own character, e.g. "~", is not typed.
- The remove button removes the agent from the board, as the "X" on its cursor does. When the selected agent goes, whichever way, the agent after it takes over, or the one before it when it was the last.
- With `isChatBoxAddAgentVisible`, the "Add agent" button there opens a row of the faces of the agents of `chatBoxAgentItems`, by default Pink, Green and Yellow (`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`); once agents are there, it is a small "+" after them. It is not shown when `chatBoxAgentItems` is `[]`. Picking one adds a new agent of that item, numbered while its name is taken ("Pink 2"; ID and `agentId` `upmade-chat-box-agent-<id>`, then `-2`, ...), and addresses the chat box's prompts to it: the placeholder reads "Message Pink...". Picking another agent adds that one too and addresses it instead. Sending a prompt with it adds that agent to the board unless it is there and, with a `chatSession`, runs the prompt as that agent with `chatSession.forAgent(agent)`.
- Each agent picked with "Add agent" or `@` shows there right away, selected, so several can be lined up before any prompt is sent. Each joins the board with the first prompt sent to it; until then, its remove button just takes it away again.

## Custom Agents

`chatBoxAgentItems` sets the agents that "Add agent" and the `@` menu offer, in place of Pink, Green and Yellow. Each `UpmadeChatBoxAgentItem` has:

| Property | Type | Description |
|----------|------|-------------|
| id | string | Identifies the item, e.g. `'designer'`. Agents picked from it get the ID `upmade-chat-box-agent-<id>`, then `-2`, `-3` and so on while it is taken. `chatBoxAgentId` can name it. |
| label | UpmadeTermKey \| string | The agent's name: a term key, translated in the current locale, or plain text shown as written. |
| color | string | Any CSS colour, for the agent's cursor, its dot and its face. |
| shape | UpmadeAgentShape (optional) | The agent's face in the picker and above the chat box: `'squircle'`, `'circle'`, `'triangle'`, `'bullet'` or `'pill'`. Defaults to `'squircle'`. |

An agent that should always be there goes in `agents` instead. `agents` only adds: a new array removes the agents it added and now leaves out, but never agents added with `addAgent()` or picked by the user. Pass a new array to change either prop; changes inside an array are not seen.

This example offers a Designer and a Writer, and puts a Helper on the board that the chat box's prompts start addressed to:

```ts
import { Component } from '@angular/core';
import { UpmadeAgent, UpmadeEditor, type UpmadeChatBoxAgentItem } from '@upmade/angular-editor';

@Component({
  selector: 'app-team-board',
  imports: [UpmadeEditor],
  template: `
    <upmade-editor
      [isChatBoxVisible]="true"
      [isChatBoxAddAgentVisible]="true"
      [chatBoxAgentItems]="agentItems"
      [agents]="agents"
      chatBoxAgentId="helper"
    ></upmade-editor>
  `,
})
export class TeamBoardComponent {
  agentItems: UpmadeChatBoxAgentItem[] = [
    { id: 'designer', label: 'Designer', color: '#8B5CF6', shape: 'circle' },
    { id: 'writer', label: 'Writer', color: 'teal', shape: 'pill' },
  ];
  agents = [new UpmadeAgent({ id: 'helper', name: 'Helper', color: '#0EA5E9' })];
}
```

`UPMADE_CHAT_BOX_MENU_AGENT_ITEMS` and `UPMADE_CHAT_BOX_AGENT_SHAPES` are deprecated; use `UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`.

## Mentioning Agents

Typing `@` at the start of the text or after a space opens a menu at the `@`, over the chat box like the "+" menu (below the line of the `@` where it fits, above it otherwise), with the agents right away: the items of `chatBoxAgentItems`, by default Pink, Green and Yellow (`UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS`), each with its name and colour. With `chatBoxAgentItems` set to `[]`, it offers no agents to add. Agents already on the board are addressed from the [agents above the chat box](#agents-above-the-chat-box). A full-width `＠`, as Japanese and Chinese input methods type it, opens the menu too.

- Typing after `@` filters the menu by name ("@gr"). The menu closes when nothing matches, after two spaces in a row, or with Escape, which leaves the text as it is.
- The input keeps focus all along: ↑ and ↓ move the highlight, and Enter or Tab picks the highlighted agent; a click picks too.
- Picking an agent takes out what was typed for it (the `@` and the query) and addresses the prompts to a new agent of that kind: it shows selected among the agents above the chat box, and the placeholder reads "Message Green...". The agent's name is not written into the text. Picking another agent replaces it. The new agent joins the board once a prompt is sent to it, so the same one can join more than once: while its name is taken, it gets a counter, e.g. "Pink 2".
- Sending clears the text; the agent stays addressed for the next prompts, so follow-ups go to it too. Clicking the label of an agent's cursor selects that agent above the chat box. Hiding the chat box (`isChatBoxVisible`) discards its text; the addressed agent stays.

## Collaboration

When the editor shares presence with collaborators, it shares every agent whose [`broadcast`](../api-reference/agent.md#properties) is `true`, the default. See [Collaboration](./ai-integration.md#collaboration) for a guide.

- **What is shared:** the name, color, avatar URL, cursor icon, status, visibility, running action and queue length, cursor position and attachment, presses, the agent's selection, and the objects of its running action. The agent's history and the agent object itself are not shared. A cursor that sticks to an element inside an object is shared by its position only, sent at most every 100 ms like other cursor motion: the editors of collaborators don't track the element, so there the cursor follows it only through these updates.
- **When:** only when something changed. Adding or removing the agent, renaming, recoloring, changing the avatar or cursor icon, hiding or showing it, and turning `broadcast` on or off are sent at once. The status, activity, selection, and cursor motion are sent at most every 100 ms. Each workspace has its own presence, so the agents are shared in the open workspace.
- **Limits:** the status is cut to 200 characters, and the selection and the objects of the running action to 50 IDs each.
- **Requirement:** a sync provider with awareness, such as the WebSocket and Hocuspocus providers, or `BroadcastSyncProvider.with({ awareness: true })` between tabs. Without one, nothing is shared. See [Providers](../api-reference/providers.md).

The editors of collaborators show the agent's cursor, dashed outlines around its selection and the objects of its running action, and its avatar. They list it as a [`UpmadeRemoteAgentPresence`](../api-reference/agent.md#upmaderemoteagentpresence) in `getRemoteAgents()` and `agentsChange`, but `getAgent()` does not return it there. Their agents refuse objects that it has selected or is working on with `'claimed-by-agent'`. An avatar URL or cursor icon URL from a collaborator is only used when it is an `http:`, `https:`, `data:image/`, or relative URL, and a cursor icon is always drawn as an image.

## API Details

For the full list of related APIs, see the following reference sections.

- [Editor: AI Chatbox](../api-reference/editor.md#ai-chatbox)
- [Editor: Agents](../api-reference/editor.md#agents)
- [Agent](../api-reference/agent.md)
