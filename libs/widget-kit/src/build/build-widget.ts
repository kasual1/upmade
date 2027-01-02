import path from 'node:path';
import { UpmadeWidgetBuildError } from '../errors.js';
import { createDeclarations } from './declarations.js';
import { generateWidget } from './generate.js';
import { collectLicenses } from './licenses.js';
import { loadWidgetConfig } from './load-config.js';
import { writeOutput } from './output.js';
import { checkPackageJson, readPackageJson } from './package-json.js';

export interface UpmadeWidgetBuildOptions {
  /** The folder with `widget.config.ts` and `package.json`. The current folder when omitted. */
  root?: string;
  /** Where the built package goes, relative to `root`. `dist` when omitted. */
  outDir?: string;
}

export interface UpmadeWidgetBuildResult {
  /** The ids of the built widgets. */
  widgets: string[];
  outDir: string;
  /** What was written. Paths are relative to `outDir`, sizes are bytes. */
  files: { path: string; size: number }[];
  /** What works, but should be looked at. */
  warnings: string[];
}

/** Vite and its plugins read NODE_ENV. Bundles are always made for production. */
async function inProduction<T>(run: () => Promise<T>): Promise<T> {
  const { NODE_ENV } = process.env;
  process.env.NODE_ENV = 'production';
  try {
    return await run();
  } finally {
    if (NODE_ENV === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = NODE_ENV;
    }
  }
}

/**
 * Builds the widgets of a package like `upmade-widget build`. Rejects with an `UpmadeWidgetBuildError` if the author
 * has to fix something; `dist` is unchanged then.
 */
export async function buildWidget(options: UpmadeWidgetBuildOptions = {}): Promise<UpmadeWidgetBuildResult> {
  const root = path.resolve(options.root ?? '.');
  const outDir = path.resolve(root, options.outDir ?? 'dist');
  if (!path.relative(outDir, root).startsWith('..')) {
    throw new UpmadeWidgetBuildError([`"outDir" must be a folder of its own, not ${outDir}.`]);
  }
  const packageJson = await readPackageJson(root);
  if (!packageJson) {
    throw new UpmadeWidgetBuildError([`There is no package.json in ${root}. Run this in the folder of your widget.`]);
  }
  const { name, version } = packageJson;
  if (!version) {
    throw new UpmadeWidgetBuildError(['package.json needs a "version".']);
  }

  return inProduction(async () => {
    const config = await loadWidgetConfig(root, { official: name?.startsWith('@upmade/') ?? false });
    const declarations = createDeclarations(root, config.file);
    const warnings = checkPackageJson(packageJson);

    const definitions: string[] = [];
    const sources = new Set<string>();
    const files = new Map<string, string>();
    for (const widget of config.widgets) {
      const folder = config.widgets.length > 1 ? `${widget.definition.id}/` : '';
      const generated = await generateWidget(widget, { root, folder, version });
      definitions.push(generated.definition);
      generated.files.forEach((content, file) => files.set(file, content));
      generated.sources.forEach(source => sources.add(source));
      warnings.push(...generated.warnings);
    }

    const licenses = await collectLicenses(sources);
    warnings.push(...licenses.warnings);
    const output = new Map([
      ['index.js', `import { defineWidget } from '@upmade/widget';\n\n${definitions.join('\n\n')}\n`],
      ...declarations,
      ...files,
      ...(licenses.text ? [['THIRD_PARTY_LICENSES.txt', licenses.text] as const] : []),
    ]);
    return {
      widgets: config.widgets.map(({ definition }) => definition.id),
      outDir,
      files: await writeOutput(outDir, output),
      warnings: [...new Set(warnings)],
    };
  });
}
