import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { UpmadeWidgetBuildError } from '../errors.js';

/** The fields of a package.json that the kit reads. */
export interface PackageJson {
  name?: string;
  version?: string;
  type?: string;
  keywords?: string[];
  license?: string | { type?: string };
  author?: string | { name?: string };
  homepage?: string;
  repository?: string | { url?: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** Returns `null` if the folder has no package.json. */
export async function readPackageJson(folder: string): Promise<PackageJson | null> {
  const file = path.join(folder, 'package.json');
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return null;
  }
  try {
    return JSON.parse(text) as PackageJson;
  } catch (error) {
    throw new UpmadeWidgetBuildError([`${file} is not valid JSON. ${(error as Error).message}`], { cause: error });
  }
}

/** What an app needs to use the package and would only notice later. */
export function checkPackageJson({ keywords, type, dependencies, peerDependencies }: PackageJson): string[] {
  const warnings: string[] = [];
  if (!keywords?.includes('upmade-widget')) {
    warnings.push('package.json has no keyword "upmade-widget", so people can\'t find the widget on npm.');
  }
  if (type !== 'module') {
    warnings.push('package.json needs "type": "module", because dist/index.js is an ES module.');
  }
  if (!{ ...dependencies, ...peerDependencies }['@upmade/widget']) {
    warnings.push('package.json needs "@upmade/widget" in "dependencies", because dist/index.js imports it.');
  }
  return warnings;
}
