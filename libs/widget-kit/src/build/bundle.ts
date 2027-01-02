import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { build, createLogger, type InlineConfig, type Logger, type Plugin, type Rollup } from 'vite';
import { UpmadeWidgetBuildError } from '../errors.js';
import { findEvals } from './eval.js';
import { inlineWorkers } from './inline-workers.js';
import { resourceUrls } from './resource-urls.js';

export interface BundleOptions {
  root: string;
  /** The files in `resources` that aren't scripts: their names by real path. They are never bundled as well. */
  resources: ReadonlyMap<string, string>;
  /** Keeps the exports of the file. Used for the scripts in `resources`. */
  keepExports?: boolean;
}

export interface Bundle {
  /** One minified ES module without imports. */
  script: string;
  css: string;
  /** The files that are part of the bundle. */
  files: Set<string>;
  warnings: string[];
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

/** Notes the files that end up in the bundle. */
function collectFiles(files: Set<string>): Plugin {
  return {
    name: 'upmade-widget:collect-files',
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
export async function bundle(file: string, { root, resources, keepExports = false }: BundleOptions): Promise<Bundle> {
  const files = new Set<string>();
  const evals = new Set<string>();
  const warnings: string[] = [];
  const name = path.relative(root, file);
  const plugins = () => [inlineWorkers(), resourceUrls(resources), collectFiles(files), findEvals(evals)];
  const config: InlineConfig = {
    root,
    mode: 'production',
    customLogger: createWarningLogger(warnings),
    publicDir: false,
    plugins: plugins(),
    // Chromium refuses module workers in the sandbox of a widget.
    worker: { format: 'iife', plugins, rollupOptions: { output: { inlineDynamicImports: true } } },
    build: {
      write: false,
      lib: false,
      sourcemap: false,
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: asset => {
        files.add(withoutQuery(asset));
        return true;
      },
      rollupOptions: {
        input: file,
        preserveEntrySignatures: keepExports ? 'strict' : false,
        output: { format: 'es', inlineDynamicImports: true },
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
    const message = stripVTControlCharacters((error as Error).message);
    throw new UpmadeWidgetBuildError([`${name} can't be bundled. ${message}`], { cause: error });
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
      .filter(asset => !isStyles(asset))
      .map(asset => `${name} needs the file ${asset.fileName}. A widget can't load files, so they have to be inlined.`),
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
  return { script: chunk.code, css, files, warnings };
}
