import { build } from 'esbuild';

// One bundle per format. `neutral` keeps Node built-ins out: the package has to run on Node, Bun, Deno and edge
// runtimes (Cloudflare Workers, Vercel Edge), so it only uses Web APIs (fetch, streams, AbortController).
const shared = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'neutral',
  target: 'es2022',
  // UpmadeChatError is told apart by a brand, but its name shows in logs.
  keepNames: true,
  sourcemap: true,
  minify: false,
  tsconfig: 'tsconfig.build.json',
  logLevel: 'info',
};

await Promise.all([
  build({ ...shared, format: 'esm', outfile: 'dist/esm/index.mjs' }),
  build({ ...shared, format: 'cjs', outfile: 'dist/cjs/index.cjs' }),
]);
