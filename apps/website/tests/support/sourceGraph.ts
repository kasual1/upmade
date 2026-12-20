/**
 * The site's own import graph, read from the sources: which src files a module imports, and everything a page reaches.
 * For the landing checks (tests/landing-kits.spec.ts, tests/landing-chunks.spec.ts). Files are paths relative to
 * apps/website ("src/components/LandingPage/kit.ts"). Not a spec itself (vitest only collects *.spec.ts).
 *
 * Value and side-effect imports count, re-exports and import() too; `import type` and `export type` do not (the build
 * drops them). Packages and Docusaurus aliases (@theme, @docusaurus) are left out: only relative and @site/ imports.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const IMPORT = /^\s*import\s+(?!type\b)(?:[^'"]*?\bfrom\s+)?["']([^"']+)["']/gm;
const EXPORT_FROM = /^\s*export\s+(?!type\b)(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s+["']([^"']+)["']/gm;
const DYNAMIC = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"];

const exists = (rel: string) => fs.existsSync(path.join(SITE, rel)) && fs.statSync(path.join(SITE, rel)).isFile();

/** The src file `spec` names, imported from `from`, as the bundler resolves it; null for a package or an alias. */
export function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@site/")) base = spec.slice("@site/".length);
  else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(from), spec);
  else return null;
  if (exists(base)) return base;
  const found = EXTENSIONS.map((ext) => base + ext).find(exists);
  if (!found) throw new Error(`${from}: cannot resolve "${spec}"`);
  return found;
}

const cache = new Map<string, string[]>();

/** The src files a module imports. */
export function importsOf(file: string): string[] {
  const cached = cache.get(file);
  if (cached) return cached;
  let specs: string[] = [];
  if (/\.[jt]sx?$/.test(file)) {
    const source = fs.readFileSync(path.join(SITE, file), "utf8");
    specs = [IMPORT, EXPORT_FROM, DYNAMIC].flatMap((re) => [...source.matchAll(re)].map((m) => m[1]));
  }
  const out = [...new Set(specs.map((spec) => resolveImport(file, spec)).filter((f): f is string => f !== null))];
  cache.set(file, out);
  return out;
}

/** Every src file the entries reach through imports, the entries included. */
export function reachable(entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const todo = [...entries];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    todo.push(...importsOf(file));
  }
  return seen;
}

/** Each import edge among the files the entries reach: [importer, imported]. */
export function edges(entries: readonly string[]): [string, string][] {
  return [...reachable(entries)].flatMap((file) => importsOf(file).map((to): [string, string] => [file, to]));
}
