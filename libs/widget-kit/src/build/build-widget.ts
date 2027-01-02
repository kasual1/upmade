import path from 'node:path';
import { UpmadeWidgetBuildError } from '../errors.js';
import { writeOutput } from './output.js';
import { bundlePackage, loadWidgetPackage } from './widget-package.js';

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
  const widgetPackage = await loadWidgetPackage(root);
  const { files, warnings } = await bundlePackage(widgetPackage);
  return {
    widgets: widgetPackage.widgets.map(({ definition }) => definition.id),
    outDir,
    files: await writeOutput(outDir, files),
    warnings,
  };
}
