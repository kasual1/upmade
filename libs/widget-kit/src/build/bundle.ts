import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { build, createLogger, type InlineConfig, type Logger, type Plugin, type Rollup } from 'vite';
import { UpmadeWidgetBuildError } from '../errors.js';
import { describeError } from './describe-error.js';
import { findEvals } from './eval.js';
import { inlineWorkers } from './inline-workers.js';
import { resourceUrls } from './resource-urls.js';

export interface BundleOptions {
  root: string;
  /** The files in `resources` that aren't scripts: their names by real path. They are never bundled as well. */
  resources: ReadonlyMap<string, string>;
  /** Keeps the exports of the file. Used for the scripts in `resources`. */
  keepExports?: boolean;
  /** For authors while they work: readable code with a source map. */
  isDevelopment?: boolean;
}

export interface Bundle {
  /** One ES module without imports. */
  script: string;
  css: string;
  /** The files that are part of the bundle. */
  files: Set<string>;
  /** The files that decide what the bundle is: also `vite.config`, and modules without any code in it. */
  dependencies: Set<string>;
  warnings: string[];
  /** In development only. The names of the sources are relative to `root`. */
  map?: Rollup.SourceMap;
}

const STYLES = /\.(?:css|less|pcss|postcss|sass|scss|sss|styl|stylus)$/;
/**
 * A better warning follows for the first. The second is about "use client", which means nothing in a widget, the third
 * about comments in libraries.
 */
const IGNORED_LOGS = new Set<string | undefined>(['EVAL', 'MODULE_LEVEL_DIRECTIVE', 'INVALID_ANNOTATION']);
/** Something in CSS that the browser would load from the web. */
const WEB_ADDRESS = /(?:@import\s*|url\()["']?((?:https?:)?\/\/[^"')\s]+)/;

const withoutQuery = (id: string) => id.replace(/[?#].*$/, '');

/** `src/main.ts`, or `some-package/index.js` for files in node_modules. */
const toDisplayPath = (root: string, file: string) =>
  file.includes('/node_modules/') ? file.slice(file.lastIndexOf('/node_modules/') + 14) : path.relative(root, file);

/** Notes the files that end up in the bundle, and those it depends on. */
function collectFiles(files: Set<string>, dependencies: Set<string>): Plugin {
  return {
    name: 'upmade-widget:collect-files',
    configResolved(config) {
      config.configFileDependencies.forEach(file => dependencies.add(file));
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') {
          for (const [id, { renderedLength }] of Object.entries(output.modules)) {
            if (renderedLength && !id.startsWith('\0')) {
              files.add(withoutQuery(id));
            }
          }
        }
      }
      for (const file of this.getWatchFiles().map(withoutQuery)) {
        dependencies.add(file);
        if (STYLES.test(file)) {
          files.add(file);
        }
      }
    },
  };
}

function createWarningLogger(warnings: string[]): Logger {
  const logger = createLogger('silent');
  const warn = (message: string) => void warnings.push(stripVTControlCharacters(message).trim());
  return { ...logger, warn, warnOnce: warn };
}

/** Bundles a file of the widget with Vite and the author's `vite.config`, if there is one. */
export async function bundle(
  file: string,
  { root, resources, keepExports = false, isDevelopment = false }: BundleOptions,
): Promise<Bundle> {
  const files = new Set<string>();
  const dependencies = new Set<string>();
  const evals = new Set<string>();
  const warnings: string[] = [];
  const name = path.relative(root, file);
  const plugins = () => [inlineWorkers(), resourceUrls(resources), collectFiles(files, dependencies), findEvals(evals)];
  const config: InlineConfig = {
    root,
    mode: isDevelopment ? 'development' : 'production',
    customLogger: createWarningLogger(warnings),
    publicDir: false,
    plugins: plugins(),
    // Chromium refuses module workers in the sandbox of a widget.
    worker: { format: 'iife', plugins, rollupOptions: { output: { inlineDynamicImports: true } } },
    build: {
      write: false,
      lib: false,
      minify: !isDevelopment,
      sourcemap: isDevelopment && 'hidden',
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: asset => {
        files.add(withoutQuery(asset));
        return true;
      },
      rollupOptions: {
        input: file,
        preserveEntrySignatures: keepExports ? 'strict' : false,
        output: {
          format: 'es',
          inlineDynamicImports: true,
          sourcemapPathTransform: (source, map) =>
            path.relative(root, path.resolve(path.dirname(map), source)).replaceAll('\\', '/'),
        },
        onLog(level, log, next) {
          if (!IGNORED_LOGS.has(log.code)) {
            next(level, log);
          }
        },
      },
    },
  };

  let output: Rollup.RollupOutput['output'];
  try {
    output = [(await build(config)) as Rollup.RollupOutput | Rollup.RollupOutput[]].flat().at(-1)!.output;
  } catch (error) {
    throw new UpmadeWidgetBuildError([describeError(error, file, root)], { cause: error });
  }

  const [chunk, ...others] = output;
  const isStyles = (asset: Rollup.OutputAsset | Rollup.OutputChunk): asset is Rollup.OutputAsset =>
    asset.type === 'asset' && asset.names.includes('style.css');
  const styles = others.find(isStyles);
  const css = styles ? String(styles.source).trim() : '';
  const problems = [
    ...[...chunk.imports, ...chunk.dynamicImports].map(
      source => `${name} imports "${source}". A widget can't load code from elsewhere, so it has to be bundled.`,
    ),
    ...others
      // In development, Vite also writes source maps of workers, which nothing loads.
      .filter(asset => !isStyles(asset) && !asset.fileName.endsWith('.js.map'))
      .map(asset => `${name} needs the file ${asset.fileName}. A widget can't load files, so they have to be inlined.`),
    ...(keepExports && css ? [`${name} imports styles, but a resource can't bring any. Import them in "entry".`] : []),
  ];
  if (problems.length) {
    throw new UpmadeWidgetBuildError(problems);
  }
  if (evals.size) {
    const sources = [...evals].map(id => toDisplayPath(root, withoutQuery(id)));
    warnings.push(
      `${name} has code with eval() or new Function(), which fail in a widget. Check that it works without them: ${sources.join(', ')}.`,
    );
  }
  const address = WEB_ADDRESS.exec(css)?.[1];
  if (address) {
    warnings.push(
      `The styles of ${name} load ${address}, which doesn't work in a widget. Put the file into the package.`,
    );
  }
  return { script: chunk.code, css, files, dependencies, warnings, map: chunk.map ?? undefined };
}
