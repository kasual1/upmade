---
sidebar_label: Widgets
displayed_sidebar: tutorialSidebar
title: "Widgets Concept | Upmade for Vue"
description: "Add documents, spreadsheets, and other small apps to the board with npm packages that people and AI agents use together."
---

import LiveDemo from '@site/src/components/LiveDemo';
import MockedLlmNotice from '@site/src/components/MockedLlmNotice';

# Widgets

## Overview

A widget is a small app on the board, such as a document or a spreadsheet. You install it from npm and register it, or [build your own](#build-your-own-widget). A widget runs in a sandboxed iframe, and its data is stored with the board. So everyone on the board sees the same content, undo works, and agents can use it too.

Not everything on the board has to be a widget:

| You need | Use |
|----------|-----|
| The same small app on many boards, with data that people and agents edit together | A widget |
| An interface that a model writes for one task | [Generated UI](./generative-ui.md) |
| A function of your app that a model can call, such as a search in your database | [Your own tool](./ai-chat.md#adding-your-own-tools) |
| A component of your app on the board, with full access to the page | A [dynamic object](./dynamic-objects.md) |

:::info[Preview]
Widgets are a preview. Until Upmade 1.0, the format of widgets may change in a minor release. Each release supports the current version of the format and the one before it.
:::

In the demo below, the board has a document and a spreadsheet. Click one to select it, then edit a text or a cell. Ctrl+Z takes your change back.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/vue"
  demoPath="/advanced/widgets/document-spreadsheet"
  repoFiles={['src/pages/advanced/widgets/WidgetsDocumentSpreadsheetPage.vue', 'src/pages/advanced/widgets/widgets-content.ts']}
/>

## Install and Register

Widgets come with Upmade 0.7.4. All apps that open a board with widgets need this version or a later one, so [update all of them first](#versions-and-missing-widgets).

Each widget is an npm package:

```bash
npm install @upmade/widget-document @upmade/widget-spreadsheet
```

Pass the widgets to the editor's `widgets` prop:

```html title="Board.vue"
<script setup lang="ts">
import { UpmadeEditor } from '@upmade/vue-editor'
import { documentWidget } from '@upmade/widget-document'
import { spreadsheetWidget } from '@upmade/widget-spreadsheet'

const widgets = [documentWidget, spreadsheetWidget]
</script>

<template>
  <UpmadeEditor :widgets="widgets" style="display: block; width: 100%; height: 100vh" />
</template>
```

At first, your app only loads a short description of each widget. The code of a widget follows when it first comes into view on a board.

If your page has a content security policy, it has to [allow the code of widgets](#content-security-policy).

Other widgets have the keyword [`upmade-widget`](https://www.npmjs.com/search?q=keywords:upmade-widget) on npm. A widget is code of somebody else, so read [what the sandbox prevents](#security) before you add one.

## Toolbar and Chat Menu

Registered widgets show up in the toolbar and in the "+" menu of the [chat box](../fundamentals/controls.md#ai-chatbox). One widget gets a button of its own. Several are in a list, with a search field if there are more than eight.

People click on the board to place a widget, or drag to choose its size. After a click, it gets its own size, or a smaller one if it doesn't fit into the visible part of the board. From the "+" menu, or if somebody chooses it with the keyboard, the widget goes to the middle of the view at once.

People click a widget to select it, and then they can use it. Only the selected widget can be reached with the Tab key. They move it by its titlebar, and click the title of a selected widget to rename it.

To keep a widget out of these menus, for example because only your code adds it, register it with `insertable: false`:

```ts
const widgets = [documentWidget, { widget: spreadsheetWidget, insertable: false }]
```

Lists of your own don't get the widgets by themselves. Add the items to `toolbarItems` and `chatBoxMenuItems`:

```ts
import {
  createWidgetToolbarItem,
  UPMADE_CHAT_BOX_MENU_FILE_ITEM,
  UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM,
  UpmadeSelectionTool,
  type UpmadeToolbarItem,
} from '@upmade/vue-editor'
import { spreadsheetWidget } from '@upmade/widget-spreadsheet'

const toolbarItems: UpmadeToolbarItem[] = [
  { type: 'tool', name: 'selection', tool: UpmadeSelectionTool, icon: 'cursor' },
  createWidgetToolbarItem(), // all widgets
  createWidgetToolbarItem(spreadsheetWidget), // a button for one widget
]

const chatBoxMenuItems = [UPMADE_CHAT_BOX_MENU_FILE_ITEM, UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM]
```

For context menus of your own, see [Controls](../fundamentals/controls.md#context-menu). If you build your own interface around the engine, [`getRegisteredWidgets()`](../api-reference/engine.md#getregisteredwidgets) has the entries for a menu, and [`insertWidget()`](../api-reference/engine.md#insertwidget) places a widget like the menus of the editor do.

## Add a Widget

`addWidget()` places a registered widget. Call it after the editor's `isReady` event:

```html
<script setup lang="ts">
import { getEditorRef, UpmadeEditor } from '@upmade/vue-editor'
import { documentWidget } from '@upmade/widget-document'

const widgets = [documentWidget]
const editor = getEditorRef('editor')

async function addInvitation() {
  await editor.value?.addWidget(documentWidget, {
    x: -250,
    y: -230,
    name: 'Invitation',
    data: {
      pages: {
        // The first page. A document measures in millimeters.
        p1: {
          elements: {
            title: { kind: 'text', order: 1, x: 20, y: 20, width: 170, height: 15, text: 'Summer party', fontSize: 30 },
            date: { kind: 'text', order: 2, x: 20, y: 40, width: 170, height: 8, text: '12 July, from 3 pm', fontSize: 14 },
          },
        },
      },
    },
  })
}
</script>

<template>
  <UpmadeEditor ref="editor" :widgets="widgets" @isReady="addInvitation" />
</template>
```

All options can be left out. `x` and `y` are the top-left corner on the board, and 0 unless you set them. `width` and `height` come from the widget unless you set them. `data` is merged into the data the widget starts with. Its format is described by the widget's types and its README.

`addWidget()` returns the widget. The methods below take this object or its `id`. Keep the object in a `shallowRef()`, because `ref()` changes its type, and TypeScript then refuses it:

```ts
import { shallowRef } from 'vue'
import type { UpmadeWidgetObject } from '@upmade/vue-editor'
import type { DocumentTypes } from '@upmade/widget-document'

const invitation = shallowRef<UpmadeWidgetObject<DocumentTypes> | null>(null)

async function addDocument() {
  invitation.value = (await editor.value?.addWidget(documentWidget)) ?? null
}
```

## Change the Data

Read the data from `widget.data`. To change it, pass only what changes to `updateWidget()`:

```ts
import type { UpmadeWidgetObject } from '@upmade/vue-editor'
import type { DocumentTypes } from '@upmade/widget-document'

async function postpone(invitation: UpmadeWidgetObject<DocumentTypes>) {
  await editor.value?.updateWidget(invitation, {
    pages: {
      p1: {
        elements: {
          date: { text: '19 July, from 3 pm' }, // changes the text only
          title: null, // removes the title
        },
      },
    },
  })
}
```

This is a [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396): objects are merged, arrays and other values are replaced, and `null` removes a key. Each call is one undo step. If the result doesn't fit the widget, the promise rejects and nothing changes.

To find a widget again, for example after a reload, look for its type. TypeScript then knows its `data`, too:

```ts
import { type UpmadeBaseObject, UpmadeWidgetObject } from '@upmade/vue-editor'
import { documentWidget, type DocumentTypes } from '@upmade/widget-document'

const isDocument = (object: UpmadeBaseObject): object is UpmadeWidgetObject<DocumentTypes> =>
  object instanceof UpmadeWidgetObject && object.widgetId === documentWidget.id

async function findDocuments() {
  const objects = await editor.value?.getAllObjects()
  return objects?.filter(isDocument) ?? []
}
```

`objectsUpdated` tells your app when the data changes, no matter who changed it:

```html
<script setup lang="ts">
import { UpmadeEditor, UpmadeWidgetObject, type ObjectsUpdatedEvent } from '@upmade/vue-editor'

function onObjectsUpdated({ objects }: ObjectsUpdatedEvent) {
  for (const { object, changedProperties } of objects) {
    if (object instanceof UpmadeWidgetObject && changedProperties.includes('data')) {
      console.log(object.title, object.data)
    }
  }
}
</script>

<template>
  <UpmadeEditor @objectsUpdated="onObjectsUpdated($event.detail)" />
</template>
```

A widget object that you have kept can be outdated once somebody else has moved or changed the widget. To read its data, use the object from this event or from `getObjectById()`.

## Run an Action

An action does a whole task, such as sorting a table. The README of a widget lists its actions. This one fills a sheet of labels:

```ts
import { documentWidget } from '@upmade/widget-document'

async function addLabels(addresses: string[]) {
  const labels = await editor.value?.addWidget(documentWidget, { name: 'Labels' })
  if (!editor.value || !labels) return

  const { overflowing } = await editor.value.callWidget(labels, 'fill_labels', {
    preset: 'avery-l7160',
    texts: addresses,
  })
  console.log(`${overflowing.length} addresses are too long.`)
}
```

The widget doesn't have to be visible. What the action changes is one undo step, and if it fails, nothing changes.

The names of the actions, their inputs, and their results have types. TypeScript knows them if you pass the widget itself. For an ID, or an object without its type, it accepts any name.

`addWidget()`, `updateWidget()`, `callWidget()`, and `exportWidget()` reject with an [`UpmadeWidgetError`](../api-reference/editor.md#upmadewidgeterror). Its `code` and `message` say what is wrong:

```ts
import { UpmadeWidgetError } from '@upmade/vue-editor'

async function setTitle(sheetId: string, title: string) {
  try {
    await editor.value?.callWidget(sheetId, 'set_cells', { cells: { A1: title } })
  } catch (error) {
    if (!(error instanceof UpmadeWidgetError)) throw error
    console.warn(error.code, error.message)
  }
}
```

In the demo below, "Add Task" runs an action of a checklist, "Complete All" changes its data, and "Export Text" exports it. The panel shows the data, also while you edit the checklist on the board.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/vue"
  demoPath="/advanced/widgets/control"
  repoFiles={['src/pages/advanced/widgets/WidgetsControlPage.vue']}
/>

## Export

People find the exports of a widget, such as PDF or Excel, in its titlebar and its context menu. Your app can start the same download, or get the file:

```ts
import type { UpmadeWidgetObject } from '@upmade/vue-editor'
import type { DocumentTypes } from '@upmade/widget-document'

async function sendInvoice(invoice: UpmadeWidgetObject<DocumentTypes>) {
  await invoice.downloadExport('pdf') // saves the file, like the titlebar

  const file = await editor.value?.exportWidget(invoice, 'pdf') // returns a File
  await fetch('/api/invoices', { method: 'POST', body: file })
}
```

`invoice.exports` lists the formats with their titles. The file is named after the widget.

When you [export the board](./import-export.md) as PNG or SVG, the picture shows a card with the icon and the title in place of a widget.

## Agents

[Agents](./ai-agents.md) and [chat sessions](./ai-chat.md) can use every registered widget, without further setup. The [canvas tools](./ai-chat.md#using-the-canvas-tools) then include four more:

| Tool | What it does |
|------|--------------|
| `create_widget` | Places a widget |
| `read_widget` | Returns the widget's guide and its data |
| `update_widget` | Changes the data |
| `call_widget` | Runs an action |

The guide comes from the author of the widget. It has instructions, the actions, and the format of the data. An agent works with this, and never sees the widget as a picture.

Agents may change the data of a widget that a person has selected, because both changes are merged. They don't move, resize, or delete it then.

In the demo below, send the prompt. The model gets the addresses of the customers with a tool of the app, places a document, and fills a sheet of labels. "Undo" takes all of it back in one step. "Total Row" has a second prompt, for the spreadsheet that is already on the board.

<MockedLlmNotice />

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/vue"
  demoPath="/advanced/widgets/agents"
  repoFiles={['src/pages/advanced/widgets/WidgetsAgentsPage.vue', 'src/pages/advanced/widgets/agents-script.ts', 'src/pages/advanced/widgets/customers-tool.ts', 'src/pages/advanced/widgets/widgets-content.ts']}
/>

### Writing Prompts

A prompt doesn't have to name a tool. Say what you want and what goes into it. The model picks the widget by its title and description:

- "Make a spreadsheet with our travel costs per month and a total."
- "Fill Avery L7160 labels with these addresses."
- "Translate this document into German.", with the document as a [reference](./ai-chat.md#referring-to-objects).

Rules for every prompt belong in the session's `instructions`:

```ts
import { createHttpTransport, UpmadeChatSession } from '@upmade/vue-editor'

const session = new UpmadeChatSession({
  transport: createHttpTransport('/api/chat'),
  instructions:
    'Use the document widget for everything that will be printed, and the spreadsheet widget for tables with numbers. ' +
    'Check the layout of a document before you say that it is done.',
})
```

The model also reads the texts in a widget, and these may come from anybody on the board. So let the user confirm before one of your own tools does something that can't be taken back.

### What Agents May Do

To keep agents away from a widget, register it with `agents: false`. They still see that it is there, and can move it.

```ts
const widgets = [documentWidget, { widget: spreadsheetWidget, agents: false }]
```

The author of a widget decides how agents use its data, with `agents.data` in the definition:

| Value | Agents can |
|-------|------------|
| `'write'` (default) | Read and change the data, and run actions |
| `'read'` | Read the data, and run actions |
| `'none'` | Run actions |

If you run a tool loop of your own, call [`agent.tools()`](../api-reference/agent.md#tools) after `addAgent()`, and again when `widgets` change.

## App Services

A widget can't use your server or the accounts of your users. If it needs to, it asks for a service, which is a function of your app. You approve a service by providing the function:

```ts
import type { UpmadeWidgetRegistration } from '@upmade/vue-editor'
import { photoWidget } from '@acme/widget-photo'

const widgets: UpmadeWidgetRegistration[] = [
  {
    widget: photoWidget,
    services: {
      'remove-background': async ({ image }: { image: Blob }, { signal }) => {
        const response = await fetch('/api/remove-background', { method: 'POST', body: image, signal })
        if (!response.ok) throw new Error('The background could not be removed.')
        return { image: await response.blob() }
      },
    },
  },
]
```

- Keys stay in your app or on your server. The widget only gets the result.
- Inputs and results are checked against the schemas of the widget. Files arrive as `Blob`.
- If the function throws, the widget gets the message. The whole error is in the console of your app.
- `signal` is aborted when nobody needs the result anymore.
- `caller` is `'user'`, `'agent'`, or `'app'`. It doesn't prove that a person clicked. Before something that can't be taken back, such as sending an email, ask the user in your own dialog.

If a widget asks for a service that your app doesn't provide, the console says which one and how to add it. The rest of the widget works without it. To add or remove a service later, pass a new array. Running widgets that are affected load again then. If you only replace the function of a service, they keep running.

In the demo below, press "Remove Background". The photo widget gives its picture to a function of the app, and gets it back without the background. The panel shows the call.

<LiveDemo
  repoUrl="https://github.com/kasual1/upmade/tree/main/apps/demos/vue"
  demoPath="/advanced/widgets/services"
  repoFiles={['src/pages/advanced/widgets/WidgetsServicesPage.vue', 'src/pages/advanced/widgets/remove-background.ts']}
/>

## Servers

A widget can't load data from any server unless you approve it. List the hosts in `network`, each with a port if it isn't the usual one:

```ts
import { ratesWidget } from '@acme/widget-rates'

const widgets = [{ widget: ratesWidget, network: ['api.acme.com'] }]
```

Only hosts that the widget asks for are approved. The console names those that are missing. The server gets everything the widget sends, but no cookies. It sees `Origin: null` and has to allow it with CORS, so a server of your own is easier to reach with a service. If your page has a content security policy, it has to [allow these hosts](#content-security-policy) too.

## Working Together and Undo

Several people and agents can use a widget at the same time. For this, everybody needs a [`user`](./collaboration.md#users) with an ID of their own. Otherwise, people take each other's selection away, also while somebody types in the widget.

- Different parts of the data are merged. If two people change the same value, the last change wins.
- Undo takes back your own changes, one at a time. It never overwrites what somebody else changed later.
- A model in a chat session works as the user, so the user can undo everything that one prompt changed in one step. An [agent](./ai-agents.md) has an undo history of its own, as on the rest of the board.
- If somebody deletes a widget and undoes that, the widget comes back with the data they had at that moment. What others changed in it and had not synced yet, for example while they were offline, is lost. What they removed comes back.
- The selection, the scroll position, and half-typed text aren't shared. They are lost when the page reloads.

A widget in a group can't be used. Ungroup it first.

## Versions and Missing Widgets

Update all apps before you register the first widget: every app that opens a board with widgets needs Upmade 0.7.4 or later.

A board stores the data of its widgets, never their code. So it depends on your app whether a widget runs:

| Situation | What people see | What to do |
|-----------|-----------------|------------|
| The widget isn't registered | A placeholder: "This widget is not installed" | Install and register it |
| The data comes from a newer version of the widget | A placeholder: "This object needs a newer version" | Update the widget's package |
| The data comes from an older version | The widget. It converts the data when it opens | Nothing |
| The widget crashed, or the board stopped it | A placeholder with a "Reload" button | Reload it. Its data is stored. The console says why it was stopped |

A placeholder keeps the data. People can move, copy, and delete it, and it is part of exports of the board.

To convert older data, the board has to be in sync with the server first. Until then, the widget can only be read. A provider of your own needs [`synced`](../api-reference/providers.md#sync-provider-interface) if its `connect()` resolves earlier.

Use the same version of a widget in all your apps. If somebody changes data offline with an older version while others convert it, these changes arrive unconverted, and the widget may not show them. And undo leaves out changes from before a conversion.

`widget.availability` tells your code whether a widget can be used. See [Widget Object](../api-reference/objects.md#widget-object).

## Files

Files that people add to a widget, such as photos, are stored where the board keeps its images: in the browser, unless you set `assetStorageConfig`. Without a server for them, other people don't see these files. Name your server and pass the configuration to the editor with `:assetStorageConfig="assetStorageConfig"`:

```ts
import { HttpAssetProvider, IndexedDBAssetProvider, type UpmadeAssetStorageConfig } from '@upmade/vue-editor'

const assetStorageConfig: UpmadeAssetStorageConfig = {
  providers: [
    IndexedDBAssetProvider, // keeps a copy in the browser
    HttpAssetProvider.with({
      uploadUrl: () => '/api/assets',
      resolveUrl: id => `/api/assets/${encodeURIComponent(id)}`,
    }),
  ],
}
```

- The server gets each file as a `POST` request with a form: the `file`, and `metadata` as JSON with the `id` and the type. It has to store the file under this `id`, because the board asks for it with the same one.
- It has to accept every type of file that your widgets store, with up to 32 MB each.
- Your app can also write a reference to a file that is on the server already into the data, as `{ $asset: id }`. Widgets can only read files whose ID has at most 128 characters, consists of letters from A to Z, digits, `-`, `_`, and `.`, and doesn't begin with a `.`.

The data of a widget only has references to its files. When you [export the board as JSON](./import-export.md#exporting-the-workspace), the files of widgets are handled like images.

## Titlebar and Rotation

Widgets have a [titlebar](../fundamentals/controls.md#object-titlebar) by default, with an icon, the title, which people can change, and the exports. They can't be rotated. Both are defaults of [`objectConfig`](../fundamentals/objects.md#configuring-objects), so functions of your own replace them. Include the widgets there:

```ts
import { UpmadeIframeObject, UpmadeWidgetObject, type UpmadeObjectConfig } from '@upmade/vue-editor'

const objectConfig: UpmadeObjectConfig = {
  hasTitlebar: object => object instanceof UpmadeIframeObject || object instanceof UpmadeWidgetObject,
  isRotatable: object => !(object instanceof UpmadeIframeObject || object instanceof UpmadeWidgetObject),
}
```

An `objectTitlebar` of your own applies to widgets too. Add the exports to it:

```ts
import { UPMADE_WIDGET_EXPORT_TITLEBAR_ELEMENTS, type UpmadeObjectTitlebarConfig } from '@upmade/vue-editor'

const objectTitlebar: UpmadeObjectTitlebarConfig = {
  left: [{ id: 'title', type: 'title', isEditable: true }],
  right: [...UPMADE_WIDGET_EXPORT_TITLEBAR_ELEMENTS],
}
```

## Theme

Widgets follow the [theme](../customization/themes.md) of your app, also when it changes. They know these values of it:

| In a widget | In your theme |
|-------------|---------------|
| Background | `dialog.backgroundColor` |
| Bars and other areas on it | `textInput.suffixBackground` |
| Text | `global.textPrimary` |
| Less important text | `textInput.suffixColor` |
| Lines | `global.borderColor` |
| Buttons and other accents | `global.primaryColor` |
| Text on an accent | `global.primaryTextColor` |
| Errors | `notificationCard.errorPillColor` |
| Font | `global.fontFamily` |
| Rounded corners | `object.borderRadius` |

What your theme leaves out comes from the built-in light or dark theme. So if the bars in a widget look gray next to your own colors, set `textInput.suffixBackground`.

## Security

A widget is code of somebody else on a board with other people's work. The sandbox holds it back:

- It can't read your page, its cookies, its storage, or other objects on the board. It knows its own data, name, and size, the theme, and the language.
- It can only load data from the servers that you approve, and only call the services that you provide. Nothing on a board can add to that.
- The board checks every change, and stops a widget that sends too much.

This is a guard, not full isolation. The sandbox doesn't prevent the following:

- **Data gets out.** A widget can send out what it knows by putting it into an address that the browser loads, also without an approved server. With `frame-src` in your [content security policy](#content-security-policy), you can keep it from opening other pages in its frame. But no policy stops every way.
- **An approved server** gets everything the widget knows.
- **A widget sees keys that aren't meant for it.** The selected widget can take the keyboard focus at any time, also from other fields on your page. If another widget takes it, the board gives it back, and stops the widget when that happens more than 10 times in 10 minutes. Until the board reacts, the widget sees what is typed. In our tests in Chromium, this was usually none to three of 36 keys, and at most nine. Firefox and Safari aren't measured yet. Afterwards, people may have to click into their field again, above all if it is in an iframe of your app.
- **A widget shows something false,** such as a form that asks for a password.
- **An endless loop** in a widget slows down or freezes your page.

So only register widgets you trust with the data of the board, and look at what has changed before you update them.

## Content Security Policy

If your page has a [content security policy](https://developer.mozilla.org/docs/Web/HTTP/Guides/CSP), it applies to the widgets on the board too. Next to what your app needs itself, it has to allow the following:

| Directive | Value | What it is for |
|-----------|-------|----------------|
| `script-src` | `'unsafe-inline'` | The code of every widget |
| `script-src` | `blob:` | Code that a widget loads when it needs it, such as the PDF export of the document and the formulas of the spreadsheet |
| `script-src` | `'wasm-unsafe-eval'` | WebAssembly, for the formulas of the spreadsheet, also when a sheet with formulas is exported |
| `style-src` | `'unsafe-inline'` | The styles of every widget |
| `img-src` | `data:` and `blob:` | Icons of widgets, and images in them |
| `connect-src` | Such as `https://api.acme.com`, for a WebSocket also `wss://api.acme.com` | [Servers](#servers) that you have approved, and the server of your [files](#files) |

For a page with the document, the spreadsheet, and a widget that uses `api.acme.com`, this policy is enough:

```text
default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.acme.com; frame-src 'none'
```

- **No nonce, no hash, and no `'strict-dynamic'`** in `script-src`. Browsers ignore `'unsafe-inline'` next to them, and no widget starts. This is only about the page with the board, so your other pages can keep a stricter policy.
- **`frame-src 'none'`** is fine, unless your app shows other pages in iframes itself.
- **Other widgets may need more:** `font-src data:` for fonts that they bring along, `media-src data: blob:` for sounds and videos, and `worker-src blob:` for workers if your policy has this directive.

If the policy blocks a widget, people see "This widget stopped working", and the console says why.

## Limits

| What | Limit |
|------|-------|
| Data of a widget, as JSON | 8,000,000 characters |
| One update, or all updates of an action | 1,000,000 characters |
| One file | 32,000,000 bytes |
| The files that a widget stores in a minute | 300 files and 2,000,000,000 bytes |
| An action | 30 seconds, or up to 300 if the widget asks for it |
| An export | 120 seconds |
| Converting older data | 30 seconds |
| What an agent reads at once | 50,000 characters. It reads larger data in parts |

Every widget on a board is a page of its own. It starts when it comes into view and then keeps running, so many large widgets make a board slower.

## Build Your Own Widget

The widget kit creates a package with an example. It needs Node.js 22.12 or later:

```bash
npx @upmade/widget-kit init acme-widget-checklist
cd acme-widget-checklist
npm install
npm run dev
```

`npm run dev` opens your widget on a board and updates it while you edit the code. It can show a second person, run the actions, and list what goes wrong. With `--framework`, `init` sets up React, Vue, or Svelte.

Before you publish, check and build the package:

```bash
npm run check
npm run build
```

The [author guide](https://github.com/kasual1/upmade/blob/main/libs/widget/README.md) explains the definition, the data, actions for agents, and how to test and publish a widget.

## API Details

For the full list of related APIs, see the following reference sections.

- [Editor: Widgets](../api-reference/editor.md#widgets)
- [Widget Object](../api-reference/objects.md#widget-object)
- [Widget Tool](../api-reference/tools.md#widget-tool)
- [LLM Tools](../api-reference/agent.md#llm-tools)
- [Theming: Widget Menu](../api-reference/theming.md#widget-menu)
- [Localization Terms: Widgets](../api-reference/localization-terms.md#widgets)
