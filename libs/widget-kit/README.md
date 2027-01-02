# @upmade/widget-kit

The command line for widgets of the [Upmade](https://upmade.io/) infinite canvas. You write a widget with [`@upmade/widget`](https://www.npmjs.com/package/@upmade/widget), and this kit turns it into an npm package that every app with Upmade can register.

```sh
npx @upmade/widget-kit init acme-widget-checklist
cd acme-widget-checklist
npm install
npm run dev
```

It needs Node.js 22.12 or later.

| Command                       | What it does                                         |
| ----------------------------- | ---------------------------------------------------- |
| `upmade-widget init [folder]` | Creates a widget package                             |
| `upmade-widget dev`           | Shows the widgets on a board while you change them   |
| `upmade-widget check`         | Checks the definitions, their schemas and the sizes  |
| `upmade-widget build`         | Builds the widgets of `widget.config.ts` into `dist` |
| `upmade-widget help`          | Shows all commands and options                       |

`dev`, `check` and `build` run in the folder of the package. All commands end with the exit code 0 if they succeed and 1 if they don't.

## The package of a widget

```
acme-widget-checklist/
  package.json
  widget.config.ts     the definition
  widget.dev.ts        optional, services and servers for `dev`
  vite.config.ts       optional, for plugins and other settings
  src/main.ts          the code in the iframe
  samples/v1.json      data of older versions, for tests
  dist/                written by the build
```

- Keep `@upmade/widget` in `dependencies`, with a range such as `>=0.7.4 <2`: the built package imports it. Everything else is bundled and belongs in `devDependencies`.
- The keyword `upmade-widget` in `package.json` lets people find the widget on npm.
- `widget.config.ts` exports the result of `defineWidget()`, or several of them. It can also be a `.js` or `.mjs` file.
- It can export types too: `export type { Checklist } from './src/types'`. Apps import them from your package.

## upmade-widget init

Creates a package with a small list of tasks, which has shared data, an action, an export and tests. Without a folder it uses the current one. It asks nothing and makes what you leave out from the folder's name. It never overwrites files: if one of them is already there, it writes none.

| Option        | What it sets                                               | Without it                                                                 |
| ------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| `--name`      | The name of the npm package, such as `@acme/checklist`     | The folder's name                                                          |
| `--id`        | The widget's id. Boards store it, so it can't change later | From the name: `acme.checklist`, or `my.checklist` if it has only one word |
| `--title`     | What people see                                            | From the id: "Checklist"                                                   |
| `--framework` | `vanilla`, `react`, `vue` or `svelte`                      | `vanilla`                                                                  |

## upmade-widget dev

Opens a page with your widget on a real board. When you save a file, the widget is loaded again and its data stays, also when you reload the page. If the new code can't be bundled, the board keeps the last code that worked, and the page and the terminal show the file, the line and the reason.

| Option   | What it sets                                                 | Without it                         |
| -------- | ------------------------------------------------------------ | ---------------------------------- |
| `--port` | The port                                                     | 5190, or the next one that is free |
| `--host` | The address to listen on. Without one, every network you use | Only your computer                 |
| `--open` | Opens the page in the browser                                | It prints the address              |

Like on every board, click the widget to select it before you use it. Next to the board are four panels:

- **Data** shows the data while it changes. Edit it as JSON and apply it with Ctrl+Enter. "Load…" brings back the initial data and the data of older versions from `samples`, so you can watch your migrations.
- **Actions** runs an action with one of its examples or with your own JSON, as an agent or as the app, and shows the result with its time and size. Below it are the exports as downloads.
- **Setup** sets the size and the name, makes the widget read-only, and switches services and servers off.
- **Log** has errors with the lines of your source files, what the widget writes to the console, and all messages between the widget and the board. It also warns when the widget tries something that no board allows, such as `alert()`, `localStorage` or a server it hasn't declared.

"Second board" shows the same widget for somebody else. Choose a delay or "Offline" to see what happens when two people change the same thing.

A few things differ from an app. The code is bundled for development, so it is larger and slower, and libraries such as React check more. `dev` doesn't check types, which your editor and `build` do. And it can't show how the widget looks among the objects, tools and shortcuts of the app.

### Services and servers

A widget that declares `permissions` gets them from the app. In `dev`, they come from `widget.dev.ts`, which isn't part of the package. It has the same shape as the registration in an app:

```ts
import { defineDev } from '@upmade/widget-kit/dev';
import { ratesWidget } from './widget.config';

export default defineDev({
  widget: ratesWidget,
  network: ['api.acme.com'],
  services: {
    'currency-rates': async ({ base }) => ({ usd: base === 'EUR' ? 1.08 : 1 }),
  },
});
```

The services run in the page, so they can't use Node.js. In a package with several widgets, export one result of `defineDev()` for each.

## upmade-widget check

Finds everything `build` would complain about, and looks closer at the definition. It writes nothing.

- **Errors** don't work on a board: a schema that isn't valid JSON Schema 2020-12 or that refers to itself for the same value, `data.initial` or an entry of `examples` that doesn't match its schema, code that can't be bundled.
- **Warnings** should be looked at: keywords, formats and icons that the board doesn't know, `uniqueItems` on long lists, an action that is hardly described, types that need a package which apps don't install, much code, or more than 20,000 characters that agents have to read.
- **Hints** are worth a thought: a list of objects in the data, where the changes of one person can replace those of another, or a missing example of the data of an older version.

With `--strict`, warnings are errors. Hints never are.

### Examples of older data

Boards keep their data for years. When you raise `data.version`, save an example of the old data as `samples/v1.json`, `samples/v2.json` and so on, and convert each in a test:

```ts
import { createTestHost } from '@upmade/widget/testing';
import { checklistWidget } from '../widget.config';
import version1 from '../samples/v1.json';

// The old data doesn't have the types of today.
const host = createTestHost(checklistWidget, { data: version1 as object, dataVersion: 1 });
await import('./main');
await host.ready();

expect(host.data).toEqual({ title: 'To do', items: {} });
```

In a package with several widgets, each has its own folder, such as `samples/acme.checklist/v1.json`.

## upmade-widget build

Checks the definitions and reports everything that is wrong with them at once. Then it writes `dist`:

| File                       | What it has                                                                     |
| -------------------------- | ------------------------------------------------------------------------------- |
| `index.js`                 | The definitions, without the widget's code. Works in the browser and in Node.js |
| `index.d.ts`, `types/`     | The definitions' types, with your own types                                     |
| `content.js`               | The bundled code and styles, loaded when the widget is first shown              |
| `resources/`               | One script for each entry in `resources`, loaded on demand                      |
| `THIRD_PARTY_LICENSES.txt` | The licenses of what others wrote                                               |

With several widgets, `content.js` and `resources/` are in a folder per widget, named like its id. The next build removes the files of the last one. Other files in `dist` stay.

### What can be bundled

A widget can't load anything from the web, so the build puts everything into one script. It uses [Vite](https://vite.dev/) 7, and imports work as its docs describe:

- Styles, images and fonts: `import './styles.css'`, `import logo from './logo.svg'`, and `url(./font.woff2)` in styles.
- WebAssembly: `import init from './engine.wasm?init'` or `new URL('./engine.wasm', import.meta.url)`.
- Workers: `new Worker(new URL('./worker.ts', import.meta.url))` or `import Worker from './worker?worker'`. They run as classic scripts, so a worker can't use `await` outside of a function.
- `import('./page')` works, but doesn't load the page later. Use `resources` for that.

`eval()`, `new Function()` and shared workers don't work in a widget.

### Large files

Put what the widget doesn't need at its start into `resources`:

```ts
resources: {
  pdf: './src/pdf.ts',
  'inter.ttf': './fonts/Inter.ttf',
  'engine.wasm': '@acme/engine/dist/engine.wasm',
},
```

- Paths of your own files start with `./`. Everything else is a file in an npm package: the package's name and then the path in it, as you see it in `node_modules`. It doesn't matter whether the package lists the file in its `exports`.

- A script (`.ts`, `.tsx`, `.js`, ...) is bundled on its own and keeps its exports. Load it with `await widget.resources.import('pdf')`. It has its own copy of everything it imports, and it can't import styles.
- Any other file comes back as it is, up to 32 MB. `await widget.resources.load('inter.ttf')` returns its bytes. The package has it compressed, so a WebAssembly file of 2.4 MB becomes a script of 1.1 MB.
- Such a file is never bundled a second time. If a library has `new URL('engine.wasm', import.meta.url)` for a file in your `resources`, that address can't be loaded. Pass the bytes to the library instead, such as `init(await widget.resources.load('engine.wasm'))`.

### React, Vue, Svelte

Add the framework's Vite plugin in a `vite.config.ts` next to `widget.config.ts`. `init` does that for you.

```ts
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [vue()] });
```

Take versions for Vite 7: `@vitejs/plugin-react` 5, `@vitejs/plugin-vue` 6 and `@sveltejs/vite-plugin-svelte` 6. Other options of Vite work too, except those that decide which files come out, such as `build.lib`.

### Replace a module

Some libraries import large parts that your widget never uses. Put your own file in their place with `resolve.alias` in `vite.config.ts`. It applies to the widget, its scripts in `resources` and its workers.

```ts
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: { 'large-library': fileURLToPath(new URL('./src/empty.ts', import.meta.url)) },
  },
});
```

Your file has to export the names that the library imports, for example `export default undefined`.

### Licenses

`THIRD_PARTY_LICENSES.txt` has the license files of all npm packages in the bundles. For files in your own package, such as a font, put the license next to them: `LICENSE`, `NOTICE`, `OFL.txt` or a name with one of these words, such as `Inter-OFL.txt`. The license of your widget, next to `package.json`, is left out.

### Types

The types of `widget.config.ts` become part of the package, so the build also fails if they have errors. It uses the options in your `tsconfig.json`. Types from other npm packages aren't copied. `build` warns about them, because apps don't install these packages with your widget.

## In a script

```ts
import { buildWidget, UpmadeWidgetBuildError } from '@upmade/widget-kit';

try {
  const { widgets, files, warnings } = await buildWidget({ root: './checklist', outDir: 'dist' });
} catch (error) {
  if (error instanceof UpmadeWidgetBuildError) {
    console.error(error.problems);
  }
}
```

Both options can be left out. `root` is the current folder then, and `outDir` is `dist`.

## License

MIT
