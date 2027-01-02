import { UpmadeWidgetBuildError } from '../errors.js';
import { createDeclarations } from './declarations.js';
import { generateWidget } from './generate.js';
import { collectLicenses } from './licenses.js';
import { loadWidgetConfig, type LoadedWidget } from './load-config.js';
import { checkPackageJson, readPackageJson, type PackageJson } from './package-json.js';

/** A widget package whose definitions are valid. */
export interface WidgetPackage {
  root: string;
  packageJson: PackageJson;
  version: string;
  configFile: string;
  widgets: LoadedWidget[];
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

/** Reads `package.json` and `widget.config.ts` in `root`. */
export async function loadWidgetPackage(root: string): Promise<WidgetPackage> {
  const packageJson = await readPackageJson(root);
  if (!packageJson) {
    throw new UpmadeWidgetBuildError([`There is no package.json in ${root}. Run this in the folder of your widget.`]);
  }
  const { name, version } = packageJson;
  if (!version) {
    throw new UpmadeWidgetBuildError(['package.json needs a "version".']);
  }
  const { file, widgets } = await inProduction(() =>
    loadWidgetConfig(root, { official: name?.startsWith('@upmade/') ?? false }),
  );
  return { root, packageJson, version, configFile: file, widgets };
}

/** Where the files of a widget are, relative to a folder that all widgets of the package share. */
export const getWidgetFolder = ({ widgets }: WidgetPackage, { definition }: LoadedWidget): string =>
  widgets.length > 1 ? `${definition.id}/` : '';

/** What goes into `dist`, by path, and what works but should be looked at. Writes nothing. */
export function bundlePackage(
  widgetPackage: WidgetPackage,
): Promise<{ files: Map<string, string>; warnings: string[] }> {
  const { root, packageJson, version, configFile, widgets } = widgetPackage;
  return inProduction(async () => {
    const declarations = createDeclarations(root, configFile);
    const warnings = checkPackageJson(packageJson);

    const definitions: string[] = [];
    const sources = new Set<string>();
    const files = new Map<string, string>();
    for (const widget of widgets) {
      const generated = await generateWidget(widget, { root, folder: getWidgetFolder(widgetPackage, widget), version });
      definitions.push(generated.definition);
      generated.files.forEach((content, file) => files.set(file, content));
      generated.sources.forEach(source => sources.add(source));
      warnings.push(...generated.warnings);
    }

    const licenses = await collectLicenses(sources, root);
    warnings.push(...licenses.warnings);
    return {
      files: new Map([
        ['index.js', `import { defineWidget } from '@upmade/widget';\n\n${definitions.join('\n\n')}\n`],
        ...declarations,
        ...files,
        ...(licenses.text ? [['THIRD_PARTY_LICENSES.txt', licenses.text] as const] : []),
      ]),
      warnings: [...new Set(warnings)],
    };
  });
}
