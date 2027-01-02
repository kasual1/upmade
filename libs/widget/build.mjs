import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { version } = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'));

// One bundle per entry and format. `neutral` keeps Node built-ins out.
const shared = {
  entryPoints: { index: 'src/index.ts', client: 'src/client/index.ts', testing: 'src/testing/index.ts' },
  bundle: true,
  platform: 'neutral',
  target: 'es2022',
  sourcemap: true,
  minify: false,
  tsconfig: 'tsconfig.build.json',
  define: { SDK_VERSION: JSON.stringify(version) },
  logLevel: 'info',
};

await Promise.all([
  build({ ...shared, format: 'esm', outdir: 'dist/esm', outExtension: { '.js': '.mjs' } }),
  build({ ...shared, format: 'cjs', outdir: 'dist/cjs', outExtension: { '.js': '.cjs' } }),
]);
