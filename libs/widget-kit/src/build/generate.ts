import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { UPMADE_WIDGET_LIMITS } from '@upmade/widget';
import { UpmadeWidgetBuildError } from '../errors.js';
import { bundle } from './bundle.js';
import type { LoadedWidget } from './load-config.js';

const SCRIPT = /\.[cm]?[jt]sx?$/;
/** In characters. Ten widgets of this size on a board already load 10 MB. */
const LARGE = 1_000_000;

export interface GeneratedWidget {
  /** The statement for dist/index.js that exports the definition. */
  definition: string;
  /** The files it loads, by path below `dist`. */
  files: Map<string, string>;
  /** What the files were made of. */
  sources: Set<string>;
  warnings: string[];
}

const toMegabytes = (size: number) => `${(size / 1_000_000).toFixed(1)} MB`;

/** A module that exports a file as bytes. */
const toBytesModule = (content: Buffer) => `const text = atob(${JSON.stringify(content.toString('base64'))});
const bytes = new Uint8Array(text.length);
for (let i = 0; i < text.length; i++) {
  bytes[i] = text.charCodeAt(i);
}
export default bytes;
`;

/** Bundles one widget. `folder` is where its files go, relative to `dist`. */
export async function generateWidget(
  { definition, exportNames, entry, resources }: LoadedWidget,
  { root, folder, version }: { root: string; folder: string; version: string },
): Promise<GeneratedWidget> {
  const files = new Map<string, string>();
  const sources = new Set<string>();
  const warnings: string[] = [];
  const loaders: string[] = [];

  const resourceFiles = new Map<string, string>();
  for (const { name, file } of resources) {
    if (!SCRIPT.test(file)) {
      resourceFiles.set(await realpath(file), name);
    }
  }

  const content = await bundle(entry, { root, resources: resourceFiles });
  const { script, css } = content;
  files.set(
    `${folder}content.js`,
    `${css && `export const css = ${JSON.stringify(css)};\n`}export const script = ${JSON.stringify(script)};\n`,
  );
  content.files.forEach(file => sources.add(file));
  warnings.push(...content.warnings);
  if (script.length + css.length > LARGE) {
    warnings.push(
      `${definition.id} has ${toMegabytes(script.length + css.length)} of code, and every copy on a board loads it. Move what it doesn't need at the start to "resources".`,
    );
  }

  for (const { name, file } of resources) {
    const source = path.relative(root, file);
    const outputPath = `${folder}resources/${name}.js`;
    if (SCRIPT.test(file)) {
      const resource = await bundle(file, { root, resources: resourceFiles, keepExports: true });
      if (resource.css) {
        throw new UpmadeWidgetBuildError([
          `${source} imports styles, but a resource can't bring any. Import them in ${path.relative(root, entry)}.`,
        ]);
      }
      files.set(outputPath, `export default ${JSON.stringify(resource.script)};\n`);
      resource.files.forEach(part => sources.add(part));
      warnings.push(...resource.warnings);
    } else {
      const bytes = await readFile(file);
      if (bytes.length > UPMADE_WIDGET_LIMITS.file) {
        throw new UpmadeWidgetBuildError([
          `${source} has ${toMegabytes(bytes.length)}. At most ${toMegabytes(UPMADE_WIDGET_LIMITS.file)} are allowed.`,
        ]);
      }
      files.set(outputPath, toBytesModule(bytes));
      sources.add(file);
    }
    loaders.push(
      `    ${JSON.stringify(name)}: () => import(${JSON.stringify(`./${outputPath}`)}).then(module => module.default),`,
    );
  }

  const {
    entry: _entry,
    resources: _resources,
    content: _content,
    apiVersion,
    version: _version,
    ...data
  } = definition as LoadedWidget['definition'] & { entry: string };
  const json = JSON.stringify({ apiVersion, version, ...data }, null, 2).slice(0, -2);
  const call = [
    `/* @__PURE__ */ defineWidget(${json},`,
    `  content: () => import(${JSON.stringify(`./${folder}content.js`)}),`,
    ...(loaders.length ? ['  resources: {', ...loaders, '  },'] : []),
    '});',
  ].join('\n');
  const [name, ...aliases] = exportNames.toSorted((a, b) => Number(a === 'default') - Number(b === 'default'));
  return {
    definition: [
      name === 'default' ? `export default ${call}` : `export const ${name} = ${call}`,
      ...aliases.map(alias => `export { ${name} as ${alias} };`),
    ].join('\n'),
    files,
    sources,
    warnings,
  };
}
