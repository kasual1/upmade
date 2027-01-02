import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { UPMADE_WIDGET_LIMITS } from '@upmade/widget';
import { UpmadeWidgetBuildError } from '../errors.js';
import { bundle } from './bundle.js';
import type { LoadedWidget } from './load-config.js';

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

/** Whether a file in `resources` is bundled. All others stay as they are. */
export const isScript = (file: string): boolean => /\.[cm]?[jt]sx?$/.test(file);

const toMegabytes = (size: number) => `${(size / 1_000_000).toFixed(1)} MB`;

/** A module whose `load()` returns a file as bytes. Compressed, unless that gains nothing, as for images and fonts. */
function toBytesModule(content: Buffer): string {
  const compressed = gzipSync(content, { level: 9 });
  const isCompressed = compressed.length < content.length * 0.9;
  const text = (isCompressed ? compressed : content).toString('base64');
  return `const text = atob(${JSON.stringify(text)});
const bytes = new Uint8Array(text.length);
for (let i = 0; i < text.length; i++) {
  bytes[i] = text.charCodeAt(i);
}
export const load = async () => ${
    isCompressed
      ? "new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())"
      : 'bytes'
  };
`;
}

/** What a built definition has apart from the functions that load its code. */
export function toManifest(definition: LoadedWidget['definition'], version: string): Record<string, unknown> {
  const {
    entry: _entry,
    resources: _resources,
    content: _content,
    apiVersion,
    version: _version,
    ...data
  } = definition as LoadedWidget['definition'] & { entry: string };
  return { apiVersion, version, ...data };
}

/** The files in `resources` that aren't scripts: their names by real path. */
export async function getResourceFiles({ resources }: LoadedWidget): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const { name, file } of resources) {
    if (!isScript(file)) {
      files.set(await realpath(file), name);
    }
  }
  return files;
}

/** Bundles one widget. `folder` is where its files go, relative to `dist`. */
export async function generateWidget(
  widget: LoadedWidget,
  { root, folder, version }: { root: string; folder: string; version: string },
): Promise<GeneratedWidget> {
  const { definition, exportNames, entry, resources } = widget;
  const files = new Map<string, string>();
  const sources = new Set<string>();
  const warnings: string[] = [];
  const loaders: string[] = [];

  const resourceFiles = await getResourceFiles(widget);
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
    const outputPath = `${folder}resources/${name}.js`;
    if (isScript(file)) {
      const resource = await bundle(file, { root, resources: resourceFiles, keepExports: true });
      files.set(outputPath, `export const load = async () => ${JSON.stringify(resource.script)};\n`);
      resource.files.forEach(part => sources.add(part));
      warnings.push(...resource.warnings);
    } else {
      const bytes = await readFile(file);
      if (bytes.length > UPMADE_WIDGET_LIMITS.file) {
        throw new UpmadeWidgetBuildError([
          `${path.relative(root, file)} has ${toMegabytes(bytes.length)}. At most ${toMegabytes(UPMADE_WIDGET_LIMITS.file)} are allowed.`,
        ]);
      }
      files.set(outputPath, toBytesModule(bytes));
      sources.add(file);
    }
    loaders.push(
      `    ${JSON.stringify(name)}: () => import(${JSON.stringify(`./${outputPath}`)}).then(module => module.load()),`,
    );
  }

  const json = JSON.stringify(toManifest(definition, version), null, 2).slice(0, -2);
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
