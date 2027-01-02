import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UpmadeWidgetBuildError } from '../errors.js';
import type { WidgetNames } from './names.js';

export const FRAMEWORKS = ['vanilla', 'react', 'vue', 'svelte'] as const;
export type Framework = (typeof FRAMEWORKS)[number];

const KIT = new URL('../../', import.meta.url);
/** In place of the dot of hidden files, because npm leaves a `.gitignore` out of packages. */
const HIDDEN = /^_(?=gitignore$)/;

interface Json {
  [key: string]: unknown;
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function merge(base: Json, changes: Json): Json {
  const merged = { ...base };
  for (const [key, value] of Object.entries(changes)) {
    const previous = merged[key];
    merged[key] = isObject(previous) && isObject(value) ? merge(previous, value) : value;
  }
  return merged;
}

/** Adds what a framework needs to a package.json or a tsconfig.json. */
function mergeJson(base: string, changes: string): string {
  const merged = merge(JSON.parse(base), JSON.parse(changes));
  const { devDependencies } = merged;
  if (isObject(devDependencies)) {
    // In order, as npm writes them.
    merged['devDependencies'] = Object.fromEntries(
      Object.entries(devDependencies).sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  }
  return `${JSON.stringify(merged, null, 2)}\n`;
}

/** The files of a template by path. */
async function readTemplate(name: string): Promise<Map<string, string>> {
  const folder = fileURLToPath(new URL(`template/${name}/`, KIT));
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return new Map(
    await Promise.all(
      entries
        .filter(entry => entry.isFile())
        .map(async entry => {
          const file = path.join(entry.parentPath, entry.name);
          const target = path.join(path.dirname(path.relative(folder, file)), entry.name.replace(HIDDEN, '.'));
          return [target, await readFile(file, 'utf8')] as const;
        }),
    ),
  );
}

/** Puts the values in place of `{{name}}`. Anything else in braces, such as `{{ text }}` in Vue, stays. */
function fill(file: string, text: string, values: Record<string, string>): string {
  const escape = (value: string) => {
    if (file.endsWith('.json')) {
      return JSON.stringify(value).slice(1, -1);
    }
    return file.endsWith('.ts') ? value.replace(/[\\']/g, '\\$&') : value;
  };
  return text.replace(/\{\{(\w+)\}\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? escape(values[key]!) : match,
  );
}

/**
 * Writes the files of a new widget package and returns their paths. Writes nothing and rejects if one of them is
 * already there.
 */
export async function createWidgetPackage(root: string, names: WidgetNames, framework: Framework): Promise<string[]> {
  const files = await readTemplate('base');
  for (const [file, text] of await readTemplate(framework)) {
    const base = files.get(file);
    files.set(file, base === undefined ? text : mergeJson(base, text));
  }

  const paths = [...files.keys()].sort();
  const existing = paths.filter(file => existsSync(path.join(root, file)));
  if (existing.length) {
    throw new UpmadeWidgetBuildError([`${root} already has ${existing.join(', ')}. Choose another folder.`]);
  }
  const { version } = JSON.parse(await readFile(new URL('package.json', KIT), 'utf8')) as { version: string };
  for (const [file, text] of files) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), fill(file, text, { ...names, version }), { flag: 'wx' });
  }
  return paths;
}
