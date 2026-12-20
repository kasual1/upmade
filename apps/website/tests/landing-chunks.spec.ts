// Post-build checks of how the landing pages' code is split (the kits in src/components/LandingPage/kits, landingChunk
// in docusaurus.config.ts): run `npm run build` first, then `npm run test:chunks`. Not part of `npm test`, like the
// other output checks. LANDING_BUILD_DIR (relative to apps/website or absolute) checks another build directory.
//
// The chunks are read through their source maps (the build emits them, productionSourceMaps): which src files each
// one holds. What only "/" renders must be in its chunk alone, what only "/agentic" renders in its chunk alone, and
// what both render in the shared "landing" chunk, which prefetchSharedChunks.ts prefetches by that name. "landing" may
// hold only what both pages import (tests/support/sourceGraph.ts; the unit tests keep barrels out of that graph).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { importsOf, reachable } from './support/sourceGraph';

const websiteRoot = fileURLToPath(new URL('../', import.meta.url));
const buildRoot = path.resolve(websiteRoot, process.env.LANDING_BUILD_DIR ?? 'build');
const jsDir = path.join(buildRoot, 'assets/js');
const LP = 'src/components/LandingPage';

type Chunk = { file: string; sources: Set<string>; gzip: number };

/** Every JS chunk with the src files (relative to apps/website) its source map lists. */
function readChunks(): Chunk[] {
  if (!fs.existsSync(jsDir)) return [];
  return fs
    .readdirSync(jsDir)
    .filter((f) => f.endsWith('.js'))
    .map((file) => {
      const map = path.join(jsDir, `${file}.map`);
      const sources = fs.existsSync(map) ? (JSON.parse(fs.readFileSync(map, 'utf8')).sources as string[]) : [];
      return {
        file,
        sources: new Set(sources.map((s) => s.replace(/^webpack:\/\/[^/]*\/(?:\.\/)?/, '')).filter((s) => /^src\/.*\.\w+$/.test(s))),
        gzip: zlib.gzipSync(fs.readFileSync(path.join(jsDir, file))).length,
      };
    });
}

/** The components a kit file imports (not its type imports), and what kits/family.ts imports for it. */
function kitFiles(kitFile: string): Set<string> {
  const files = new Set<string>([kitFile]);
  for (const file of importsOf(kitFile)) {
    files.add(file);
    if (file.startsWith(`${LP}/kits/`)) kitFiles(file).forEach((f) => files.add(f));
  }
  return files;
}

const chunks = readChunks();
const home = chunks.find((c) => c.sources.has('src/pages/index.tsx'));
const agentic = chunks.find((c) => c.sources.has('src/pages/agentic.tsx'));
const landing = chunks.filter((c) => /^landing\.[0-9a-f]+\.js$/.test(c.file));
const main = chunks.find((c) => /^main\.[0-9a-f]+\.js$/.test(c.file));
/** The chunks a landing page loads beyond main (the /agent preview page keeps copies of the demos in its own chunk). */
const pageChunks = () => [home!, agentic!, landing[0]];
/** Which of the landing pages' chunks hold a src file. */
const among = (src: string) => pageChunks().filter((c) => c.sources.has(src)).map((c) => c.file);

const homeKit = kitFiles(`${LP}/kits/infinite.ts`);
const agenticKit = kitFiles(`${LP}/kits/agentic.ts`);
const shared = [...homeKit].filter((f) => agenticKit.has(f));
const homeOnly = [...homeKit].filter((f) => !agenticKit.has(f));
const agenticOnly = [...agenticKit].filter((f) => !homeKit.has(f));
/** Files only a page-only demo or media uses: the demo's props (Agents/props/<key>/) and animation
 *  (Agents/animations/<key>.ts), the media's folder (media/<Key>/). */
const ownFolders = (entries: string[]) =>
  entries.flatMap((f) => {
    const demo = f.match(/^src\/components\/Agents\/demos\/(\w+)\.tsx$/);
    if (demo) return [`src/components/Agents/props/${demo[1]}/`, `src/components/Agents/animations/${demo[1]}.ts`];
    const media = f.match(new RegExp(`^${LP}/media/(\\w+)/index\\.tsx$`));
    return media ? [`${LP}/media/${media[1]}/`] : [];
  });

describe('the landing pages\' chunks in the build', () => {
  test('the build has source maps for the landing pages\' chunks', () => {
    expect(fs.existsSync(jsDir), `${jsDir} is missing: run npm run build first`).toBe(true);
    expect(home, 'no chunk holds src/pages/index.tsx').toBeDefined();
    expect(agentic, 'no chunk holds src/pages/agentic.tsx').toBeDefined();
    expect(main, 'no main.<hash>.js').toBeDefined();
  });

  test('there is one shared "landing" chunk (prefetchSharedChunks.ts asks for it by name)', () => {
    expect(landing.map((c) => c.file)).toHaveLength(1);
    expect(landing[0].sources.has(`${LP}/LandingPage.tsx`)).toBe(true);
    expect(fs.readFileSync(path.join(websiteRoot, 'src/clientModules/prefetchSharedChunks.ts'), 'utf8')).toMatch(/SHARED_CHUNKS = \[[^\]]*'landing'/);
  });

  test('what only one page renders is in that page\'s chunk alone', () => {
    expect(homeOnly).toContain(`${LP}/media/CodeTyper/index.tsx`);
    expect(agenticOnly).toContain(`${LP}/media/Themes/index.tsx`);
    for (const f of homeOnly) expect(among(f), f).toEqual([home!.file]);
    for (const f of agenticOnly) expect(among(f), f).toEqual([agentic!.file]);
  });

  test('the files of a page-only media or agent (its folder) do not ship with the other page', () => {
    const check = (entries: string[], own: Chunk) => {
      const folders = ownFolders(entries);
      expect(folders.length).toBeGreaterThan(0);
      for (const c of pageChunks()) {
        if (c === own) continue;
        expect([...c.sources].filter((s) => folders.some((d) => s.startsWith(d))), c.file).toEqual([]);
      }
    };
    check(homeOnly, home!);
    check(agenticOnly, agentic!);
    // the framework sign's frameworks: once read by shared code (agents.ts), which put the sign on both pages
    expect(among('src/components/Agents/props/frameworkSign/Sign.tsx')).toEqual([home!.file]);
  });

  test('what both pages render is in the "landing" chunk, not in either page\'s chunk', () => {
    expect(shared).toContain(`${LP}/sections/FeatureGrid/index.tsx`);
    for (const f of shared) expect(among(f), f).toEqual([landing[0].file]);
    const both = [...home!.sources].filter((s) => agentic!.sources.has(s));
    expect(both, 'in both pages\' chunks (should be in "landing")').toEqual([]);
  });

  test('the "landing" chunk holds only what both pages import', () => {
    const homeReach = reachable(['src/pages/index.tsx']);
    const agenticReach = reachable(['src/pages/agentic.tsx']);
    expect(homeReach.has(`${LP}/LandingPage.tsx`) && agenticReach.has(`${LP}/LandingPage.tsx`)).toBe(true);
    const notShared = [...landing[0].sources].filter((s) => !(homeReach.has(s) && agenticReach.has(s)));
    expect(notShared, 'in "landing", but only one page (or neither) imports it').toEqual([]);
  });

  test('the config validator (dev only) ships with no page, and main.js holds no kit, section, media or demo', () => {
    expect(chunks.filter((c) => c.sources.has(`${LP}/validate.ts`)).map((c) => c.file)).toEqual([]);
    const kitParts = new RegExp(`^(?:${LP}/(?:kits|sections|media)/|src/components/Agents/demos/)`);
    expect([...main!.sources].filter((s) => kitParts.test(s))).toEqual([]);
  });

  test('sizes (gzip), for the log', () => {
    const kb = (c?: Chunk) => (c ? `${(c.gzip / 1024).toFixed(1)} KB` : 'missing');
    process.stdout.write(`landing chunks (gzip): "/" ${kb(home)}, "/agentic" ${kb(agentic)}, shared "landing" ${kb(landing[0])}, main ${kb(main)}\n`);
  });
});
