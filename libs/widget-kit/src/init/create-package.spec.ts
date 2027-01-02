import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildWidget } from '../build/build-widget.js';
import { checkWidget } from '../check/check-widget.js';
import { createFolder, removePackages, runInNode, writeFiles } from '../test-utils/package.js';
import { createWidgetPackage, FRAMEWORKS } from './create-package.js';
import { createNames } from './names.js';

const names = createNames({ id: 'acme.label-maker', title: `Anna's \\ "labels"` }, 'acme-labels');
const read = (root: string, file: string) => readFile(path.join(root, file), 'utf8');
const readKit = async () => JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));

afterEach(removePackages);

describe('createWidgetPackage', () => {
  it.each(FRAMEWORKS)('fills in the files for %s', async framework => {
    const root = path.join(await createFolder(), 'new', 'folder');
    const files = await createWidgetPackage(root, names, framework);
    expect(files).toEqual(expect.arrayContaining(['.gitignore', 'README.md', 'src/main.ts', 'widget.config.ts']));
    expect(files.some(file => file.includes('_'))).toBe(false);
    for (const file of files) {
      expect(await read(root, file)).not.toMatch(/\{\{\w/);
    }
    const kit = await readKit();
    const packageJson = JSON.parse(await read(root, 'package.json'));
    expect(packageJson).toMatchObject({
      name: 'acme-labels',
      description: `Anna's \\ "labels": a widget for the Upmade infinite canvas.`,
      keywords: ['upmade-widget'],
      dependencies: { '@upmade/widget': `>=${kit.version} <2` },
      // One copy of each for the kit and the package.
      devDependencies: {
        '@upmade/widget-kit': `^${kit.version}`,
        typescript: kit.dependencies.typescript,
        vite: kit.dependencies.vite,
      },
    });
    const packages = Object.keys(packageJson.devDependencies);
    expect(packages).toEqual([...packages].sort());
    expect(packages.includes(framework)).toBe(framework !== 'vanilla');
  });

  it('creates a widget that passes the checks and builds', async () => {
    const root = await createFolder();
    await createWidgetPackage(root, names, 'vanilla');
    expect(await checkWidget(root)).toMatchObject({ problems: [], warnings: [], hints: [] });
    await buildWidget({ root });
    const result = await runInNode(
      root,
      `import { createRequire } from 'node:module';
import { labelMakerWidget } from 'acme-labels';
const { resolve } = createRequire(process.cwd() + '/app.cjs');
report([labelMakerWidget.id, labelMakerWidget.title, resolve('acme-labels')]);`,
    );
    expect(result).toEqual(['acme.label-maker', `Anna's \\ "labels"`, path.join(root, 'dist', 'index.js')]);
  });

  it('writes nothing if a file is already there', async () => {
    const root = await createFolder();
    await writeFiles(root, { 'README.md': 'Mine', 'src/types.ts': 'Mine' });
    await expect(createWidgetPackage(root, names, 'vanilla')).rejects.toThrow(
      `${root} already has README.md, ${path.join('src', 'types.ts')}. Choose another folder.`,
    );
    expect(await read(root, 'README.md')).toBe('Mine');
    expect((await readdir(root)).sort()).toEqual(['README.md', 'node_modules', 'src']);
    expect(await readdir(path.join(root, 'src'))).toEqual(['types.ts']);
  });
});
