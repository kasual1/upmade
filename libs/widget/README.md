# @upmade/widget

Write widgets for the [Upmade](https://upmade.io/) infinite canvas. A widget is a small web page in an iframe on the board. Its data is stored with the board, so everybody on the board sees the same content, and agents can work with it.

This package has the widget format, its types and the client that runs inside a widget. It has no dependencies.

| Import                   | Use it in              | What it has                                               |
| ------------------------ | ---------------------- | --------------------------------------------------------- |
| `@upmade/widget`         | `widget.config.ts`     | `defineWidget`, `validateWidgetConfig` and the types      |
| `@upmade/widget/client`  | the code in the iframe | `connect`, `newId`, `orderBetween`, `sortByOrder`, `diff` |
| `@upmade/widget/testing` | your tests             | `createTestHost`, which plays the part of the board       |

The command line [`@upmade/widget-kit`](https://www.npmjs.com/package/@upmade/widget-kit) creates a widget package, shows it on a board while you work on it, and builds it:

```sh
npx @upmade/widget-kit init acme-widget-checklist
cd acme-widget-checklist
npm install
npm run dev
```

**Contents:** [Example](#example-a-checklist) · [Definition](#definition) · [Data](#data) · [Undo](#undo) · [Versions of the data](#versions-of-the-data) · [Agents](#agents) · [Exports and files](#exports-and-files) · [Services and servers](#services-and-servers) · [The page](#the-page) · [Performance](#performance) · [Tests](#tests) · [Limits](#limits) · [Errors](#errors) · [Supported versions](#supported-versions) · [Security](#security) · [Publish](#publish)

## Example: a checklist

One interface describes the widget. The definition, the code in the iframe and the app share it.

```ts
// src/types.ts
export interface Checklist {
  data: { title: string; items: { [id: string]: { text: string; done: boolean; order: number } } };
  actions: { add_items: { input: { texts: string[] }; output: { added: number } } };
  exports: 'txt';
}
```

The definition says what the widget is called, how its data looks and what agents can do with it.

```ts
// widget.config.ts
import { defineWidget } from '@upmade/widget';
import type { Checklist } from './src/types';

export const checklistWidget = defineWidget<Checklist>({
  id: 'acme.checklist',
  title: { en: 'Checklist', de: 'Checkliste' },
  description: 'A list of tasks to tick off.',
  size: { width: 320, height: 400 },
  entry: './src/main.ts',
  data: {
    version: 1,
    schema: {
      type: 'object',
      required: ['title', 'items'],
      properties: {
        title: { type: 'string' },
        items: {
          type: 'object',
          additionalProperties: {
            type: 'object',
            required: ['text', 'done', 'order'],
            properties: { text: { type: 'string' }, done: { type: 'boolean' }, order: { type: 'number' } },
          },
        },
      },
    },
    initial: { title: 'To do', items: {} },
  },
  actions: {
    add_items: {
      description: 'Adds tasks at the end of the list.',
      inputSchema: {
        type: 'object',
        required: ['texts'],
        properties: { texts: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
});
```

The code in the iframe connects to the board, shows the data and writes changes.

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
    txt: ({ data }) =>
      new Blob([
        sortByOrder(data.items)
          .map(([, item]) => item.text)
          .join('\n'),
      ]),
  },
});

document.body.innerHTML = '<input aria-label="Title"><ul></ul>';
const list = document.querySelector('ul')!;

function render({ items }: Checklist['data']) {
  list.replaceChildren(
    ...sortByOrder(items).map(([, item]) => {
      const element = document.createElement('li');
      element.textContent = item.text;
      return element;
    }),
  );
}

widget.bindText(document.querySelector('input')!, ['title']);
widget.data.subscribe(({ data }) => render(data));
render(widget.data.get());
widget.ready();
```

Write the type of `widget` down as here. TypeScript can't find it by itself once an action or export uses `widget`, for example to load a resource or to call a service.

## Definition

`defineWidget` takes these fields and throws an error that lists everything that is wrong. `validateWidgetConfig(config)` returns the same list as texts.

| Field         | What it is                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `id`          | Such as `acme.checklist`, at most 64 characters. Boards store it, so it never changes. `upmade.` is reserved                |
| `title`       | What people see, at most 60 characters                                                                                      |
| `description` | One sentence for people and agents, at most 200 characters                                                                  |
| `icon`        | Optional. A `data:image/` URL, or the name of a [built-in icon](https://upmade.io/docs/react/api-reference/icons/)           |
| `size`        | `width` and `height` of a new widget in pixels. Optional: `minWidth`, `minHeight`                                           |
| `entry`       | The code that runs in the iframe, relative to this file                                                                     |
| `resources`   | Optional. [Large files](#exports-and-files) that are loaded when they are needed                                            |
| `data`        | `version`, `schema` and `initial`. See [Data](#data)                                                                        |
| `actions`     | Optional. What agents and the app can do. See [Agents](#agents)                                                             |
| `exports`     | Optional. Formats people can download, each with `title`, `extension` and `mimeType`                                        |
| `agents`      | Optional. `instructions` for agents, at most 4,000 characters, and how they use the `data`: `'write'`, `'read'` or `'none'` |
| `permissions` | Optional. Servers and functions of the app. See [Services and servers](#services-and-servers)                               |

- Texts can be one string, or one per language: `{ en: 'Checklist', de: 'Checkliste' }`. `en` is required then. It is what agents read, and what people see if their language is missing.
- Schemas are JSON Schema 2020-12. If you use `oneOf`, give all branches a property with a different `const`, such as `kind`. Error messages are much clearer then.

## Data

The data is JSON that the board stores and syncs. Its shape decides what happens when several people work at the same time, so plan it first.

- **Objects with ids, not arrays.** Objects are merged, arrays are replaced as a whole. If two people add a task at once, `items: { [id]: task }` keeps both and `items: task[]` keeps one. Use an array only for values that belong together, such as a point `[x, y]`.
- **Flat, with small values.** Two people can change `text` and `done` of the same task, because these are separate values. If both change the same value, the last change wins.
- **An `order` to sort by.** The keys of an object have no fixed order. `newId()` makes ids, `orderBetween(a, b)` finds a place between two neighbours and `sortByOrder(items)` sorts.
- **No `null`,** except inside arrays. In an update, `null` removes a key.
- **Only what everybody shares.** Keep the selection, the scroll position and open tabs in variables. Keep files as [assets](#exports-and-files), not as text in the data.

```ts
function moveToStart(id: string) {
  const [first] = sortByOrder(widget.data.get().items);
  widget.data.update({ items: { [id]: { order: orderBetween(undefined, first?.[1].order) } } });
}
```

`data.update(patch)` takes only what changes, as a JSON Merge Patch. To get from one state to another, use `diff(from, to)`.

- An update shows at once. If the board refuses it, the change is rolled back and `subscribe` reports it with the origin `rejected`.
- The board checks the whole result against your schema. Two changes that are fine on their own can still be wrong together, such as two people who each add the last allowed entry. So draw the data even if it breaks a rule of yours.
- The data you get is frozen. Parts that didn't change stay the same object, so `===` tells you what to draw again. `subscribe` also gives you the `patch` with exactly what changed.
- `subscribe` reports your own updates too. If its listener updates the data, it should only do so when something is different, or each update causes the next one. After 1,000 of them in a row, the next one is refused.

## Undo

Each update is one step that the person can undo with Ctrl+Z. Undo never overwrites what somebody else changed later.

- Updates in a row with the same `group` are one step. Take a new group for each drag, so that two drags are two steps.
- Use `history: false` for changes nobody wants to undo, such as fetched prices.
- If somebody deletes a widget and undoes that, it comes back with the data they had at that moment. What others changed and had not synced yet is lost.
- Connect text fields with `bindText`. It keeps the caret in place when somebody else types, waits for input methods, and makes one step of the typing. With a `group`, the step includes the update that created the text:

```ts
function addTask(input: HTMLInputElement) {
  const id = newId();
  const group = newId();
  widget.data.update({ items: { [id]: { text: '', done: false, order: 1 } } }, { group });
  widget.bindText(input, ['items', id, 'text'], { group });
  input.focus();
}
```

Ctrl+Z in a text field without `bindText` belongs to the browser.

## Versions of the data

Boards keep data for years. A new optional field is no problem. For every other change of the shape, raise `data.version` and pass a migration to `connect`. This one turns a list of texts into tasks with ids:

```ts
const widget: UpmadeWidgetClient<Checklist> = await connect<Checklist>({
  migrations: {
    2: ({ title, tasks }: { title: string; tasks: string[] }) => ({
      title,
      items: Object.fromEntries(tasks.map((text, i) => [`task-${i}`, { text, done: false, order: i }])),
    }),
  },
});
```

- `migrations[2]` turns version 1 into version 2. Keep all of them: old data runs through one after the other.
- Several people may open the board at once, so a migration has to give the same result every time. Don't use `newId()`, the time or the language in it.
- Somebody may change the data offline with the older version while others convert it. These changes arrive later as they are, and no migration runs for them. So your page has to cope with items in the older format, for example with one that lacks a new field. Keep the old names of fields in a migration where possible.
- Save an example of each old version as `samples/v1.json` and convert it in a [test](#tests). `upmade-widget dev` can load the samples too.
- While old data is being converted, `widget.context.readOnly` is `true`.
- Keep migrations quick, because the whole app can stand still while one runs. If the converted data doesn't arrive within 30 seconds, the board stops the widget and the data stays as it is.
- Who still has an older version of your widget sees a placeholder for newer data. The data stays as it is.

## Agents

An agent first reads the guide of your widget: the instructions, the actions with their inputs and examples, the format of the data and the exports. Then it changes the data directly or calls actions.

`agents.data` decides about the direct way:

| Value               | Agents                          | For                                                     |
| ------------------- | ------------------------------- | ------------------------------------------------------- |
| `'write'` (default) | Read and change the data        | Data that explains itself, such as a checklist          |
| `'read'`            | Read it, change it with actions | Data with rules that a schema can't express             |
| `'none'`            | Only use actions                | Data that is hard to read, such as the cells of a table |

Good actions are like good functions:

- **Do a whole task.** `add_items` with many texts is better than `add_item`. Each call costs time and money.
- **Describe what it does and returns,** and when to use it. Agents choose by the description. Add `examples` for inputs that aren't obvious.
- **Take what an agent knows.** That is a name or a position, rather than an internal id. If ids are needed, return them from another action.
- **Report what an agent can't see.** It gets no picture of your widget. If texts are cut off, a formula has an error or nothing was found, return it: `{ added: 24, tooLong: ['Shipping address'] }`.
- **Fail with a way out.** The message of an error goes to the agent: `There is no sheet "Costs". The sheets are "Budget" and "Plan".`

An agent reads at most 50,000 characters of a result. Let it ask for a part, such as a range or a page. `setSummary('3 of 8 tasks done')` tells agents what is in the widget before they open it.

How actions run:

- The changes of an action are written in one step when it succeeds. If it throws, none of them are.
- After the first `await`, use the `data` from the second argument. `widget.data` belongs to the person again.
- An action has 30 seconds, or `timeoutMs`, at most 300 seconds. Then `signal` is aborted. Pass it to `fetch` and to services.
- Don't wait for layout, `ResizeObserver` or `requestAnimationFrame`. Browsers pause them outside the visible area.
- An action with `annotations: { readOnlyHint: true }` can't change the data.

The names of tasks, cells and pages are content that anybody may have written. Return them as values, and don't repeat them inside instructions.

## Exports and files

People find the `exports` of the definition in the widget's titlebar. The handler gets the data and returns a `Blob`. It has 120 seconds. To offer a download from a button of your own, call `widget.files.save(blob, 'tasks.txt')`. This works while a person uses the widget, up to a minute after that, and during an action that the app calls. It doesn't work during an agent's action.

**Assets** are files that belong to the board, such as photos. Put the reference into the data as it is. The board copies and exports the file together with the widget. A reference is an object with one field: `photo?: { $asset: string }` in the types, and `{ type: 'object', required: ['$asset'], properties: { $asset: { type: 'string' } } }` in the schema. The board creates the id in it. Don't make up your own, because the board only loads files with ids of this form.

```ts
async function setPhoto(file: File) {
  widget.data.update({ photo: await widget.assets.put(file) });
}

async function showPhoto(image: HTMLImageElement) {
  const { photo } = widget.data.get();
  if (photo) {
    const url = URL.createObjectURL(await widget.assets.get(photo));
    image.onload = () => URL.revokeObjectURL(url);
    image.src = url;
  }
}
```

A widget can only read files that it has stored itself or that its data refers to. If a colleague has just added one, `get` waits up to 30 seconds for it.

**Resources** are large files of your package, such as fonts, WebAssembly or the code that writes a PDF. Name them in the definition: `resources: { pdf: './src/pdf.ts', 'inter.ttf': './fonts/Inter.ttf' }`. Everything else is in one script that each widget on a board loads at its start.

```ts
async function toPdf(text: string): Promise<Blob> {
  const [{ createPdf }, font] = await Promise.all([widget.resources.import('pdf'), widget.resources.load('inter.ttf')]);
  return createPdf(text, font);
}

async function useFont(): Promise<void> {
  const font = new FontFace('Inter', await widget.resources.load('inter.ttf'));
  document.fonts.add(await font.load());
}
```

## Services and servers

A widget can't load data from a server by itself. Ask for what you need in `permissions`, each with a reason. The app decides, so the widget has to work without it.

```ts
// src/permissions.ts
import type { UpmadeWidgetConfig } from '@upmade/widget';

export interface Rates {
  data: { base: string };
  services: { 'currency-rates': { input: { base: string }; output: { usd: number } } };
}

export const permissions: UpmadeWidgetConfig<Rates>['permissions'] = {
  services: {
    'currency-rates': {
      reason: 'Shows prices in other currencies.',
      inputSchema: { type: 'object', required: ['base'], properties: { base: { type: 'string' } } },
      outputSchema: { type: 'object', required: ['usd'], properties: { usd: { type: 'number' } } },
    },
  },
  network: [{ host: 'api.acme.com', reason: 'Loads the public price list.' }],
};
```

**Services** are functions of the app. Use them for everything that needs a key or an account. The app checks inputs and results against the schemas. Files can be part of both. In a schema, a file is an object with `type` and `size`.

```ts
async function loadRate(base: string, signal?: AbortSignal) {
  if (!widget.services.has('currency-rates')) {
    return null;
  }
  return (await widget.services.call('currency-rates', { base }, { signal })).usd;
}
```

**Servers** are reached with `fetch` or `WebSocket` over https. List each host by its name, with a port if it isn't the usual one.

- The server sees `Origin: null` and no cookies. It has to answer with `Access-Control-Allow-Origin: *`.
- Load images with `fetch` and show them as a `blob:` URL. `<img src="https://…">` is blocked.
- Everybody can read the code of a widget. Never put an API key into it.

## The page

A widget is a page in a sandboxed iframe. Most of the web works as usual. This doesn't:

| Doesn't work                                   | Use instead                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Scripts, styles, fonts and images from the web | Import them, so the kit puts them into the bundle                                           |
| `localStorage`, cookies, IndexedDB             | The data, or a variable                                                                     |
| `alert()`, `confirm()`, `prompt()`             | Your own HTML, or `<dialog>`                                                                |
| Submitting a `<form>`                          | Click and key handlers                                                                      |
| Links to other pages                           | The address as text that can be copied. Links to a place in the page, such as `#help`, work |
| `navigator.clipboard`                          | The `copy` and `paste` events                                                               |
| `eval()`, `new Function()`                     | Code in the bundle                                                                          |
| An iframe inside the widget                    |                                                                                             |

### Input

People select a widget with a click and then use it. `widget.context.active` tells you whether it is selected.

- The titlebar moves the widget. An element with `data-upmade-drag` does too.
- Escape leaves the widget. If a menu or an editor of yours is open, close it and call `preventDefault()`, and the widget stays selected.
- Scrolling moves the board when nothing below the pointer can scroll. Ctrl+wheel zooms the board.
- A right click opens the menu of the board. Call `preventDefault()` to show your own.
- Enter also confirms a word in an input method, for example in Japanese. Ignore keys with `event.keyCode === 229`. Safari reports `isComposing` too late for that.

A page can be loaded again at any time. What isn't in the data is lost then.

### Look

The theme of the board comes as CSS variables, and changes while the widget is open. `<html data-upmade-theme>` is `light` or `dark`.

| Variable                                              | For                                        |
| ----------------------------------------------------- | ------------------------------------------ |
| `--upmade-color-background`, `--upmade-color-surface` | The page, and areas on it such as toolbars |
| `--upmade-color-text`, `--upmade-color-text-muted`    | Texts                                      |
| `--upmade-color-border`                               | Lines                                      |
| `--upmade-color-accent`, `--upmade-color-accent-text` | Buttons and the text on them               |
| `--upmade-color-danger`                               | Errors                                     |
| `--upmade-font-family`, `--upmade-radius`             | The font, and rounded corners              |

The size of a widget can be anything from its minimum size up. Use container or media queries, and let long content scroll. `widget.context.theme`, `size` and `readOnly` have the same in code, and `widget.onContextChange(fn)` reports changes. Hide or disable controls while `readOnly` is `true`.

### Language

`widget.context.locale` is the language of the board, such as `de-AT`. `<html lang>` is set to it. Use it for your texts and with `Intl`, and watch for changes. Store numbers and dates in the data without a language: `1234.5`, `2026-01-31`.

### Accessibility

- Use real buttons, labels and headings. Give buttons with an icon an `aria-label`.
- Everything has to work with the keyboard, with a visible focus. Return the focus when a dialog closes.
- Keep a contrast of at least 4.5 to 1 in both themes. Don't show a state by color alone.
- Respect `prefers-reduced-motion`.

## Performance

- Every copy of a widget on a board runs its own code. Keep it small, and move what isn't needed at the start to `resources`. `upmade-widget check` warns from 1 MB.
- Draw only what changed. The `patch` in `subscribe` has the ids.
- `Object.keys` and `Object.entries` are slow on objects with many thousand entries. Build an index once and update it from the `patch`.
- Updates are sent at most every 50 milliseconds, so you can call `update` while the pointer moves.
- Everybody who has the board open runs the widget. A timer that writes to the data does so once per person. Write only if the value is old or different, and use `history: false`.
- Move long calculations to a worker, so the page stays usable.
- Large data makes a board slower to load and to sync. 10,000 entries with two fields each take about 0.8 MB.

## Tests

`createTestHost` plays the part of the board in Node.js or jsdom. Create it before the widget connects. Use one per test file: a file that was imported before doesn't run again. Or call `vi.resetModules()` in Vitest, or `jest.resetModules()` in Jest, before the next one.

```ts
import { createTestHost } from '@upmade/widget/testing';
import { checklistWidget } from '../widget.config';

const host = createTestHost(checklistWidget);
await import('./main');

await host.callAction('add_items', { texts: ['Buy milk'] }, { caller: 'app' });
host.update({ title: 'Shopping' }); // Somebody else changes the title.
await host.settled();

document.querySelector('input')!.value; // 'Shopping'
host.undo();
host.data.items; // {}
```

Without `caller`, an agent calls the action. Its changes are not among the steps the person can undo.

- `createTestHost(definition, { data, dataVersion: 1 })` starts with old data and runs your migrations.
- `onDataChange(fn)` reports every change on the board. `setContext({ readOnly: true })` changes what the widget knows.
- `services` are functions by name. `resources` are needed if the definition comes from `widget.config.ts`: `{ pdf: () => import('./pdf'), 'inter.ttf': bytes }`.
- The test host checks that the data is JSON, but not your schema. Pass `validate` to refuse data in a test. `upmade-widget check` checks the schemas, the initial data and the examples.
- To test in a real iframe, pass the `MessagePort` that the page sends as `port`.
- Look at the widget with `upmade-widget dev`: with a second person and a slow network, in both themes, in the smallest size, and with an agent as the caller of your actions.

## Limits

| What                                         | Limit                                    |
| -------------------------------------------- | ---------------------------------------- |
| The data of a widget, as JSON                | 8,000,000 characters                     |
| One update, or all updates of an action      | 1,000,000 characters                     |
| One message, such as the result of an action | 2,000,000 characters                     |
| What an agent reads of a result or the data  | 50,000 characters                        |
| One file                                     | 32,000,000 bytes                         |
| The files that a widget stores in a minute   | 300 files and 2,000,000,000 bytes        |
| Downloads with `files.save()`                | 10 in a minute                           |
| Messages to the board                        | 2,000 in a second                        |
| `setSummary`                                 | 300 characters                           |
| An action                                    | 30 seconds, with `timeoutMs` at most 300 |
| An export                                    | 120 seconds                              |
| The answer with converted data               | 30 seconds                               |
| `ready()`                                    | 30 seconds after an action has started   |

A widget that sends larger messages or more of them is stopped. The client takes care of most of this: it refuses an update that is too large and sends quick updates together.

## Errors

Rejected promises carry an `UpmadeWidgetError` with a `code`, a `message` and, for wrong data, a `path` such as `/items/a/text`. A refused `data.update` is also written to the console, so you can ignore its promise.

| Code          | Meaning                                                               |
| ------------- | --------------------------------------------------------------------- |
| `invalid`     | The data, an input or a result doesn't match its schema or isn't JSON |
| `too-large`   | Something is over a limit                                             |
| `read-only`   | The widget can't be changed now, or the action is read-only           |
| `gone`        | The widget was deleted, or the action has ended                       |
| `not-found`   | There is no such resource or asset                                    |
| `not-allowed` | The app doesn't provide the service, or a download isn't possible now |
| `failed`      | Anything else. The message says what                                  |

## Supported versions

| What                            | Version | Upmade         |
| ------------------------------- | ------- | -------------- |
| Widget format (`apiVersion`)    | 1       | 0.7.4 or later |
| Messages between page and board | 1       | 0.7.4 or later |

- All apps and people who open a board with widgets need Upmade 0.7.4 or later. Update all of them before you register the first widget.
- New optional fields don't change the version of the format. Upmade supports the current format and the one before it. A widget for a newer format shows that it needs a newer version of Upmade.

## Security

A widget is code of somebody else on a board with other people's work. This is what holds it back:

- It runs in an iframe with an origin of its own. It can't read the app's page, cookies or storage, nor other objects on the board. It knows its data, its name and size, the theme and the language.
- It can only load data from the servers that the app has approved, and only call the services that the app provides. What a board contains never adds permissions.
- The board checks every change, and stops a widget that floods it with messages.

This is a guard, not full isolation. It doesn't prevent that

- a widget sends out what it knows, by putting it into an address that the browser loads. With `frame-src` in its own content security policy, an app keeps the widget from opening other pages in its iframe, but no policy stops every way.
- an approved server gets everything the widget knows.
- a widget takes the keyboard focus. The selected widget can do this at any time. If another one does, the board gives the focus back, and stops the widget when that happens more than 10 times in 10 minutes. Until then, the widget may see a few keys that are meant for something else.
- a widget shows something false, such as a form that asks for a password.
- an endless loop makes the whole page slow, or freezes it in some browsers.

So register only widgets you trust with the data of the board, and look at what has changed before you update them. As an author, ask for no more than you need. In a service with consequences, such as sending an email, the app should ask the person first: an agent may be the caller.

## Publish

```json
{
  "name": "@acme/widget-checklist",
  "version": "1.0.0",
  "license": "MIT",
  "keywords": ["upmade-widget"],
  "type": "module",
  "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } },
  "files": ["dist/"],
  "dependencies": { "@upmade/widget": ">=0.7.4 <2" }
}
```

- The keyword `upmade-widget` lets people find the widget on npm.
- `@upmade/widget` is the only package in `dependencies`. The kit bundles everything else, so it belongs in `devDependencies`. Never depend on the engine or the editor.
- The types of your definition are not bundled. If they use another package, for example with `z.infer` from Zod, apps without it lose them, and `build` warns you. Write these types by hand.
- Use `default` in `exports`, not `import`, so that `require()` and Jest find the package too. In Jest, apps have to transform it like other packages with ES modules.
- Put a `LICENSE` file next to `package.json`. The build collects the licenses of bundled packages in `dist/THIRD_PARTY_LICENSES.txt`.
- New data version: a new minor version of the package is enough, because the widget converts old data. But people with the older package can't use converted widgets. Say so in your changelog. A new `id` makes a new widget.

Before you publish:

- [ ] `upmade-widget check --strict` has no complaints, and the tests pass.
- [ ] There is a sample and a test for each old version of the data.
- [ ] Two people can use it at the same time, also when one is offline for a while.
- [ ] Undo takes back one thing at a time, and never somebody else's work.
- [ ] An agent can do the main task with the guide alone.
- [ ] It works without its services and servers.
- [ ] It looks right in both themes, in the smallest size and with long texts.
- [ ] It works with the keyboard alone, and with an input method.
- [ ] It works in Chrome, Firefox and Safari.
- [ ] The README says what it does, which permissions it asks for and why.

## License

MIT
