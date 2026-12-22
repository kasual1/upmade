---
sidebar_label: Generative UI
displayed_sidebar: tutorialSidebar
title: "Generative UI | Upmade for Angular"
description: "Let a model build working widgets of HTML, CSS, and JavaScript on the board, and give them a titlebar with your app's actions."
---

import LiveDemo from '@site/src/components/LiveDemo';
import MockedLlmNotice from '@site/src/components/MockedLlmNotice';

# Generative UI

## Overview

Generative UI lets a model build working widgets on the board, such as a timer, a poll, or a small dashboard. Each widget is an [iframe object](./dynamic-objects.md#rendering-iframes): its HTML, CSS, and JavaScript run in a sandbox, while users select, move, and use the widget like any other object.

The model writes widgets with the canvas tools of a [chat session](./ai-chat.md). You can give widgets a titlebar that shows their name and your app's actions.

```mermaid
flowchart LR
  chat[Chat box] --> session[Chat session]
  session -->|iframe tools| widget["Widget (iframe object)"]
  widget -.-|optional| titlebar[Titlebar]
```

Each section below shows one thing you can do with widgets. For a complete app that calls a real model with your own API key, see the [Generative UI example](../examples/generative-ui.md).

## Letting the Model Build Widgets

Set `canvasTools: { iframes: true }` on the [chat session](./ai-chat.md#using-the-canvas-tools), and the model gets the `create_iframe` tool: it writes a widget's HTML, CSS, and JavaScript and places the widget on the board. Widgets can't load anything from the network, such as data, images, or fonts, so the model writes everything they need into their code. The same option lets the model read and change the widgets it built.

In the demo below, we turn on the iframe tools of the session. Send the prompt and watch the timer appear, then select it and press Start. The panel next to the editor lists the tools the model calls.

<MockedLlmNotice />

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/generative-ui/build"
  repoFiles={['src/app/pages/advanced/generative-ui/generative-ui-build.component.ts', 'src/app/pages/advanced/generative-ui/widget-script.ts']}
/>

## Giving Widgets a Titlebar

Set `hasTitlebar` in [`objectConfig`](../fundamentals/objects.md#configuring-objects) for your widgets and describe the bar in `objectTitlebar`, and each widget gets a titlebar with the name the model gave it, already over the [loading placeholder](../api-reference/theming.md#loading-placeholder) that shows while the model writes the code. Buttons and menu items in the titlebar fire `objectTitlebarAction`, so your app can act on that widget, for example by sending the model a prompt about it with [`send()`](../api-reference/chat-session.md#send). For all titlebar options, see [Object Titlebar](../api-reference/editor.md#object-titlebar).

In the demo below, we give the widgets a titlebar with a color menu. Send the prompt: the titlebar reads "Pomodoro Timer" while the model is still writing the code. Then pick a color from the palette menu in the titlebar, and the model recolors the timer under the placeholder.

<MockedLlmNotice />

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/generative-ui/titlebar"
  repoFiles={['src/app/pages/advanced/generative-ui/generative-ui-titlebar.component.ts', 'src/app/pages/advanced/generative-ui/widget-script.ts']}
/>

## API Details

For the full list of related APIs, see the following reference sections.

- [Chat Session](../api-reference/chat-session.md)
- [LLM Tools](../api-reference/agent.md#llm-tools)
- [Iframe Object](../api-reference/objects.md#iframe-object)
- [Editor: Object Titlebar](../api-reference/editor.md#object-titlebar)
- [Theming: Loading Placeholder](../api-reference/theming.md#loading-placeholder)
