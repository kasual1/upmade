// Bundles the page of `upmade-widget dev` with the engine in it into dist/dev/page. Runs after tsc.
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { collectLicenses } from './dist/build/licenses.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const shared = { configFile: false, logLevel: 'warn' };

/** The files that the page was made of. `@upmade/core` is a bundle itself and lists its files in a source map. */
async function getSources(modules) {
  const files = new Set(modules.filter(id => path.isAbsolute(id)));
  const core = [...files].find(file => file.endsWith(path.normalize('core/dist/esm/index.mjs')));
  for (const source of JSON.parse(await readFile(`${core}.map`, 'utf8')).sources) {
    files.add(path.resolve(path.dirname(core), source));
  }
  return files;
}

const [{ output }] = await build({
  ...shared,
  build: {
    write: false,
    lib: { entry: path.join(root, 'page/prelude.ts'), name: 'prelude', formats: ['iife'] },
  },
});

await build({
  ...shared,
  root: path.join(root, 'page'),
  base: './',
  define: { PRELUDE: JSON.stringify(output[0].code.replaceAll('</script', '<\\/script')) },
  build: {
    outDir: path.join(root, 'dist/dev/page'),
    emptyOutDir: false,
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
    modulePreload: false,
  },
  plugins: [
    {
      name: 'licenses',
      async generateBundle(_options, bundle) {
        const modules = Object.values(bundle).flatMap(chunk => (chunk.type === 'chunk' ? Object.keys(chunk.modules) : []));
        const { text } = await collectLicenses(await getSources(modules), await realpath(root));
        this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_LICENSES.txt', source: text });
      },
    },
  ],
});
