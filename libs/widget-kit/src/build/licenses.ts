import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readPackageJson, type PackageJson } from './package-json.js';

/** e.g. LICENSE, LICENSE-MIT, license.md, NOTICE, THIRD-PARTY-NOTICES.txt or Inter-OFL.txt. */
const LICENSE_FILE = /(?:^|[-_])(?:licen[cs]es?|notices?|copying|ofl)(?:[-_.]|$)/i;
const CODE_FILE = /\.(?:[cm]?[jt]sx?|json)$/i;
const IN_NODE_MODULES = /[\\/]node_modules[\\/]/;

interface BundledPackage {
  folder: string;
  json: PackageJson;
}

/** The package a file belongs to. Some packages have further package.json files without a name inside. */
async function findPackage(file: string, known: Map<string, BundledPackage | null>): Promise<BundledPackage | null> {
  const folder = path.dirname(file);
  if (!IN_NODE_MODULES.test(`${folder}${path.sep}`) || path.basename(folder) === 'node_modules') {
    return null;
  }
  let found = known.get(folder);
  if (found === undefined) {
    const json = await readPackageJson(folder);
    found = json?.name && json.version ? { folder, json } : await findPackage(folder, known);
    known.set(folder, found);
  }
  return found;
}

/** The names and texts of the license files in a folder, in order. */
async function readLicenseFiles(folder: string): Promise<{ name: string; text: string }[]> {
  const names = (await readdir(folder, { withFileTypes: true }))
    .filter(entry => entry.isFile() && LICENSE_FILE.test(entry.name) && !CODE_FILE.test(entry.name))
    .map(entry => entry.name)
    .sort();
  return Promise.all(
    names.map(async name => ({ name, text: (await readFile(path.join(folder, name), 'utf8')).trim() })),
  );
}

/**
 * The licenses of the npm packages that `files` belong to, and those next to other files, such as fonts in the
 * author's own package. `text` is `null` if there are none. `@upmade/widget` is left out: every app that installs the
 * widget installs it too, with its license.
 */
export async function collectLicenses(
  files: Iterable<string>,
  root: string,
): Promise<{ text: string | null; warnings: string[] }> {
  const packages = new Map<string, BundledPackage>();
  const known = new Map<string, BundledPackage | null>();
  /** Where the other files are. What is in `root` itself is the license of the widget. */
  const folders = new Set<string>();
  for (const file of files) {
    const found = await findPackage(file, known);
    if (found && found.json.name !== '@upmade/widget') {
      packages.set(`${found.json.name} ${found.json.version}`, found);
    }
    const folder = path.dirname(file);
    if (!IN_NODE_MODULES.test(file) && folder !== root && existsSync(file)) {
      folders.add(folder);
    }
  }

  const warnings: string[] = [];
  const sections: string[] = [];
  for (const [title, { folder, json }] of [...packages].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const license = typeof json.license === 'object' ? json.license.type : json.license;
    const repository = typeof json.repository === 'object' ? json.repository.url : json.repository;
    const author = typeof json.author === 'object' ? json.author.name : json.author;
    const texts = (await readLicenseFiles(folder)).map(({ text }) => text);
    if (!license && !texts.length) {
      warnings.push(`The package ${title} has no license. Make sure that you may publish it as a part of your widget.`);
    }
    sections.push(
      [
        `${title}${license ? ` (${license})` : ''}`,
        json.homepage ?? repository,
        '',
        texts.join('\n\n') || `The package has no license text.${author ? ` Its author is ${author}.` : ''}`,
      ]
        .filter(line => line !== undefined)
        .join('\n'),
    );
  }
  for (const folder of [...folders].sort()) {
    for (const { name, text } of await readLicenseFiles(folder)) {
      sections.push(`${path.relative(root, path.join(folder, name)).replaceAll('\\', '/')}\n\n${text}`);
    }
  }
  return { text: sections.length ? sections.join(`\n\n${'-'.repeat(80)}\n\n`) : null, warnings };
}
