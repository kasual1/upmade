import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { isWidgetDefinition, validateWidgetConfig, type UpmadeWidgetDefinition } from '@upmade/widget';
import { runnerImport } from 'vite';
import { UpmadeWidgetBuildError } from '../errors.js';
import { describeError } from './describe-error.js';

const CONFIG_FILES = ['widget.config.ts', 'widget.config.js', 'widget.config.mjs'];

export interface LoadedWidget {
  /** What `defineWidget` returned for the author's config. */
  definition: UpmadeWidgetDefinition;
  /** The names it is exported as. */
  exportNames: string[];
  /** Absolute paths. */
  entry: string;
  resources: { name: string; file: string }[];
}

export interface LoadedConfig {
  file: string;
  /** The files it imports, without npm packages. */
  dependencies: string[];
  widgets: LoadedWidget[];
}

/** A file in an npm package, such as `library/dist/engine.wasm`. The package doesn't have to list it in its "exports". */
const findInPackages = (importer: string, source: string): string | undefined =>
  (createRequire(importer).resolve.paths(source) ?? [])
    .map(folder => path.join(folder, source))
    .find(file => existsSync(file));

async function importConfig(file: string, root: string) {
  const { sourceMapsEnabled } = process;
  // So that an error thrown by the config names its line.
  process.setSourceMapsEnabled(true);
  try {
    const { module, dependencies } = await runnerImport<Record<string, unknown>>(file, { root, logLevel: 'silent' });
    return { exports: module, dependencies };
  } catch (error) {
    throw new UpmadeWidgetBuildError([describeError(error, file, root)], { cause: error });
  } finally {
    process.setSourceMapsEnabled(sourceMapsEnabled);
  }
}

/** Runs `widget.config.ts` and checks all widgets it exports. */
export async function loadWidgetConfig(root: string, options: { official: boolean }): Promise<LoadedConfig> {
  const file = CONFIG_FILES.map(name => path.join(root, name)).find(candidate => existsSync(candidate));
  if (!file) {
    throw new UpmadeWidgetBuildError([`There is no widget.config.ts in ${root}.`]);
  }
  const fileName = path.basename(file);

  const { exports, dependencies } = await importConfig(file, root);

  const problems: string[] = [];
  const widgets = new Map<unknown, LoadedWidget>();
  const ids = new Map<string, string>();
  for (const [exportName, definition] of Object.entries(exports)) {
    const problem = (message: string) => problems.push(`${exportName}: ${message}`);
    const known = widgets.get(definition);
    if (known) {
      known.exportNames.push(exportName);
      continue;
    }
    if (!isWidgetDefinition(definition)) {
      problem(`This is not a widget. ${fileName} can only export types and the results of defineWidget().`);
      continue;
    }

    const { entry, resources } = definition as { entry?: unknown; resources?: unknown };
    const invalid = entry === undefined ? ['entry is missing.'] : validateWidgetConfig(definition, options);
    invalid.forEach(problem);
    if (invalid.length) {
      continue;
    }
    if (ids.has(definition.id)) {
      problem(`The id "${definition.id}" is already taken by ${ids.get(definition.id)}.`);
    }
    ids.set(definition.id, exportName);

    const widget: LoadedWidget = {
      definition,
      exportNames: [exportName],
      entry: path.resolve(root, entry as string),
      resources: [],
    };
    widgets.set(definition, widget);
    if (!existsSync(widget.entry)) {
      problem(`entry points to ${path.relative(root, widget.entry)}, which doesn't exist.`);
    }
    for (const [name, source] of Object.entries((resources ?? {}) as Record<string, string>)) {
      const isOwn = /^\.\.?\//.test(source);
      const resource = isOwn ? path.resolve(root, source) : findInPackages(file, source);
      if (resource && existsSync(resource)) {
        widget.resources.push({ name, file: resource });
      } else if (isOwn) {
        problem(`resources.${name} points to ${path.relative(root, resource!)}, which doesn't exist.`);
      } else {
        problem(
          `resources.${name} points to ${source}, which no installed npm package has. Start the paths of your own files with "./".`,
        );
      }
    }
  }

  if (!Object.keys(exports).length) {
    problems.push(`${fileName} exports nothing. Export the result of defineWidget().`);
  }
  if (problems.length) {
    throw new UpmadeWidgetBuildError(problems);
  }
  return { file, dependencies, widgets: [...widgets.values()] };
}
