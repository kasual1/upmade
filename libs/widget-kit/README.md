# @upmade/widget-kit

The command line for widgets of the [Upmade](https://upmade.io/) infinite canvas. You write a widget with [`@upmade/widget`](https://www.npmjs.com/package/@upmade/widget), and `upmade-widget build` turns it into an npm package that every app with Upmade can register.

```sh
npm install @upmade/widget
npm install --save-dev @upmade/widget-kit
npx upmade-widget build
```

It needs Node.js 22.12 or later.

## The package of a widget

```
acme-widget-checklist/
  package.json
  widget.config.ts     the definition
  src/main.ts          the code in the iframe
  dist/                written by the build
```

```json
{
  "name": "acme-widget-checklist",
  "version": "1.0.0",
  "type": "module",
  "keywords": ["upmade-widget"],
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "files": ["dist/"],
  "scripts": { "build": "upmade-widget build" },
  "dependencies": { "@upmade/widget": ">=0.7.4 <2" },
  "devDependencies": { "@upmade/widget-kit": "^0.7.4" }
}
```

- Keep `@upmade/widget` in `dependencies`: the built package imports it. Everything else is bundled and belongs in `devDependencies`.
- `widget.config.ts` exports the result of `defineWidget()`, or several of them. It can also be a `.js` or `.mjs` file.
- It can export types too: `export type { Checklist } from './src/types'`. Apps import them from your package.

## upmade-widget build

The build checks the definitions and reports everything that is wrong with them at once. Then it writes `dist`:

| File                       | What it has                                                                     |
| -------------------------- | ------------------------------------------------------------------------------- |
| `index.js`                 | The definitions, without the widget's code. Works in the browser and in Node.js |
| `index.d.ts`, `types/`     | The definitions' types, with your own types                                     |
| `content.js`               | The bundled code and styles, loaded when the widget is first shown              |
| `resources/`               | One file for each entry in `resources`, loaded on demand                        |
| `THIRD_PARTY_LICENSES.txt` | The licenses of the npm packages in the bundles                                 |

With several widgets, `content.js` and `resources/` are in a folder per widget, named like its id. The next build removes the files of the last one. Other files in `dist` stay.

### What can be bundled

A widget can't load anything from the web, so the build puts everything into one script. It uses [Vite](https://vite.dev/), and imports work as its docs describe:

- Styles, images and fonts: `import './styles.css'`, `import logo from './logo.svg'`, and `url(./font.woff2)` in styles.
- WebAssembly: `import init from './engine.wasm?init'` or `new URL('./engine.wasm', import.meta.url)`.
- Workers: `new Worker(new URL('./worker.ts', import.meta.url))` or `import Worker from './worker?worker'`. They run as classic scripts, so a worker can't use `await` outside of a function.
- `import('./page')` works, but doesn't load the page later. Use `resources` for that.

`eval()`, `new Function()` and shared workers don't work in a widget.

### Large files

Put what the widget doesn't need at its start into `resources`:

```ts
resources: { pdf: './src/pdf.ts', 'inter.ttf': './fonts/Inter.ttf' },
```

- A script (`.ts`, `.tsx`, `.js`, ...) is bundled on its own and keeps its exports. Load it with `await widget.resources.import('pdf')`. It has its own copy of everything it imports, and it can't import styles.
- Any other file stays as it is, up to 32 MB. `await widget.resources.load('inter.ttf')` returns its bytes.

### React, Vue, Svelte

Add the framework's Vite plugin in a `vite.config.ts` next to `widget.config.ts`:

```ts
import vue from '@vitejs/plugin-vue';

export default { plugins: [vue()] };
```

Other options of Vite work too, except those that decide which files come out, such as `build.lib`.

### Types

The types of `widget.config.ts` become part of the package, so the build also fails if they have errors. It uses the options in your `tsconfig.json`.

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
