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

Generative UI lets a model build working widgets on the board, such as a timer or a small dashboard. Each widget is an [iframe object](./dynamic-objects.md#rendering-iframes): its HTML, CSS, and JavaScript run in a sandbox, and users can select, move, and use it like any other object.

For a complete app that calls a real model, see the [Generative UI example](../examples/generative-ui.md).

## Letting the Model Build Widgets

By default, the [canvas tools](./ai-chat.md#using-the-canvas-tools) come with iframe tools that allow a model to create widgets on the board. Each widget lives inside the sandbox of its iframe and hence is encapsulated from the rest of the editor.

Modern LLMs don't need to be told to create a widget: they usually detect on their own when one fits best. For example, the prompt in the demo below only says "Build a pomodoro timer", without mentioning a widget.

Send the prompt and watch the timer appear, then select it and press Start. The panel lists the tools the model calls.

<MockedLlmNotice />

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/angular"
  demoPath="/advanced/generative-ui/build"
  repoFiles={['src/app/pages/advanced/generative-ui/generative-ui-build.component.ts', 'src/app/pages/advanced/generative-ui/widget-script.ts']}
/>

## Giving Widgets a Titlebar

Widgets commonly have a titlebar, as it makes them easier to drag around, and its menu can offer additional functionality. Use `hasTitlebar` of [`objectConfig`](../fundamentals/objects.md#configuring-objects) to give all [iframe objects](./dynamic-objects.md#rendering-iframes) a titlebar. Use [`objectTitlebar`](../api-reference/editor.md#object-titlebar) to add your own buttons and menus. 

Read more about how to configure the titlebar under: [Object Titlebar](../fundamentals/controls.md#object-titlebar).

In the demo below, the titlebar has a color menu. Send the prompt, then pick a color, and the model recolors the timer.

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
- [Object Titlebar](../api-reference/editor.md#object-titlebar)
