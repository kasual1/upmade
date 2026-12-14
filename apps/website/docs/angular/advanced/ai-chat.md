---
sidebar_label: Chat
displayed_sidebar: tutorialSidebar
title: "Chat | Upmade for Angular"
description: "Connect the editor's chat box to an LLM with a chat session: canvas tools, chips, instructions, your own tools, the conversation, and your server."
---

import LiveDemo from '@site/src/components/LiveDemo';
import MockedLlmNotice from '@site/src/components/MockedLlmNotice';

# Chat

## Overview

To extend your canvas with AI capabilities, Upmade uses chat sessions. A chat session connects the editor's chat box to an LLM of your choice and manages the ongoing conversation. It reaches the model through your server and passes instructions back to the canvas.

The model never changes the canvas itself. It answers with predefined tool calls to deliver consistent results. The session runs those tools in the browser, sends the results back, and repeats until the model answers without a tool call.

```mermaid
flowchart LR
  chat[Chat box] <--> session[Chat session]
  session <--> server[Your server]
  server <--> model[Model]
  session <-->|tool calls| canvas[Canvas]
```
Since chat sessions are the central piece for integrating AI features into your canvas, other concepts build on top of it.
You can give the model [your own tools](#adding-your-own-tools), let it work through [agents](./ai-agents.md) with cursors of their own, or let it build custom [ui widgets](./generative-ui.md).

## Creating a Chat Session

In the demo below, we create an instance of a session and pass it to the editor with the `chatSession` input. The session keeps the conversation, so we only have to create it once per editor. We use `isChatBoxVisible` to show the chat box component instead of the toolbar and set `chatBoxValue` with a predefined command.

Instead of connecting to a real model, we pass the session `createScriptedTransport()` as its transport, which answers from the script in `chat-script.ts`.

Sending off the prompt in the demo makes the model look at the canvas, add a rectangle at the center of the view, and say that it is done.

<MockedLlmNotice serverHref="#connecting-your-server" />


<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/chat"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-chat.component.ts', 'src/app/pages/advanced/ai-integration/chat-script.ts']}
/>

## Using the Canvas Tools

Out of the box, the session gives the model default canvas tools. They enable the LLM to look at the canvas, change objects and interact with the viewport. All changes of one prompt are one step of the undo history.

For the full list, see [the canvas tools](../api-reference/agent.md#tools). The `canvasTools` option turns the optional ones on and off, such as `iframes` for [widgets](./generative-ui.md).

In the demo below, the model looks at the board, draws a flowchart in free space inside the view, and connects its steps. Afterwards, click an empty spot on the board and press Ctrl+Z to remove the whole flowchart at once. The panel next to the editor lists the conversation, including the tools the model calls.

<MockedLlmNotice>A script picks the tool calls a model would make: one box for each step you name in the prompt, such as "Plan -> Do -> Check". The tools themselves run for real.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/canvas-tools"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-canvas-tools.component.ts', 'src/app/pages/advanced/ai-integration/canvas-tools-script.ts']}
/>

## Referring to Objects
Objects on the board can be passed to the LLM as references of a prompt and show up as chips in the chat box. Objects become references in three ways:

- **Selection**: while [`isSelectionReferenced`](../api-reference/editor.md#ai-chatbox) is on, every selected object becomes a reference.
- **Mentions**: typing @ lists the agents and objects on the board and allows users to add them as a reference.
- **Code**: [`addChatReferences()`](../api-reference/editor.md#addchatreferences) adds objects, their IDs or chips of your own, and [`setChatReferences()`](../api-reference/editor.md#setchatreferences) replaces them.

The demo below starts with the circle selected. Send the prompt to restyle it, or select other shapes first.

<MockedLlmNotice>A script reads the object IDs that the chips add to your prompt and fills those objects with the color you name.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/chips"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-chips.component.ts', 'src/app/pages/advanced/ai-integration/chips-script.ts']}
/>

## Giving Instructions

`system` gives the model instructions, such as a house style or the tone of its answers, and `context` sends data of your app, such as the board that is open. Like all options, they are fixed for the session's lifetime, so the demo below creates a new session when you pick another house style. A `context` function, though, is called again for each request to your server, so the board is always current.

In the demo below, send the prompt, then pick another board or house style and send another one. The panel next to the editor shows the `system` and `context` of the newest request, as your server gets them.

<MockedLlmNotice>A script adds a note whatever you type, in the colors named in `system` and labeled with the board from `context`. A real model reads all of `system` and follows it.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/instructions"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-instructions.component.ts', 'src/app/pages/advanced/ai-integration/instructions-script.ts']}
/>

## Adding Your Own Tools

Pass your own tools in `tools`. Each has a `name`, a `description`, an `inputSchema` (a JSON Schema), and a `run()` function that returns the result for the model. Check the input in `run()`: the session doesn't check it against `inputSchema`. Make your tool's changes with `actor.perform()`, using the `actor` that `run()` gets, so they undo with the rest of the prompt and stop with the chat box's stop button, like those of the canvas tools. To test your tools without a model, use a scripted transport like these demos do: see [`createScriptedTransport()`](../api-reference/chat-session.md#createscriptedtransport).

In the demo below, the model calls the app's `add_sales_report` tool, which places a chart on the canvas. Ask for a quarter without data, such as 2025-Q1: the tool throws, and the model gets the error and answers instead.

<MockedLlmNotice>A script finds the quarter in your prompt and calls `add_sales_report` like a model would. The tool runs for real.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/custom-tool"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-custom-tool.component.ts', 'src/app/pages/advanced/ai-integration/sales-report-tool.ts', 'src/app/pages/advanced/ai-integration/custom-tool-script.ts']}
/>

## Showing and Saving the Conversation

The chat box only takes prompts; it doesn't show the answers. The conversation is in `session.messages` as plain JSON, and the `change` event fires whenever it changes, so your app can show it and save it. To continue a saved conversation, pass it to a new session as `messages`. Prompts that the user sends to an [agent](./ai-agents.md) run in that agent's own conversation, see [`forAgent()`](../api-reference/chat-session.md#foragent).

In the demo below, add a note or two and press "Reload chat". The new session continues where the old one stopped.

<MockedLlmNotice>A script numbers each note by counting the notes in the conversation it receives, so after "Reload chat" the numbering carries on.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/conversation"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-conversation.component.ts', 'src/app/components/chat-transcript.component.ts', 'src/app/pages/advanced/ai-integration/conversation-script.ts']}
/>

## Handling the End of a Prompt

Each prompt ends with an `end` event that tells how: completed, stopped with the chat box's stop button, cut off after the session's `maxSteps` answers of the model, or failed, for example because your server answered with an error. For all statuses, see [`UpmadeChatSendResult`](../api-reference/chat-session.md#upmadechatsendresult). The editor shows that the model is working, but not why a prompt was cut off or failed, so tell the user yourself with [`triggerNotification()`](../api-reference/editor.md#triggernotification).

In the demo below, set "Steps" to 3 and send the prompt: it stops after three notes, and "continue" goes on. Or check "Fail the next request" before you send.

<MockedLlmNotice>A script adds one note per answer of the model. "Fail the next request" makes the demo's transport throw once.</MockedLlmNotice>

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/ai-integration/prompt-end"
  repoFiles={['src/app/pages/advanced/ai-integration/ai-integration-prompt-end.component.ts', 'src/app/pages/advanced/ai-integration/prompt-end-script.ts']}
/>

## Connecting Your Server

In your app, swap the scripted transport for `createHttpTransport()`, which asks an endpoint of your server for each answer of the model:

```ts
readonly session = new UpmadeChatSession({ transport: createHttpTransport('/api/chat') });
```

Your server holds the API key and calls the model. [`@upmade/server`](https://github.com/kasual1/upmade/tree/main/libs/server#readme) does this for Claude, OpenAI, and Gemini:

```bash
npm install @upmade/server
```

With Next.js, the endpoint looks like this:

```ts
// app/api/chat/route.ts
import { anthropic, createChatHandler } from '@upmade/server';
import { getUser } from '@/lib/auth'; // your own auth

const chat = createChatHandler<{ userId: string }>({
  model: anthropic('claude-opus-5-5'), // reads ANTHROPIC_API_KEY
});

export async function POST(request: Request) {
  const user = await getUser(request);
  if (!user) {
    return Response.json({ error: { message: 'Sign in to chat.' } }, { status: 401 });
  }
  return chat(request, { userId: user.id });
}
```

The [package's README](https://github.com/kasual1/upmade/tree/main/libs/server#readme) covers other frameworks, providers, limits, and streaming. Any server that speaks the [chat protocol](../api-reference/chat-session.md#upmadechatrequest) works, in any language.

:::warning
Your server is an open door to your model account. Authenticate and rate-limit users, and choose the model and its limits on the server. Anyone can change what the browser sends, such as `context` and the tools.
:::

## API Details

For the full list of related APIs, see the following reference sections.

- [Chat Session](../api-reference/chat-session.md)
- [Editor: AI Chatbox](../api-reference/editor.md#ai-chatbox)
- [LLM Tools](../api-reference/agent.md#llm-tools)
- [`@upmade/server`](https://github.com/kasual1/upmade/tree/main/libs/server#readme)
