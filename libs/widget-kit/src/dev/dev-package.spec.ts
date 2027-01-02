import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { config, createPackage, packageJson, removePackages, writeFiles } from '../test-utils/package.js';
import { DevPackage } from './dev-package.js';
import type { DevState } from './protocol.js';

afterEach(removePackages);

async function start(files: Record<string, string>) {
  const root = await createPackage(files);
  const updates: DevState[] = [];
  const dev = new DevPackage(root, state => updates.push(state));
  await dev.refresh();
  return {
    root,
    dev,
    updates,
    /** Writes files and tells about it, like a watcher does. */
    async write(changes: Record<string, string>) {
      await writeFiles(root, changes);
      await dev.refresh(...Object.keys(changes).map(file => path.join(root, file)));
      return dev.state;
    },
  };
}
const revisions = ({ widgets }: DevState) => widgets.map(({ id, revision }) => [id, revision]);

describe('DevPackage', () => {
  it('has what the page needs to run the widget', async () => {
    const { dev, root, updates } = await start({
      'widget.config.ts': config("actions: { go: { description: 'Goes to the next page and returns its number.', inputSchema: { type: 'object' } } }"),
      'src/main.ts': "import './styles.css';\nconsole.log('widget');",
      'src/styles.css': 'b { color: red }',
      'samples/v1.json': '{ "a": 1 }',
      'samples/notes.json': 'no',
    });
    expect(updates).toEqual([dev.state]);
    expect(dev.state).toEqual({
      root,
      name: 'acme-widget',
      problems: [],
      options: 0,
      widgets: [
        {
          id: 'acme.test',
          revision: 1,
          manifest: expect.objectContaining({ id: 'acme.test', version: '1.2.3', actions: { go: expect.anything() } }),
          resources: [],
          samples: { 1: { a: 1 } },
          problems: [],
          warnings: [],
        },
      ],
    });
    const { script, css } = dev.getContent('acme.test')!;
    expect(script).toContain('console.log("widget")');
    expect(script).toContain('\n//# sourceURL=upmade-widget://acme.test/content.js\n//# sourceMappingURL=data:');
    expect(css).toContain('color: red');
    expect(dev.getContent('acme.other')).toBeNull();
    expect(dev.getOptions()).toBe('');
  });

  it('bundles workers', async () => {
    const { dev } = await start({
      'src/main.ts': `import First from './worker?worker';
console.log(new First(), new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));`,
      'src/worker.ts': "postMessage('from the worker');",
    });
    expect(dev.state.problems).toEqual([]);
    expect(dev.getContent('acme.test')!.script).toContain('from the worker');
  });

  it('gives a widget a new revision only if something in it has changed', async () => {
    const { dev, write } = await start({
      'src/main.ts': "import { name } from './name';\nconsole.log(name);",
      'src/name.ts': "export const name = 'a';",
      'src/unused.ts': '',
    });
    expect(revisions(await write({ 'src/unused.ts': '1' }))).toEqual([['acme.test', 1]]);
    expect(revisions(await write({ 'src/name.ts': "export const name = 'b';" }))).toEqual([['acme.test', 2]]);
    expect(dev.getContent('acme.test')!.script).toContain('"b"');
    expect(revisions(await write({ 'widget.config.ts': config("title: 'New'") }))).toEqual([['acme.test', 3]]);
    expect(revisions(await write({ 'package.json': packageJson({ version: '1.3.0' }) }))).toEqual([['acme.test', 4]]);
    expect(dev.state.widgets[0]!.manifest['version']).toBe('1.3.0');
  });

  it('keeps the last code that worked and says what is wrong', async () => {
    const { dev, write } = await start({ 'src/main.ts': 'console.log(1);' });
    const broken = await write({ 'src/main.ts': "import { a } from './missing';\na();" });
    expect(broken.problems).toEqual([expect.stringMatching(/^src\/main\.ts: Could not resolve "\.\/missing"/)]);
    expect(revisions(broken)).toEqual([['acme.test', 1]]);
    expect(dev.getContent('acme.test')!.script).toContain('console.log(1)');

    const repaired = await write({ 'src/missing.ts': 'export const a = () => console.log(2);' });
    expect(repaired.problems).toEqual([]);
    expect(revisions(repaired)).toEqual([['acme.test', 2]]);

    const wrong = await write({ 'widget.config.ts': config('title: 1') });
    expect(wrong.problems).toEqual([expect.stringContaining('title')]);
    expect(revisions(wrong)).toEqual([['acme.test', 2]]);
    expect((await write({ 'widget.config.ts': config() })).problems).toEqual([]);
  });

  it('starts with a broken package and shows the widget once it works', async () => {
    const { dev, write } = await start({ 'src/main.ts': 'const = 1;' });
    expect(dev.state).toMatchObject({ widgets: [], problems: [expect.stringMatching(/^src\/main\.ts:1:7: /)] });
    expect(revisions(await write({ 'src/main.ts': 'console.log(1);' }))).toEqual([['acme.test', 1]]);
  });

  it('reports the mistakes in schemas that `check` would report', async () => {
    const { dev } = await start({
      'widget.config.ts': config(
        "...({ data: { version: 1, schema: { type: 'object', own: 1 }, initial: {} } } as object)",
      ),
    });
    expect(dev.state.widgets[0]!.warnings).toEqual([expect.stringContaining('data.schema.own is not a keyword')]);
  });

  it('bundles resources when the widget asks for them', async () => {
    const { dev, write } = await start({
      'widget.config.ts': config("resources: { tool: './src/tool.ts', text: './src/text.txt' }"),
      'src/tool.ts': 'export const = 1;',
      'src/text.txt': 'Hello',
    });
    expect(dev.state.problems).toEqual([]);
    expect(dev.state.widgets[0]!.resources).toEqual(['tool', 'text']);
    expect(String(await dev.getResource('acme.test', 'text'))).toBe('Hello');
    expect(await dev.getResource('acme.test', 'other')).toBeNull();
    await expect(dev.getResource('acme.test', 'tool')).rejects.toMatchObject({
      problems: [expect.stringMatching(/^src\/tool\.ts:1:14: /)],
    });
    await write({ 'src/tool.ts': 'export const tool = 1;' });
    expect(await dev.getResource('acme.test', 'tool')).toContain('upmade-widget://acme.test/resources/tool.js');
    expect(revisions(await write({ 'src/tool.ts': 'export const tool = 2;' }))).toEqual([['acme.test', 3]]);
    expect(revisions(await write({ 'src/text.txt': 'Bye' }))).toEqual([['acme.test', 4]]);
  });

  it('bundles widget.dev.ts', async () => {
    const { dev, root, write } = await start({ 'widget.dev.ts': 'export default 1;' });
    expect(dev.state.options).toBe(1);
    expect(dev.getOptions()).toContain('as default');
    expect((await write({ 'widget.dev.ts': 'export default 2;' })).options).toBe(2);
    await rm(path.join(root, 'widget.dev.ts'));
    await dev.refresh(path.join(root, 'widget.dev.ts'));
    expect(dev.state.options).toBe(0);
  });

  it('finds the lines of a stack trace in the source files', async () => {
    const { dev, root } = await start({
      'src/main.ts': "import { fail } from './fail';\n\nfail();",
      'src/fail.ts': "// Two lines\n// of comments.\nexport function fail() {\n  throw new Error('Boom');\n}",
    });
    const rows = dev.getContent('acme.test')!.script.split('\n');
    const row = rows.findIndex(line => line.includes('throw new Error')) + 1;
    const stack = `Error: Boom\n    at fail (upmade-widget://acme.test/content.js:${row}:9)\n    at other (https://a.b/c.js:1:1)`;
    expect(await dev.locate('acme.test', stack)).toEqual({
      lines: [{ text: 'at fail (src/fail.ts:4:9)', file: path.join(root, 'src/fail.ts:4:9') }],
    });
    expect(await dev.locate('acme.other', stack)).toEqual({ lines: [] });
  });

  it('knows which files of other folders to watch', async () => {
    const { root } = await start({});
    const shared = path.join(root, 'shared');
    const own = path.join(root, 'widget');
    await mkdir(own);
    await writeFiles(root, {
      'shared/name.ts': "export const name = 'a';",
      'widget/package.json': packageJson(),
      'widget/widget.config.ts': config(),
      'widget/src/main.ts': "import { name } from '../../shared/name';\nconsole.log(name);",
    });
    const dev = new DevPackage(own, () => undefined);
    await dev.refresh();
    expect(await dev.getOutsideFiles()).toContain(path.join(shared, 'name.ts'));
  });
});
