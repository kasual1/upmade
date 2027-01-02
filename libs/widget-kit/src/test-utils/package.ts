import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const LIBS = fileURLToPath(new URL('../../..', import.meta.url));
const folders: string[] = [];

/** One white pixel. */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
/** Exports `add(a, b)`. */
export const WASM = Buffer.from('AGFzbQEAAAABBwFgAn9/AX8DAgEABwcBA2FkZAAACgkBBwAgACABags=', 'base64');

export const packageJson = (changes: object = {}): string =>
  JSON.stringify({
    name: 'acme-widget',
    version: '1.2.3',
    type: 'module',
    keywords: ['upmade-widget'],
    dependencies: { '@upmade/widget': '*' },
    ...changes,
  });

/** A call of `defineWidget` for `src/main.ts`. `changes` is code. */
export const definition = (id: string, changes = ''): string => `defineWidget({
  id: '${id}',
  title: 'Test',
  description: 'A test.',
  size: { width: 100, height: 100 },
  entry: './src/main.ts',
  data: { version: 1, schema: { type: 'object' }, initial: {} },
  ${changes}
})`;
export const config = (changes = ''): string =>
  `import { defineWidget } from '@upmade/widget';\nexport const widget = ${definition('acme.test', changes)};\n`;

/** Creates a temporary folder with the packages for authors installed. */
export async function createFolder(): Promise<string> {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'upmade-widget-')));
  folders.push(root);
  await mkdir(path.join(root, 'node_modules/@upmade'), { recursive: true });
  for (const name of ['widget', 'widget-kit']) {
    await symlink(path.join(LIBS, name), path.join(root, 'node_modules/@upmade', name), 'junction');
  }
  return root;
}

/** Creates a widget package. */
export async function createPackage(files: Record<string, string | Uint8Array> = {}): Promise<string> {
  const root = await createFolder();
  await writeFiles(root, {
    'package.json': packageJson(),
    'widget.config.ts': config(),
    'src/main.ts': `console.log('widget');`,
    ...files,
  });
  return root;
}

export async function writeFiles(root: string, files: Record<string, string | Uint8Array>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), content);
  }
}

export async function createChecklist(): Promise<string> {
  const root = await createPackage();
  await cp(path.join(LIBS, '../apps/widgets/checklist'), root, {
    recursive: true,
    filter: source => path.basename(source) !== 'dist',
  });
  return root;
}

export async function removePackages(): Promise<void> {
  await Promise.all(folders.splice(0).map(folder => rm(folder, { recursive: true, force: true })));
}

/** Runs an ES module in plain Node.js in `root` and returns what it passes to `report()`. */
export async function runInNode(root: string, code: string): Promise<any> {
  const script = `const report = value => console.log(JSON.stringify(value));
import { createTestHost } from '@upmade/widget/testing';
/** Runs the widget's code like its iframe does. */
const start = async definition => {
  const host = createTestHost(definition);
  const { script } = await definition.content();
  await import('data:text/javascript;base64,' + Buffer.from(script).toString('base64'));
  await host.ready();
  return host;
};
${code}`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: root,
  });
  return JSON.parse(stdout);
}
