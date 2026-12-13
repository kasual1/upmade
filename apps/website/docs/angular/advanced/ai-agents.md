---
sidebar_label: Agents
displayed_sidebar: tutorialSidebar
title: "Agents | Upmade for Angular"
description: "Put AI agents on the board: let a model work through an agent's cursor, let users add agents from the chat box, brand their cursor labels, script agents without a model, and share them with collaborators."
---

import LiveDemo from '@site/src/components/LiveDemo';
import MockedLlmNotice from '@site/src/components/MockedLlmNotice';

# Agents

## Overview

An agent is a participant on the board with its own name, color, cursor, selection, and undo history. Users watch it work and keep working beside it, and it leaves alone whatever they have selected.

A model drives an agent through a [chat session](./ai-chat.md), or your code drives it directly.

```mermaid
flowchart LR
  chat[Chat box] --> session[Chat session]
  session -->|tool calls| agent[Agent]
  code[Your code] -->|actions| agent
  agent -->|cursor and changes| canvas[Canvas]
```

Each section below shows one thing you can do with agents.

## Letting the Model Work as an Agent

Pass an `agent`, an `UpmadeAgent` with a name and a color, to the chat session, and the model works through that agent's cursor instead of as the user. The cursor flies to each object and animates the change, and the changes go into the agent's own undo history, which the user's Ctrl+Z skips.

In the demo below, we give the session of the flowchart demo from [Using the Canvas Tools](./ai-chat.md#using-the-canvas-tools) an agent named "Assistant". Send the prompt and watch the Assistant draw the flowchart with its own cursor. Afterwards, click an empty spot on the board and press Ctrl+Z: the flowchart stays, because it is in the Assistant's history.

<MockedLlmNotice serverHref="../ai-chat/#connecting-your-server">A script picks the tool calls a model would make: one box for each step you name in the prompt, such as "Plan -> Do -> Check". The tools run for real, through the Assistant's cursor.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/assistant"
  repoFiles={['src/app/pages/advanced/agents/agents-assistant.component.ts', 'src/app/pages/advanced/ai-integration/canvas-tools-script.ts']}
/>

## Adding Agents from the Chat Box

Set `isChatBoxAddAgentVisible`, and users bring agents onto the board with "Add agent" above the chat box: Pink, Green, and Yellow by default. Each prompt goes to the agent selected there, so several agents can work at the same time. `chatBoxAgentId` picks the agent the chat box starts with.

In the demo below, send the prompt to Pink. While Pink is still writing, add Green with the "+" next to Pink and give it a prompt of its own, such as "Add notes: Owners, Dates".

<MockedLlmNotice>A script adds a note for each item you list after the colon, one at a time and in a new row for each prompt, whichever agent it goes to. The tools run for real, through that agent's cursor.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/chat-box"
  repoFiles={['src/app/pages/advanced/agents/agents-chat-box.component.ts', 'src/app/pages/advanced/agents/agents-script.ts']}
/>

## Offering Your Own Agents

`chatBoxAgentItems` replaces Pink, Green, and Yellow with the agents your app offers, each with a label, a color, and a face (`shape`). An agent that should be on the board from the start goes in the editor's `agents` input.

In the demo below, a Helper is on the board from the start. Send the prompt to it, then add a Designer with the "+" next to the Helper and give it a prompt of its own.

<MockedLlmNotice>A script adds notes as in the demo above.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/custom"
  repoFiles={['src/app/pages/advanced/agents/agents-custom.component.ts', 'src/app/pages/advanced/agents/agents-script.ts']}
/>

## Customizing the Cursor Label

An agent's cursor label shows its name after a dot in its color, or after its face if it was added with "Add agent". `cursorIcon` puts your logo there instead, as SVG markup or an image URL. `cursorActions` sets the buttons that show while the label is hovered, each with an icon and an `onClick`. By default, there is one: an X that stops the agent and sends it back behind the chat box, or takes it off the board when there is no chat box. The label's colors, corners, and font come from the theme, see [Global](../api-reference/theming.md#global).

In the demo below, the Assistant has a logo and an Undo button next to its X. Send the prompt, and once the Assistant is done, hover its label: Undo takes back its last box or arrow, and X sends it back behind the chat box.

<MockedLlmNotice>A script draws the flowchart as in the first demo. The label's buttons run for real.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/cursor-label"
  repoFiles={['src/app/pages/advanced/agents/agents-cursor-label.component.ts', 'src/app/pages/advanced/ai-integration/canvas-tools-script.ts']}
/>

## Driving Agents from Code

An agent doesn't need a model. Add one with the editor's `addAgent()` once the editor is ready, and call its [actions](../api-reference/agent.md#methods), such as `createShape()` or `moveObject()`, each animated on the canvas. [`setStatus()`](../api-reference/agent.md#setstatus) shows what the agent is doing on its cursor label, and [`task()`](../api-reference/agent.md#task) runs a series of actions and stops and throws at the first one that doesn't complete.

In the demo below, press "Run Script" and watch each step on the agent's label. "Undo Agent" takes the steps back one at a time. Then select the pink rectangle yourself and run the script again: the agent leaves the rectangle to you, and its label says "Selected by you".

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/actions"
  repoFiles={['src/app/pages/advanced/agents/agents-actions.component.ts']}
/>

## Sharing Agents with Collaborators

When the editor shares presence through its [sync provider](./collaboration.md), such as [`BroadcastSyncProvider.with({ awareness: true })`](../api-reference/providers.md#broadcast-provider) between tabs, collaborators see this editor's agents at work: their cursors, labels, and selections. Their own agents keep off the objects yours are working on. Set an agent's `broadcast` to `false` to keep it to this editor; its changes still sync.

In the demo below, open this page in a second tab and send the prompt in one of them: the other tab shows the Assistant drawing. Then, in the tab you sent from, uncheck "Share my agent" and send another prompt: the new boxes still arrive in the other tab, but the Assistant's cursor no longer does.

<MockedLlmNotice>A script draws the flowchart as in the first demo. Presence is shared between your tabs for real.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/agents/sharing"
  repoFiles={['src/app/pages/advanced/agents/agents-sharing.component.ts', 'src/app/pages/advanced/ai-integration/canvas-tools-script.ts']}
/>

## API Details

For the full list of related APIs, see the following reference sections.

- [Agent](../api-reference/agent.md)
- [Chat Session](../api-reference/chat-session.md)
- [Editor: AI Chatbox](../api-reference/editor.md#ai-chatbox)
- [Editor: Agents](../api-reference/editor.md#agents)
- [Theming: Global](../api-reference/theming.md#global)
