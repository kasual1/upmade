# {{title}}

A widget for the [Upmade](https://upmade.io/) infinite canvas.

## Use it in an app

```sh
npm install {{name}}
```

```tsx
import { {{exportName}} } from '{{name}}';

const widgets = [{{exportName}}];

<UpmadeEditor widgets={widgets} />
```

## Change it

It starts as a small list of tasks. Replace what you don't need.

| File               | What it has                                                   |
| ------------------ | ------------------------------------------------------------- |
| `widget.config.ts` | The definition: title, size, the data, and what agents can do |
| `src/types.ts`     | The types of the data and the actions                         |
| `src/widget.ts`    | The connection to the board, with the actions and exports     |
| `src/main.ts`      | The start of the interface                                    |
| `src/main.spec.ts` | Tests with a stand-in for the board                           |

| Command             | What it does                                    |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Shows the widget on a board while you change it |
| `npm run typecheck` | Checks the types                                |
| `npm test`          | Runs the tests                                  |
| `npm run check`     | Checks the definition, its schemas and the size |
| `npm run build`     | Builds the package into `dist`                  |

The guide for authors is the [readme of `@upmade/widget`](https://www.npmjs.com/package/@upmade/widget). [`@upmade/widget-kit`](https://www.npmjs.com/package/@upmade/widget-kit) explains the commands, what can be bundled and how to keep old boards working when the data changes.

## Publish it

1. Make sure that the `id` in `widget.config.ts` is the one you want. Boards store it, so it can't change later.
2. Add a `license`, an `author` and a `repository` to `package.json`.
3. Run `npm publish`. It runs all checks first.
