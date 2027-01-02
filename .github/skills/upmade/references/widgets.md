# Widgets

A widget is a small app on the board that comes as an npm package, such as a document or a spreadsheet. It runs in a sandboxed iframe, and its data is stored with the board: people edit it together, undo works, and agents can use it. Everything here works the same in Angular, React and Vue. Only the bindings in [Register](#register) differ. In the other snippets, replace `@upmade/react-editor` with the wrapper package of the application.

## Before you start

- **All clients need 0.7.4 or later before the first widget is registered.** This goes for every app and every open tab that shows the same boards. Check the installed versions, and tell the user if another app shares the boards.
- **Is a widget the right thing?** For one interface that a model writes for one task, use generated UI (`UpmadeIframeObject`). For a function that a model can call, use a tool of the app. For a component of the app with full access to the page, use a dynamic object. A widget is for the same small app on many boards, with data that people and agents share.
- Widgets are a preview until Upmade 1.0.
- A widget is code of somebody else. The sandbox keeps it away from the page and from other objects, but a widget can send out what it knows, and no policy stops every way. Only register packages that the user trusts with the data of the board.
- If the page has a content security policy, it also applies to widgets, see [Content security policy](#content-security-policy). Ask the user before you loosen it.

## Install

```bash
npm install @upmade/widget-document @upmade/widget-spreadsheet
```

| Package | Export | Types | Actions | Exports |
| --- | --- | --- | --- | --- |
| `@upmade/widget-document` | `documentWidget` | `DocumentTypes`, `DocumentData` | `add_page`, `fill_labels`, `add_image`, `check_layout` | `pdf` |
| `@upmade/widget-spreadsheet` | `spreadsheetWidget` | `SpreadsheetTypes`, `SpreadsheetData` | `get_range`, `set_cells`, `insert_rows`, `insert_columns`, `delete_rows`, `delete_columns`, `format_cells`, `sort_range` | `csv`, `xlsx` |

Their data, actions and limits are in `node_modules/@upmade/widget-document/README.md` and `node_modules/@upmade/widget-spreadsheet/README.md`. Read the one you need. Other widgets have the keyword `upmade-widget` on npm.

## Register

Pass the definitions to `widgets`, and use the methods after the ready event. To change `widgets` later, pass a new array.

React. In Next.js, put `'use client'` at the top of the file, because widgets contain functions and a server component can't pass these on:

```tsx
import { useRef } from 'react';
import { UpmadeEditor, type HTMLUpmadeEditorElement } from '@upmade/react-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

const widgets = [documentWidget, spreadsheetWidget]; // outside the component, so that it stays the same array

export function Board() {
  const editorRef = useRef<HTMLUpmadeEditorElement | null>(null);

  async function onReady() {
    await editorRef.current?.addWidget(documentWidget, { x: 0, y: 0, name: 'Invitation' });
  }

  return (
    <UpmadeEditor
      ref={editorRef}
      editorId="board"
      widgets={widgets}
      onIsReady={() => void onReady()}
      style={{ display: 'block', width: '100%', height: '100vh' }}
    />
  );
}
```

Vue:

```html
<script setup lang="ts">
import { getEditorRef, UpmadeEditor } from '@upmade/vue-editor'
import { documentWidget } from '@upmade/widget-document'
import { spreadsheetWidget } from '@upmade/widget-spreadsheet'

const widgets = [documentWidget, spreadsheetWidget]
const editor = getEditorRef('editor')

async function onReady() {
  await editor.value?.addWidget(documentWidget, { x: 0, y: 0, name: 'Invitation' })
}
</script>

<template>
  <UpmadeEditor
    ref="editor"
    editorId="board"
    :widgets="widgets"
    @isReady="onReady"
    style="display: block; width: 100%; height: 100vh"
  />
</template>
```

Angular:

```ts
import { ChangeDetectionStrategy, Component, viewChild } from '@angular/core';
import { UpmadeEditor } from '@upmade/angular-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

@Component({
  selector: 'app-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UpmadeEditor],
  template: `<upmade-editor editorId="board" [widgets]="widgets" (isReady)="onReady()"></upmade-editor>`,
  styles: [`upmade-editor { display: block; width: 100%; height: 100vh; }`],
})
export class BoardComponent {
  readonly widgets = [documentWidget, spreadsheetWidget];
  private readonly editor = viewChild.required(UpmadeEditor);

  async onReady(): Promise<void> {
    await this.editor().addWidget(documentWidget, { x: 0, y: 0, name: 'Invitation' });
  }
}
```

The engine has the same prop and the same methods. It has no menus. For a menu of the application, `getRegisteredWidgets()` has the entries, and `insertWidget('upmade.document')`, a method of the engine only, places a widget in the middle of the view. To let people click or drag on the board, register `UpmadeWidgetTool` with `{ widget: 'upmade.document' }`.

An entry of `widgets` is a definition or an object with more settings. Type such a list as `UpmadeWidgetRegistration[]`:

| Field | What it does |
| --- | --- |
| `widget` | The definition |
| `services` | Functions of the app that the widget may call, see [Services and servers](#services-and-servers) |
| `network` | Hosts that the widget may reach |
| `agents: false` | Agents see that the widget is there, but not its data and actions |
| `insertable: false` | Keeps it out of the menus. Code can still add it |

Registered widgets show up in the default toolbar and in the default "+" menu of the chat box. Lists of the application's own need the items:

```ts
import {
  createWidgetToolbarItem,
  UPMADE_CHAT_BOX_MENU_FILE_ITEM,
  UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM,
  UpmadeSelectionTool,
  type UpmadeToolbarItem,
} from '@upmade/react-editor';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

export const toolbarItems: UpmadeToolbarItem[] = [
  { type: 'tool', name: 'selection', tool: UpmadeSelectionTool, icon: 'cursor' },
  createWidgetToolbarItem(), // all widgets
  createWidgetToolbarItem(spreadsheetWidget), // a button for one widget
];

export const chatBoxMenuItems = [UPMADE_CHAT_BOX_MENU_FILE_ITEM, UPMADE_CHAT_BOX_MENU_WIDGETS_ITEM];
```

## Add, update, call, export

The methods are on the editor and the engine. `UpmadeWidgetMethods` is their type, so this module works with the React ref's `current`, the Vue ref's `value` and Angular's `this.editor()`:

```ts
import { UpmadeWidgetError, type UpmadeWidgetMethods, type UpmadeWidgetObject } from '@upmade/react-editor';
import { documentWidget, type DocumentTypes } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

export function addInvitation(editor: UpmadeWidgetMethods) {
  return editor.addWidget(documentWidget, {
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
  });
}

export async function postpone(editor: UpmadeWidgetMethods, invitation: UpmadeWidgetObject<DocumentTypes>) {
  await editor.updateWidget(invitation, {
    pages: { p1: { elements: { date: { text: '19 July, from 3 pm' }, title: null } } },
  });
}

export async function printLabels(editor: UpmadeWidgetMethods, addresses: string[]): Promise<File | undefined> {
  const labels = await editor.addWidget(documentWidget, { name: 'Labels' });
  if (!labels) return;
  const { overflowing } = await editor.callWidget(labels, 'fill_labels', { preset: 'avery-l7160', texts: addresses });
  if (overflowing.length > 0) console.warn(`${overflowing.length} addresses are too long.`);
  return editor.exportWidget(labels, 'pdf');
}

export async function addPrices(editor: UpmadeWidgetMethods) {
  const sheet = await editor.addWidget(spreadsheetWidget, { name: 'Prices', width: 480, height: 320 });
  if (!sheet) return;
  try {
    await editor.callWidget(sheet, 'set_cells', {
      cells: { A1: 'Flour', B1: 1.2, A2: 'Oil', B2: 9.8, A3: 'Total', B3: '=SUM(B1:B2)' },
    });
    await editor.callWidget(sheet, 'format_cells', { range: 'B1:B3', format: { number: 'currency:EUR:2' } });
  } catch (error) {
    if (!(error instanceof UpmadeWidgetError)) throw error;
    console.warn(error.code, error.message);
  }
}
```

- `addWidget` takes `x`, `y`, `width`, `height`, `name` and `data`, all optional. `x` and `y` are the top-left corner, not `translateX` and `translateY`. `data` is merged into the data that the widget starts with.
- `updateWidget` takes only what changes, as a JSON Merge Patch: objects are merged, arrays and other values are replaced, `null` removes a key. Don't mutate `widget.data`, it is frozen.
- `callWidget` runs an action, also if the widget isn't visible. In a spreadsheet, use the actions instead of `updateWidget`: its data has internal row and column ids.
- Each of these calls is one undo step. If one fails, it changes nothing and rejects with an `UpmadeWidgetError` that has a `code` and a `message`.
- `exportWidget` returns a `File`. `widget.downloadExport('pdf')` saves it like the titlebar does, and `widget.exports` lists the formats.
- The names and inputs of actions have types if you pass the definition or a typed `UpmadeWidgetObject<DocumentTypes>`. With an id, any name is accepted.
- `widget.availability` is `'ready'` if the widget can be used.
- Vue: keep a widget in a `shallowRef()`, or keep only its `id`. `ref()` changes the type of the object, and TypeScript then refuses it.

To find the widgets of a type again, for example after a reload:

```ts
import { UpmadeWidgetObject, type UpmadeBaseObject } from '@upmade/react-editor';
import { documentWidget, type DocumentTypes } from '@upmade/widget-document';

const isDocument = (object: UpmadeBaseObject): object is UpmadeWidgetObject<DocumentTypes> =>
  object instanceof UpmadeWidgetObject && object.widgetId === documentWidget.id;

export async function findDocuments(editor: { getAllObjects(): Promise<UpmadeBaseObject[]> }) {
  return (await editor.getAllObjects()).filter(isDocument);
}
```

To follow the data, use `objectsUpdated` (`onObjectsUpdated` in React, `@objectsUpdated` in Vue, `(objectsUpdated)` in Angular) and pass `event.detail`:

```ts
import { UpmadeWidgetObject, type ObjectsUpdatedEvent } from '@upmade/react-editor';

export function logWidgetData({ objects }: ObjectsUpdatedEvent): void {
  for (const { object, changedProperties } of objects) {
    if (object instanceof UpmadeWidgetObject && changedProperties.includes('data')) {
      console.log(object.title, object.data);
    }
  }
}
```

An object that was kept can be outdated once somebody else has changed the widget. Read from the object in the event, or from `getObjectById()`.

## Agents

Agents and chat sessions use registered widgets without further setup. The canvas tools then include `create_widget`, `read_widget`, `update_widget` and `call_widget`.

- The author of a widget writes the guide that agents read. The application only adds rules of its own, in `instructions` of `UpmadeChatSession`.
- `agents: false` in the registration keeps agents away from one widget. `agent.tools({ widgets: false })` leaves out the four tools for one agent.
- With a tool loop of your own, call `agent.tools()` after `addAgent()`, and again when `widgets` change.
- A model also reads the texts in a widget, which can come from anybody on the board. Let the user confirm before a tool of the app does something that can't be taken back.

```ts
import { createHttpTransport, UpmadeChatSession } from '@upmade/react-editor';

export const session = new UpmadeChatSession({
  transport: createHttpTransport('/api/chat'),
  instructions:
    'Use the document widget for everything that will be printed, and the spreadsheet widget for tables with numbers. ' +
    'Check the layout of a document before you say that it is done.',
});
```

## Services and servers

A widget can't use the application's server, its keys or the accounts of its users. It declares what it needs, and the application approves it in the registration. The console names what is missing.

```ts
import type { UpmadeWidgetRegistration } from '@upmade/react-editor';
import { photoWidget } from '@acme/widget-photo';

export const widgets: UpmadeWidgetRegistration[] = [
  {
    widget: photoWidget,
    network: ['api.acme.com'],
    services: {
      'remove-background': async ({ image }: { image: Blob }, { signal }) => {
        const response = await fetch('/api/remove-background', { method: 'POST', body: image, signal });
        if (!response.ok) throw new Error('The background could not be removed.');
        return { image: await response.blob() };
      },
    },
  },
];
```

- **Service**: a function of the app. Keys stay in the app or on its server, and the widget only gets the result. Files arrive as `Blob`. If it throws, the widget gets the message. The second argument has `signal` and `caller` (`'user'`, `'agent'` or `'app'`). `caller` doesn't prove that a person clicked, so ask in a dialog of the app before something that can't be taken back.
- **Server**: hosts in `network`, each with a port if it isn't the usual one. Requests have no cookies and `Origin: null`, and the server has to allow that with CORS. If the server belongs to the application, prefer a service.

Running widgets load again if `widgets` changes their definition, their hosts or the names of their services. Replacing only the function of a service doesn't reload them.

## Content security policy

Next to what the application needs itself, the page with the board has to allow:

| Directive | Value | What it is for |
| --- | --- | --- |
| `script-src` | `'unsafe-inline'` | The code of every widget |
| `script-src` | `blob:` | Code that a widget loads later: the PDF export of the document, the formulas and the Excel export of the spreadsheet |
| `script-src` | `'wasm-unsafe-eval'` | WebAssembly for the formulas of the spreadsheet, also when a sheet with formulas is exported |
| `style-src` | `'unsafe-inline'` | The styles of every widget |
| `img-src` | `data:` and `blob:` | Icons and images |
| `connect-src` | The hosts in `network`, and the server of `assetStorageConfig` | Requests of widgets, and their files |

- No nonce, hash or `'strict-dynamic'` in `script-src`: browsers then ignore `'unsafe-inline'`, and no widget starts. Use them on other pages only.
- `frame-src 'none'` is fine for widgets.
- Other widgets may need `font-src data:`, `media-src data: blob:` or `worker-src blob:`.

## Titlebar and rotation

By default, a widget has a titlebar with its icon, its title, which people can change, and its exports, and it can't be rotated. Functions in `objectConfig` replace these defaults for all objects, and an `objectTitlebar` of the application replaces the content for widgets too. So include the widgets there. This gives generated UI a titlebar as well:

```ts
import {
  UPMADE_WIDGET_EXPORT_TITLEBAR_ELEMENTS,
  UpmadeIframeObject,
  UpmadeWidgetObject,
  type UpmadeBaseObject,
  type UpmadeObjectConfig,
  type UpmadeObjectTitlebarConfig,
} from '@upmade/react-editor';

const isFrame = (object: UpmadeBaseObject) => object instanceof UpmadeIframeObject || object instanceof UpmadeWidgetObject;

export const objectConfig: UpmadeObjectConfig = {
  hasTitlebar: isFrame,
  isRotatable: object => !isFrame(object),
};

export const objectTitlebar: UpmadeObjectTitlebarConfig = {
  left: [{ id: 'title', type: 'title', isEditable: true }],
  right: [...UPMADE_WIDGET_EXPORT_TITLEBAR_ELEMENTS],
};
```

Keep the titlebar. People move a widget by it, because a selected widget gets the clicks and drags on it.

## Files, collaboration and missing widgets

- Files in a widget are stored where the board keeps its images (`assetStorageConfig`). A server for them has to accept every type of file that the widgets store, with up to 32 MB each, and to store it under the `id` from the `metadata` of the upload. Only then others see the file. The app can write a reference to a file that is on the server already into the data, as `{ $asset: id }`. Such an id has only letters from A to Z, digits, `-`, `_` and `.`, at most 128 characters, and no `.` at the beginning. Widgets can't read other files. Encode the id in `resolveUrl`: `/api/assets/${encodeURIComponent(id)}`.
- On a shared board, everybody needs a `user` with an `id` of their own, also guests: `{ id: crypto.randomUUID(), displayName: 'Guest', isGuest: true }`. With `isGuest`, the editor still offers them to sign in. Otherwise people take each other's selection away and stop each other while they type in a widget.
- Different parts of the data are merged. If two people change the same value, the last change wins. If somebody deletes a widget and undoes that, changes of others that hadn't arrived before are lost. A sync provider of your own needs `synced` if its `connect()` resolves before the board has the server's data.
- A board stores the data of a widget, never its code. A widget that isn't registered, or whose data comes from a newer version of its package, shows a placeholder and keeps its data. Register or update the package. Don't delete the object.
- PNG and SVG exports of the board show a card with the icon and the title of a widget.

## Build your own widget

Use the kit. It needs Node.js 22.12 or later, and the package is separate from the application:

```bash
npx @upmade/widget-kit init acme-widget-checklist # --framework react|vue|svelte
cd acme-widget-checklist
npm install
npm run dev   # shows it on a board, with a second person, its data and its actions
npm test
npm run check # the definition, schemas and sizes
npm run build # writes dist, which an app can register
```

One type describes the widget for all sides:

```ts
// src/types.ts
export interface Checklist {
  data: { title: string; items: { [id: string]: { text: string; done: boolean; order: number } } };
  actions: { add_items: { input: { texts: string[] }; output: { added: number } } };
  exports: 'txt';
}
```

The definition:

```ts
// widget.config.ts
import { defineWidget } from '@upmade/widget';
import type { Checklist } from './src/types';

export type { Checklist };

export const checklistWidget = defineWidget<Checklist>({
  id: 'acme.checklist', // boards store it, so it never changes
  title: { en: 'Checklist', de: 'Checkliste' },
  description: 'A list of tasks to tick off.',
  size: { width: 320, height: 400, minWidth: 220, minHeight: 200 },
  entry: './src/main.ts',
  data: {
    version: 1,
    schema: {
      type: 'object',
      required: ['title', 'items'],
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        items: {
          description: 'The tasks by id, sorted by "order".',
          type: 'object',
          additionalProperties: {
            type: 'object',
            required: ['text', 'done', 'order'],
            additionalProperties: false,
            properties: { text: { type: 'string' }, done: { type: 'boolean' }, order: { type: 'number' } },
          },
        },
      },
    },
    initial: { title: 'To do', items: {} },
  },
  actions: {
    add_items: {
      description: 'Adds tasks at the end of the list. Returns how many were added.',
      inputSchema: {
        type: 'object',
        required: ['texts'],
        additionalProperties: false,
        properties: { texts: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } } },
      },
      examples: [{ texts: ['Buy milk', 'Call Anna'] }],
    },
  },
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
  agents: { instructions: 'Use add_items for new tasks. To tick a task off, set its "done" to true.' },
});
```

The code in the iframe:

```ts
// src/main.ts
import { connect, newId, sortByOrder, type UpmadeWidgetClient } from '@upmade/widget/client';
import type { Checklist } from './types';

const widget: UpmadeWidgetClient<Checklist> = await connect<Checklist>({
  actions: {
    add_items({ texts }, { data }) {
      const last = Math.max(0, ...Object.values(data.get().items).map(item => item.order));
      data.update({
        items: Object.fromEntries(texts.map((text, i) => [newId(), { text, done: false, order: last + i + 1 }])),
      });
      return { added: texts.length };
    },
  },
  exports: {
    txt: ({ data }) => new Blob([sortByOrder(data.items).map(([, item]) => item.text).join('\n')]),
  },
});

document.body.innerHTML = '<input aria-label="Title"><ul></ul>';
const list = document.querySelector('ul')!;

function render({ items }: Checklist['data']) {
  list.replaceChildren(
    ...sortByOrder(items).map(([id, { text, done }]) => {
      const label = document.createElement('label');
      const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox', checked: done });
      checkbox.addEventListener('change', () => widget.data.update({ items: { [id]: { done: checkbox.checked } } }));
      label.append(checkbox, text);
      const row = document.createElement('li');
      row.append(label);
      return row;
    }),
  );
}

widget.bindText(document.querySelector('input')!, ['title']);
widget.data.subscribe(({ data }) => render(data));
render(widget.data.get());
widget.ready();
```

A test, with the board played by `createTestHost`:

```ts
// @vitest-environment jsdom
// src/main.spec.ts
import { createTestHost } from '@upmade/widget/testing';
import { expect, test } from 'vitest';
import { checklistWidget } from '../widget.config';

const host = createTestHost(checklistWidget); // before the widget starts
await import('./main');
await host.ready();

test('adds tasks', async () => {
  expect(await host.callAction('add_items', { texts: ['Buy milk'] })).toEqual({ added: 1 });
  await expect.poll(() => document.querySelector('li')?.textContent).toBe('Buy milk');
});
```

- Store lists as objects by id with an `order`, not as arrays. Arrays are replaced as a whole, so two people would overwrite each other. `newId`, `orderBetween` and `sortByOrder` help.
- Write small updates with only what changes, and render from `widget.data`. Changes of other people and undo come in through `subscribe`.
- Use `bindText` for text inputs. It keeps the cursor when somebody else types.
- The example draws the whole list again for each change, which takes the focus away. Keep the elements that stay, or use a framework. The code that `init` creates does this.
- The author guide, `node_modules/@upmade/widget/README.md`, has everything else: undo, migrations for older data, files, services, servers, theme, language and limits. Read its section about the data before you write the schema. The commands and the bundling are in `node_modules/@upmade/widget-kit/README.md`.
- `@upmade/widget` is the only entry in `dependencies`. The build bundles everything else, and the widget can't load code, styles or fonts from the web.
