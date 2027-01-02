# @upmade/widget

Write widgets for the [Upmade](https://upmade.io/) infinite canvas. A widget is a small web page in an iframe on the board. Its data is stored with the board, so everybody on the board sees the same content, and agents can work with it.

This package has the widget format, its types and the client that runs inside a widget. It has no dependencies.

| Import                   | Use it in              | What it has                                               |
| ------------------------ | ---------------------- | --------------------------------------------------------- |
| `@upmade/widget`         | `widget.config.ts`     | `defineWidget`, `validateWidgetConfig` and the types      |
| `@upmade/widget/client`  | the code in the iframe | `connect`, `newId`, `orderBetween`, `sortByOrder`, `diff` |
| `@upmade/widget/testing` | your tests             | `createTestHost`, which plays the part of the board       |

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
import { connect, newId, sortByOrder } from '@upmade/widget/client';
import type { Checklist } from './types';

const widget = await connect<Checklist>({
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

## Data

- The data is JSON without `null`, except inside arrays. In an update, `null` removes a key.
- `data.update(patch)` takes only what changes, as a JSON Merge Patch: `{ items: { [id]: { done: true } } }`.
- Objects are merged, arrays are replaced as a whole. Keep things that several people edit in an object by id, with an `order` to sort by. `newId()` makes the ids, `orderBetween(a, b)` finds a place between two neighbours and `sortByOrder(items)` sorts.
- The data you get is frozen. Parts that didn't change stay the same object, so `===` tells you what to draw again.
- An update shows at once. If the board refuses it, the change is rolled back and `subscribe` reports it with the origin `rejected`.
- Each update is one undo step. Give updates that belong together, such as those of one drag, the same `group`. Use `history: false` for changes nobody wants to undo.
- Connect text fields with `bindText`. It keeps the caret in place when somebody else types, and sends Ctrl+Z to the board.
- To change the shape of the data, raise `data.version` and pass a migration to `connect`: `migrations: { 2: data => ({ ... }) }`. A migration must give the same result every time.

## Actions

- Agents and the app call actions. Describe what an action does and returns, because agents choose by the description.
- The changes of an action are written in one step when it succeeds. If it throws, none of them are. The error's message goes to the caller, so say what to do instead.
- After the first `await`, use the `data` from the second argument. `widget.data` belongs to the person again.
- Don't wait for layout or `requestAnimationFrame`. Browsers pause both outside the visible area.
- An action has 30 seconds, or `timeoutMs`, at most 300 seconds. An export has 120 seconds.
- An action with `annotations: { readOnlyHint: true }` can't change the data.

## The iframe

- Bundle everything. The widget can't load scripts, styles or images from the web. Put large files into `resources` and load them with `widget.resources.load(name)` or `widget.resources.import(name)`.
- `<form>` can't be submitted, links can't open a new tab, and `localStorage` doesn't work. Use click handlers, and the data for everything that should last.
- Use the CSS variables of the board's theme, for example `var(--upmade-color-background)`, `var(--upmade-color-text)` and `var(--upmade-color-accent)`. `data-upmade-theme` on `<html>` is `light` or `dark`.
- `widget.context` has the locale, the size and whether the widget is `readOnly` or `active`. `widget.onContextChange(fn)` reports changes.
- Servers and functions of the app go into `permissions`, each with a reason. The app decides, so the widget has to work without them: ask `widget.services.has(name)`.

## Errors

Rejected promises carry an `UpmadeWidgetError` with a `code`, a `message` and, for wrong data, a `path` such as `/items/a/text`.

| Code          | Meaning                                                                 |
| ------------- | ----------------------------------------------------------------------- |
| `invalid`     | The data doesn't match the schema or isn't JSON.                        |
| `too-large`   | An update is larger than 1 MB, the data than 8 MB or a file than 32 MB. |
| `read-only`   | The widget can't be changed now, or the action is read-only.            |
| `gone`        | The widget was deleted, or the action has ended.                        |
| `not-found`   | There is no such resource or asset.                                     |
| `not-allowed` | The app doesn't provide the service.                                    |
| `failed`      | Anything else. The message says what.                                   |

## Tests

`createTestHost` plays the part of the board in Node.js or jsdom. Create it before the widget connects.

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

The test host checks that the data is JSON, but not your schema. Pass `validate` to refuse data in a test. To test in a real iframe, pass the `MessagePort` that the page sends as `port`.

`validateWidgetConfig(config)` returns everything that is wrong with a definition as a list of texts.

## License

MIT
