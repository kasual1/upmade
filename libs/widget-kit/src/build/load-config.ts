import { existsSync } from 'node:fs';
import path from 'node:path';
import { isWidgetDefinition, validateWidgetConfig, type UpmadeWidgetDefinition } from '@upmade/widget';
import { runnerImport } from 'vite';
import { UpmadeWidgetBuildError } from '../errors.js';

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
  widgets: LoadedWidget[];
}

/** Runs `widget.config.ts` and checks all widgets it exports. */
export async function loadWidgetConfig(root: string, options: { official: boolean }): Promise<LoadedConfig> {
  const file = CONFIG_FILES.map(name => path.join(root, name)).find(candidate => existsSync(candidate));
  if (!file) {
    throw new UpmadeWidgetBuildError([`There is no widget.config.ts in ${root}.`]);
  }
  const fileName = path.basename(file);

  let exports: Record<string, unknown>;
  try {
    exports = (await runnerImport<Record<string, unknown>>(file, { root, logLevel: 'silent' })).module;
  } catch (error) {
    throw new UpmadeWidgetBuildError([`${fileName} can't be loaded. ${(error as Error).message}`], { cause: error });
  }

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
      resources: Object.entries((resources ?? {}) as Record<string, string>).map(([name, source]) => ({
        name,
        file: path.resolve(root, source),
      })),
    };
    widgets.set(definition, widget);
    for (const [name, source] of [
      ['entry', widget.entry],
      ...widget.resources.map(({ name, file }) => [`resources.${name}`, file]),
    ] as const) {
      if (!existsSync(source!)) {
        problem(`${name} points to ${path.relative(root, source!)}, which doesn't exist.`);
      }
    }
  }

  if (!Object.keys(exports).length) {
    problems.push(`${fileName} exports nothing. Export the result of defineWidget().`);
  }
  if (problems.length) {
    throw new UpmadeWidgetBuildError(problems);
  }
  return { file, widgets: [...widgets.values()] };
}
