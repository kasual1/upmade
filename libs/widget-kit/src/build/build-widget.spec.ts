import { existsSync } from 'node:fs';
import { readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import {
  config,
  createChecklist,
  createPackage,
  definition,
  packageJson,
  PNG,
  removePackages,
  runInNode,
  WASM,
  writeFiles,
} from '../test-utils/package.js';
import { buildWidget } from './build-widget.js';

const read = (root: string, file: string) => readFile(path.join(root, file), 'utf8');
/** All files in `dist`, sorted. */
const list = async (root: string) =>
  (await readdir(path.join(root, 'dist'), { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => path.relative(path.join(root, 'dist'), path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
/** The problems of a build that has to fail. */
const fail = (root: string) =>
  buildWidget({ root }).then(
    () => Promise.reject(new Error('The build did not fail.')),
    error => error.problems as string[],
  );

/** A widget whose action `probe` returns what the expression `result` says. */
const probe = (result: string, imports = '') => `${imports}
import { connect } from '@upmade/widget/client';
const widget = await connect<any>({ actions: { probe: async () => (${result}) } });
widget.ready();
`;
const probeConfig = (changes = '') =>
  config(`actions: { probe: { description: 'Tests.', inputSchema: { type: 'object' } } }, ${changes}`);
const runProbe = (root: string) =>
  runInNode(
    root,
    `import { widget } from './dist/index.js'; report(await (await start(widget)).callAction('probe', {}));`,
  );

afterEach(removePackages);

describe('the checklist', () => {
  it('is built into a package', async () => {
    const root = await createChecklist();
    const { widgets, files, outDir, warnings } = await buildWidget({ root });
    expect(widgets).toEqual(['acme.checklist']);
    expect(outDir).toBe(path.join(root, 'dist'));
    expect(warnings).toEqual([]);
    expect(await list(root)).toEqual(['content.js', 'index.d.ts', 'index.js', 'types/src/types.d.ts']);
    expect(files.map(file => file.path).sort()).toEqual(await list(root));
    expect(files.find(file => file.path === 'content.js')!.size).toBe((await read(root, 'dist/content.js')).length);
  });

  it('loads in Node.js without a page', async () => {
    const root = await createChecklist();
    await buildWidget({ root });
    const result = await runInNode(
      root,
      `import { checklistWidget } from './dist/index.js';
import { isWidgetDefinition, validateWidgetConfig } from '@upmade/widget';
const { script, css } = await checklistWidget.content();
report({
  isDefinition: isWidgetDefinition(checklistWidget),
  problems: validateWidgetConfig(checklistWidget),
  definition: checklistWidget,
  keys: Object.keys(checklistWidget),
  script: typeof script,
  css: css.slice(0, 30),
});`,
    );
    expect(result).toMatchObject({
      isDefinition: true,
      problems: [],
      definition: {
        apiVersion: 1,
        version: '1.0.0',
        id: 'acme.checklist',
        title: { en: 'Checklist', de: 'Checkliste' },
      },
      script: 'string',
      css: '*{box-sizing:border-box}body{d',
    });
    expect(result.keys).not.toContain('entry');
  });

  it('has types that apps can use', async () => {
    const root = await createChecklist();
    await buildWidget({ root });
    await writeFiles(root, {
      'app.ts': `import type { UpmadeWidgetDefinition } from '@upmade/widget';
import { checklistWidget } from './dist/index.js';
type DataOf<D> = D extends UpmadeWidgetDefinition<infer T> ? T['data'] : never;
export const right: DataOf<typeof checklistWidget> = { title: 'a', items: {} };
export const wrong: DataOf<typeof checklistWidget> = { title: 1, items: {} };`,
    });
    const program = ts.createProgram([path.join(root, 'app.ts')], {
      strict: true,
      noEmit: true,
      module: ts.ModuleKind.NodeNext,
      target: ts.ScriptTarget.ES2022,
      types: [],
    });
    const messages = ts.getPreEmitDiagnostics(program).map(({ messageText }) => messageText);
    expect(messages).toEqual(["Type 'number' is not assignable to type 'string'."]);
  });
});

describe('the code', () => {
  it('is one minified module for production', async () => {
    const root = await createPackage({
      'widget.config.ts': probeConfig(),
      'src/main.ts': probe(
        `{ mode: process.env.NODE_ENV, isDev: import.meta.env.DEV, later: (await import('./later')).default }`,
      ),
      'src/later.ts': `import { text } from './text';\n/** A comment. */\nexport default text;`,
      'src/text.ts': `export const text: string = 'later';`,
    });
    await buildWidget({ root });
    expect(process.env.NODE_ENV).toBe('test');
    expect(await runProbe(root)).toEqual({ mode: 'production', isDev: false, later: 'later' });
    expect(await read(root, 'dist/content.js')).not.toContain('A comment');
    expect(await list(root)).toEqual(['content.js', 'index.d.ts', 'index.js']);
  });

  it('has WebAssembly inlined', async () => {
    const root = await createPackage({
      'widget.config.ts': probeConfig(),
      'src/add.wasm': WASM,
      'src/main.ts': probe(
        `[
          (await init({})).exports.add(1, 2),
          (await WebAssembly.instantiateStreaming(fetch(new URL('./add.wasm', import.meta.url)))).instance.exports.add(3, 4),
        ]`,
        `import init from './add.wasm?init';`,
      ),
    });
    await buildWidget({ root });
    expect(await runProbe(root)).toEqual([3, 7]);
  });

  it('has workers inlined as classic scripts', async () => {
    const root = await createPackage({
      'src/main.ts': `import First from './first?worker';
const workers = [
  new First(),
  new Worker(new URL('./second.ts', import.meta.url), { type: 'module', name: 'second' }),
  new Worker(new URL('third.ts', import.meta.url)),
];
console.log(workers);
// new Worker(new URL('./comment.ts', import.meta.url))`,
      'src/first.ts': `import { text } from './shared';\npostMessage('first ' + text);`,
      'src/second.ts': `const { text } = await_();\nfunction await_() { return { text: 'x' }; }\npostMessage('second ' + text);`,
      'src/third.ts': `void import('./shared').then(({ text }) => postMessage('third ' + text));`,
      'src/shared.ts': `export const text = 'shared text';`,
    });
    await buildWidget({ root });
    const content = await read(root, 'dist/content.js');
    for (const text of ['first ', 'second ', 'third ', 'shared text']) {
      expect(content).toContain(text);
    }
    expect(content).not.toContain('import.meta');
    expect(await list(root)).toEqual(['content.js', 'index.d.ts', 'index.js']);
  });

  it('has styles, images and fonts apart as text', async () => {
    const root = await createPackage({
      'src/main.ts': `import './main.css'; import image from './image.png'; console.log(image); void import('./later');`,
      'src/later.ts': `import './later.css';`,
      'src/main.css': `@font-face { font-family: a; src: url(./a.woff2) }\nbody { background: url('image.png') }`,
      'src/later.css': '.later { color: red }',
      'src/image.png': PNG,
      'src/a.woff2': 'font',
    });
    await buildWidget({ root });
    const { css, script } = await runInNode(
      root,
      `import { widget } from './dist/index.js'; report({ ...(await widget.content()) });`,
    );
    const image = `data:image/png;base64,${PNG.toString('base64')}`;
    expect(css).toBe(
      `@font-face{font-family:a;src:url(data:font/woff2;base64,Zm9udA==)}body{background:url(${image})}.later{color:red}`,
    );
    expect(script).toContain(image);
  });

  it('is transformed by the plugins of vite.config', async () => {
    const root = await createPackage({
      'widget.config.ts': probeConfig(),
      'vite.config.ts': `export default {
  plugins: [{ name: 'shout', transform: (code: string, id: string) => id.endsWith('.shout') ? \`export default \${JSON.stringify(code.toUpperCase())}\` : null }],
};`,
      'src/main.ts': probe('text', `import text from './text.shout';`),
      'src/text.shout': 'hello',
    });
    await buildWidget({ root });
    expect(await runProbe(root)).toBe('HELLO');
  });
});

describe('a module that the widget does not need', () => {
  it('can be replaced in vite.config, in all bundles', async () => {
    const root = await createPackage({
      'widget.config.ts': config(`resources: { extra: './src/extra.ts' }`),
      'vite.config.ts': `import { fileURLToPath } from 'node:url';
export default { resolve: { alias: { 'large-library': fileURLToPath(new URL('./src/empty.ts', import.meta.url)) } } };`,
      'src/main.ts': `import a from 'large-library'; console.log(a, new Worker(new URL('./worker.ts', import.meta.url)));`,
      'src/worker.ts': `import a from 'large-library'; postMessage(['worker', a]);`,
      'src/extra.ts': `import a from 'large-library'; export default ['extra', a];`,
      'src/empty.ts': `export default 'replaced';`,
      'node_modules/large-library/package.json': '{ "name": "large-library", "version": "1.0.0", "main": "index.js" }',
      'node_modules/large-library/index.js': `module.exports = 'large';`,
    });
    expect((await buildWidget({ root })).warnings).toEqual([]);
    for (const [file, count] of [
      ['dist/content.js', 2],
      ['dist/resources/extra.js', 1],
    ] as const) {
      const text = await read(root, file);
      expect(text.match(/replaced/g)).toHaveLength(count);
      expect(text).not.toContain('large');
    }
  });
});

describe('resources', () => {
  it('can be used by the built widget in unit tests', async () => {
    const root = await createPackage({
      'src/main.ts': probe("[(await widget.resources.import('math')).half(3), (await widget.resources.load('raw')).length]"),
      'src/math.ts': 'export const half = (value: number) => value / 2;',
      'src/raw.bin': 'abc',
      'widget.config.ts': probeConfig("resources: { math: './src/math.ts', raw: './src/raw.bin' }"),
    });
    await buildWidget({ root });
    expect(await runProbe(root)).toEqual([1.5, 3]);
  });

  it('are scripts with their exports or bytes, loaded on demand', async () => {
    const bytes = Uint8Array.from({ length: 1000 }, (_, index) => index % 256);
    const root = await createPackage({
      'widget.config.ts': config(`resources: { math: './src/math.ts', 'data.bin': './src/data.bin' }`),
      'src/math.ts': `import { two } from './two';\nexport const double = (value: number) => value * two;\nexport default 'math';`,
      'src/two.ts': 'export const two = 2;',
      'src/data.bin': bytes,
    });
    await buildWidget({ root });
    expect(await list(root)).toEqual([
      'content.js',
      'index.d.ts',
      'index.js',
      'resources/data.bin.js',
      'resources/math.js',
    ]);
    const result = await runInNode(
      root,
      `import { widget } from './dist/index.js';
const math = await import('data:text/javascript,' + encodeURIComponent(await widget.resources.math()));
const bytes = await widget.resources['data.bin']();
report({ double: math.double(4), name: math.default, isBytes: bytes instanceof Uint8Array, bytes: [...bytes] });`,
    );
    expect(result).toEqual({ double: 8, name: 'math', isBytes: true, bytes: [...bytes] });
  });

  it('are compressed where that makes them smaller', async () => {
    const text = 'text '.repeat(1000);
    const root = await createPackage({
      'widget.config.ts': config(`resources: { text: './src/a.txt', image: './src/a.png' }`),
      'src/a.txt': text,
      'src/a.png': PNG,
    });
    const { files } = await buildWidget({ root });
    expect(files.find(file => file.path === 'resources/text.js')!.size).toBeLessThan(600);
    expect(await read(root, 'dist/resources/image.js')).toContain(PNG.toString('base64'));
    const result = await runInNode(
      root,
      `import { widget } from './dist/index.js';
const toText = bytes => Buffer.from(bytes).toString('base64');
report([toText(await widget.resources.text()), toText(await widget.resources.image())]);`,
    );
    expect(result).toEqual([Buffer.from(text).toString('base64'), PNG.toString('base64')]);
  });

  it('are not in the bundles as well', async () => {
    const root = await createPackage({
      'widget.config.ts': config(
        `resources: { engine: './src/engine.ts', 'add.wasm': 'adder/add.wasm' }`,
      ),
      // Like the output of wasm-bindgen: the URL is only used without an argument.
      'node_modules/adder/index.js': `export default async function init(source) {
  if (source === undefined) source = new URL('add.wasm', import.meta.url);
  const bytes = source instanceof URL ? await (await fetch(source)).arrayBuffer() : source;
  return (await WebAssembly.instantiate(bytes)).instance.exports.add;
}
export const other = new URL('other.wasm', import.meta.url);`,
      'node_modules/adder/add.wasm': WASM,
      'node_modules/adder/other.wasm': Buffer.from('other'),
      'node_modules/adder/package.json': JSON.stringify({
        name: 'adder',
        version: '1.0.0',
        type: 'module',
        exports: './index.js',
        license: 'MIT',
      }),
      'src/engine.ts': `export { default, other } from 'adder';`,
    });
    await buildWidget({ root });
    const script = await read(root, 'dist/resources/engine.js');
    expect(script).not.toContain(WASM.toString('base64').slice(0, 20));
    expect(script).toContain(Buffer.from('other').toString('base64').slice(0, 6));
    const result = await runInNode(
      root,
      `import { widget } from './dist/index.js';
const { default: init } = await import('data:text/javascript,' + encodeURIComponent(await widget.resources.engine()));
const add = await init(await widget.resources['add.wasm']());
report([add(1, 2), await init().catch(error => String(error.cause))]);`,
    );
    expect(result).toEqual([3, expect.stringContaining('unknown scheme')]);
  });

  it('can be files in npm packages', async () => {
    const root = await createPackage({
      'widget.config.ts': config(`resources: { font: '@scope/fonts/a b.ttf' }`),
      'node_modules/@scope/fonts/a b.ttf': 'font',
    });
    await buildWidget({ root });
    const result = await runInNode(
      root,
      `import { widget } from './dist/index.js'; report(new TextDecoder().decode(await widget.resources.font()));`,
    );
    expect(result).toBe('font');

    await writeFiles(root, {
      'widget.config.ts': config(`resources: { a: '@scope/fonts/b.ttf', main: 'src/main.ts', fs: 'fs' }`),
    });
    const hint = 'which no installed npm package has. Start the paths of your own files with "./".';
    expect(await fail(root)).toEqual([
      `widget: resources.a points to @scope/fonts/b.ttf, ${hint}`,
      `widget: resources.main points to src/main.ts, ${hint}`,
      `widget: resources.fs points to fs, ${hint}`,
    ]);
  });

  it("can't bring styles", async () => {
    const root = await createPackage({
      'widget.config.ts': config(`resources: { extra: './src/extra.ts' }`),
      'src/extra.ts': `import './extra.css'; export const a = 1;`,
      'src/extra.css': 'a { color: red }',
    });
    expect(await fail(root)).toEqual([
      `src/extra.ts imports styles, but a resource can't bring any. Import them in "entry".`,
    ]);
  });
});

describe('widget.config', () => {
  it('can export several widgets, each with its own files', async () => {
    const root = await createPackage({
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
export const first = ${definition('acme.first')};
export const second = ${definition('acme.second', `resources: { other: './src/other.ts' }`)};
export default second;`,
      'src/other.ts': 'export const a = 1;',
    });
    expect((await buildWidget({ root })).widgets).toEqual(['acme.first', 'acme.second']);
    expect(await list(root)).toEqual([
      'acme.first/content.js',
      'acme.second/content.js',
      'acme.second/resources/other.js',
      'index.d.ts',
      'index.js',
    ]);
    const result = await runInNode(
      root,
      `import fallback, { first, second } from './dist/index.js';
report([first.id, second.id, fallback === second, typeof await second.resources.other()]);`,
    );
    expect(result).toEqual(['acme.first', 'acme.second', true, 'string']);
  });

  it('can be a default export in plain JavaScript', async () => {
    const root = await createPackage({
      'widget.config.js': `import { defineWidget } from '@upmade/widget';\nexport default ${definition('acme.test')};`,
    });
    await rm(path.join(root, 'widget.config.ts'));
    await buildWidget({ root });
    expect(await runInNode(root, `import widget from './dist/index.js'; report(widget.id);`)).toBe('acme.test');
    expect(await read(root, 'dist/index.d.ts')).toContain('UpmadeWidgetDefinition');
  });

  it('can use the id of an official widget only in our packages', async () => {
    const files = { 'widget.config.ts': config().replace('acme.test', 'upmade.test') };
    expect(await fail(await createPackage(files))).toEqual(['widget: id must not start with "upmade.".']);
    const official = await createPackage({ ...files, 'package.json': packageJson({ name: '@upmade/widget-test' }) });
    expect((await buildWidget({ root: official })).widgets).toEqual(['upmade.test']);
  });

  it('reports all problems at once', async () => {
    const root = await createPackage({
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
export const a = ${definition('nodot', `title: '', size: { width: 0, height: 1 }`)};
export const b = ${definition('acme.b', `entry: './src/nowhere.ts', resources: { c: './c.ttf' } as never`)};
export const c = ${definition('acme.b')};
export const d = 1;`,
    });
    expect(await fail(root)).toEqual([
      'a: id must be lowercase and have a dot, such as "acme.checklist".',
      'a: title must be a text.',
      'a: size.width must be a positive number.',
      `b: entry points to ${path.join('src', 'nowhere.ts')}, which doesn't exist.`,
      "b: resources.c points to c.ttf, which doesn't exist.",
      'c: The id "acme.b" is already taken by b.',
      'd: This is not a widget. widget.config.ts can only export types and the results of defineWidget().',
    ]);
    expect(existsSync(path.join(root, 'dist'))).toBe(false);
  });
});

describe('types', () => {
  it('bring along the files they come from', async () => {
    const root = await createPackage({
      'tsconfig.json': JSON.stringify({
        compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler', paths: { '~/*': ['./src/*'] } },
      }),
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
import type { Types } from '~/types';
import { helper } from './src/helper';
export type { Item } from './src/items/item';
export const widget = defineWidget<Types>(${definition('acme.test').slice('defineWidget('.length, -1)});
helper();`,
      'src/types.ts': `import type { Item } from './items/item';\nexport interface Types { data: { [id: string]: Item } }`,
      'src/items/item.d.ts': `export interface Item { text: import('./text').Text }`,
      'src/items/text.ts': 'export type Text = string;',
      'src/helper.ts': 'export const helper = () => 1;',
    });
    await buildWidget({ root });
    expect((await list(root)).filter(file => file.startsWith('types/'))).toEqual([
      'types/src/items/item.d.ts',
      'types/src/items/text.d.ts',
      'types/src/types.d.ts',
    ]);
    const index = await read(root, 'dist/index.d.ts');
    expect(index).toContain(`import type { Types } from './types/src/types.js';`);
    expect(index).toContain(`export type { Item } from './types/src/items/item.js';`);
    expect(await read(root, 'dist/types/src/types.d.ts')).toContain(`from './items/item.js'`);
    expect(await read(root, 'dist/types/src/items/item.d.ts')).toContain(`import('./text.js').Text`);
  });

  it('must not need packages that apps do not install', async () => {
    const library = (name: string) => ({
      [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', types: 'index.d.ts' }),
      [`node_modules/${name}/index.d.ts`]: 'export interface Text { text: string }',
    });
    const types = {
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
import type { Types } from './src/types';
export const widget = defineWidget<Types>(${definition('acme.test').slice('defineWidget('.length, -1)});`,
      'src/types.ts': `import type { Text } from '@acme/schema';
import type { Text as Point } from 'geometry';
export interface Types { data: { [id: string]: Text | Point } }`,
    };
    const root = await createPackage({ ...types, ...library('@acme/schema'), ...library('@types/geometry') });
    const reason = `which apps don't install with your widget, so they lose its types. Write the types without it, or put it into "dependencies".`;
    expect((await buildWidget({ root })).warnings).toEqual([
      `dist/types/src/types.d.ts imports "@acme/schema", ${reason}`,
      `dist/types/src/types.d.ts imports "@types/geometry", ${reason}`,
    ]);

    await writeFiles(root, {
      'package.json': packageJson({
        dependencies: { '@upmade/widget': '*', '@acme/schema': '1' },
        peerDependencies: { '@types/geometry': '1' },
      }),
    });
    expect((await buildWidget({ root })).warnings).toEqual([]);
  });

  it('must fit', async () => {
    const root = await createPackage({
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
import type { Types } from './src/types';
export const widget = defineWidget<Types>({ ...${definition('acme.test')}, entry: './src/main.ts', resources: undefined });`,
      'src/types.ts': 'export interface Types { data: { text: string } }',
    });
    const problems = await fail(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^widget\.config\.ts:3:\d+ .*\(TS\d+\)$/s);
  });
});

describe('licenses', () => {
  const library = (name: string, files: Record<string, string>, changes: object = {}) =>
    Object.fromEntries(
      Object.entries({
        'package.json': JSON.stringify({ name, version: '1.0.0', license: 'MIT', type: 'module', ...changes }),
        LICENSE: `License of ${name}`,
        ...files,
      }).map(([file, content]) => [`node_modules/${name}/${file}`, content]),
    );

  it('are collected from the packages in the bundles', async () => {
    const root = await createPackage({
      'widget.config.ts': config(`resources: { extra: './src/extra.ts', font: './node_modules/raw-font/a.ttf' }`),
      'src/main.ts': `import { a } from 'library'; import 'styles/index.css'; console.log(a, new Worker(new URL('./worker.ts', import.meta.url)));`,
      'src/extra.ts': `export { default } from '@scope/extra/nested/index.js';`,
      'src/worker.ts': `import worker from 'in-worker'; console.log(worker);`,
      ...library(
        'library',
        {
          'index.js': `export const a = 'a'; export { b } from 'unused';`,
          'LICENSE-MIT': 'MIT text',
          'NOTICE.md': 'Notice',
        },
        { sideEffects: false, license: '(MIT OR Apache-2.0)', homepage: 'https://library.test' },
      ),
      ...library('unused', { 'index.js': `export const b = 'b';` }, { sideEffects: false }),
      ...library('styles', { 'index.css': `@import 'more-styles/index.css'; a { src: url('font/a.woff2'); }` }),
      ...library('more-styles', { 'index.css': 'b { color: red }' }),
      ...library('styles/node_modules/font', { 'a.woff2': 'font' }, { name: 'font' }),
      ...library('@scope/extra', {
        'nested/package.json': '{"type":"module"}',
        'nested/index.js': `export default 'extra';`,
      }),
      ...library('in-worker', { 'index.js': `export default 'worker';` }),
      ...library('raw-font', { 'a.ttf': 'font' }),
    });
    const { warnings } = await buildWidget({ root });
    const text = await read(root, 'dist/THIRD_PARTY_LICENSES.txt');
    const packages = [...text.matchAll(/^(\S+) 1\.0\.0 \((.+)\)$/gm)].map(([, name, license]) => `${name} ${license}`);
    expect(packages).toEqual([
      '@scope/extra MIT',
      'font MIT',
      'in-worker MIT',
      'library (MIT OR Apache-2.0)',
      'more-styles MIT',
      'raw-font MIT',
      'styles MIT',
    ]);
    expect(text).toContain('https://library.test\n\nLicense of library\n\nMIT text\n\nNotice\n');
    expect(warnings).toEqual([]);
  });

  it('are collected next to files of the package itself', async () => {
    const root = await createPackage({
      'widget.config.ts': config(`resources: { 'a.ttf': './fonts/serif/a.ttf' }, icon: 'data:image/png;base64,'`),
      LICENSE: 'Of the widget',
      'main.css': `@font-face { font-family: a; src: url('./fonts/a.woff2') }`,
      'src/main.ts': `import '../main.css'; import '../vendor/script.js';`,
      'src/license.ts': 'A file with code.',
      'fonts/a.woff2': 'font',
      'fonts/Inter-OFL.txt': 'Of Inter',
      'fonts/README.md': 'No license',
      'fonts/serif/a.ttf': 'font',
      'fonts/serif/OFL.txt': 'Of the serif font',
      'fonts/unused/LICENSE': 'Of something else',
      'vendor/script.js': 'console.log(1);',
      'vendor/LICENSE-MIT': 'Of the script',
    });
    await buildWidget({ root });
    const line = '-'.repeat(80);
    expect(await read(root, 'dist/THIRD_PARTY_LICENSES.txt')).toBe(`Built by upmade-widget.

fonts/Inter-OFL.txt

Of Inter

${line}

fonts/serif/OFL.txt

Of the serif font

${line}

vendor/LICENSE-MIT

Of the script
`);
  });

  it('warns about a package without one', async () => {
    const root = await createPackage({
      'src/main.ts': `import a from 'nobody'; console.log(a);`,
      'node_modules/nobody/package.json': JSON.stringify({ name: 'nobody', version: '2.0.0', main: 'index.js' }),
      'node_modules/nobody/index.js': `module.exports = 'a';`,
    });
    const { warnings } = await buildWidget({ root });
    expect(warnings).toEqual([
      'The package nobody 2.0.0 has no license. Make sure that you may publish it as a part of your widget.',
    ]);
  });
});

describe("a build that can't work", () => {
  it.each([
    ['a syntax error', '\nconst a = ;', /^src\/main\.ts:2:11: Unexpected ";"\n1 .*\n2 .*const a = ;\n/],
    ['a missing file', `import './nowhere';`, /^src\/main\.ts: Could not resolve "\.\/nowhere" from /],
    ['a missing package', `import 'nowhere';`, /^src\/main\.ts: Could not resolve "nowhere"\. Is the package installed\?$/],
    [
      'code from the web',
      `import a from 'https://acme.com/a.js'; console.log(a);`,
      /^src\/main\.ts imports "https:\/\/acme\.com\/a\.js"\. A widget can't load code from elsewhere/,
    ],
    [
      'a file that is not inlined',
      `import a from './main.ts?url&no-inline'; console.log(a);`,
      /^src\/main\.ts needs the file .*\. A widget can't load files/,
    ],
  ])('reports %s and leaves dist alone', async (_name, code, problem) => {
    const root = await createPackage();
    await buildWidget({ root });
    const before = await read(root, 'dist/content.js');
    await writeFiles(root, { 'src/main.ts': code });
    const problems = await fail(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.replaceAll('\\', '/')).toMatch(problem);
    expect(await read(root, 'dist/content.js')).toBe(before);
  });

  it.each([
    [
      'a config with an error',
      { 'widget.config.ts': `throw new Error('Boom');` },
      // Jest has its own stack traces, without the source maps that lead to the right line.
      expect.stringMatching(/^widget\.config\.ts:\d+:\d+: Boom$/),
    ],
    [
      'an empty config',
      { 'widget.config.ts': 'export type A = 1;' },
      'widget.config.ts exports nothing. Export the result of defineWidget().',
    ],
    [
      'a package without a version',
      { 'package.json': packageJson({ version: undefined }) },
      'package.json needs a "version".',
    ],
  ])('reports %s', async (_name, files, problem) => {
    expect(await fail(await createPackage(files))).toEqual([problem]);
  });

  it('reports a folder that is no widget package', async () => {
    const root = await createPackage();
    expect(await fail(path.join(root, 'src'))).toEqual([
      `There is no package.json in ${path.join(root, 'src')}. Run this in the folder of your widget.`,
    ]);
    expect(await fail(path.join(root, 'node_modules/@upmade/widget'))).toEqual([
      `There is no widget.config.ts in ${path.join(root, 'node_modules/@upmade/widget')}.`,
    ]);
    await expect(buildWidget({ root, outDir: '..' })).rejects.toThrow('"outDir" must be a folder of its own');
  });
});

it('warns about what will fail later', async () => {
  const root = await createPackage({
    'package.json': JSON.stringify({ name: 'acme-widget', version: '1.0.0' }),
    'src/main.ts': `import './main.css'; console.log(new Function('return 1')(), '${'x'.repeat(1_000_000)}');`,
    'src/main.css': `@import url('https://acme.com/font.css');`,
  });
  const { warnings } = await buildWidget({ root });
  expect(warnings).toEqual([
    `package.json has no keyword "upmade-widget", so people can't find the widget on npm.`,
    'package.json needs "type": "module", because dist/index.js is an ES module.',
    'package.json needs "@upmade/widget" in "dependencies", because dist/index.js imports it.',
    'src/main.ts has code with eval() or new Function(), which fail in a widget. Check that it works without them: src/main.ts.',
    "The styles of src/main.ts load https://acme.com/font.css, which doesn't work in a widget. Put the file into the package.",
    `acme.test has 1.0 MB of code, and every copy on a board loads it. Move what it doesn't need at the start to "resources".`,
  ]);
});

it("doesn't warn about code of libraries that never runs", async () => {
  const root = await createPackage({
    'src/main.ts': `import './polyfill.js'; import './runtime.js'; import './global.js'; import './debug.js';`,
    'src/polyfill.js': `globalThis.setImmediate = function (callback) {
  // Callback can either be a function or a string
  if (typeof callback !== "function") {
    callback = new Function("" + callback);
  }
  return setTimeout(callback);
};`,
    'src/runtime.js': `try { regeneratorRuntime = 1; } catch { Function("r", "regeneratorRuntime = r")(1); }`,
    'src/global.js': `console.log(typeof self === 'object' ? self : Function('return this')());`,
    'src/debug.js': 'console.log(name => `Function(${name})`);',
  });
  expect((await buildWidget({ root })).warnings).toEqual([]);
  await writeFiles(root, {
    'src/global.js': `const text = location.hash; console.log(new Function('' + text));`,
    'src/debug.js': `console.log(new Worker(new URL('./worker.js', import.meta.url)));`,
    'src/worker.js': `onmessage = ({ data }) => eval(data);`,
  });
  expect((await buildWidget({ root })).warnings).toEqual([
    expect.stringMatching(/without them: src\/worker\.js, src\/global\.js\.$/),
  ]);
});

it('removes only what an earlier build wrote', async () => {
  const root = await createPackage({
    'widget.config.ts': config(`resources: { a: './src/main.ts', b: './src/main.ts' }`),
    'dist/own.js': '// Mine',
    'dist/folder/own.txt': 'Mine',
  });
  await buildWidget({ root });
  await writeFiles(root, { 'widget.config.ts': config(), 'dist/resources/own.js': '// Mine too' });
  await buildWidget({ root });
  expect(await list(root)).toEqual([
    'content.js',
    'folder/own.txt',
    'index.d.ts',
    'index.js',
    'own.js',
    'resources/own.js',
  ]);
  await buildWidget({ root, outDir: 'out/widget' });
  expect(await readdir(path.join(root, 'out/widget'))).toEqual(['content.js', 'index.d.ts', 'index.js']);
});
