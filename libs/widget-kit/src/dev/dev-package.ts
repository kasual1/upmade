import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { SourceMap } from 'node:module';
import path from 'node:path';
import { bundle, type Bundle } from '../build/bundle.js';
import { getResourceFiles, isScript, toManifest } from '../build/generate.js';
import type { LoadedWidget } from '../build/load-config.js';
import { getWidgetFolder, loadWidgetPackage, type WidgetPackage } from '../build/widget-package.js';
import { checkDefinition } from '../check/check-widget.js';
import type { Report } from '../check/schema.js';
import { UpmadeWidgetBuildError } from '../errors.js';
import { getScriptUrl, type DevContent, type DevSource, type DevState, type DevWidget } from './protocol.js';

const OPTIONS_FILES = ['widget.dev.ts', 'widget.dev.js', 'widget.dev.mjs'];
/** Editors write several files at once, and some write a file in two steps. */
const SETTLE_TIME = 30;
const SAMPLE = /^v(\d+)\.json$/;
/** A position in a widget's bundled code. */
const BUNDLED_POSITION = /(upmade-widget:\/\/[^\s()]+?):(\d+):(\d+)/;

const toProblems = (error: unknown): readonly string[] =>
  error instanceof UpmadeWidgetBuildError ? error.problems : [(error as Error).stack ?? String(error)];

/** What the page runs of one widget: the last code that could be bundled. */
interface RunningWidget {
  state: DevWidget;
  widget: LoadedWidget;
  content: Bundle;
}

/** Bundles of source files. They are made on demand and again after one of their files has changed. */
class Bundles {
  private readonly bundles = new Map<string, Promise<Bundle>>();

  constructor(private readonly root: string) {}

  /** A bundle that failed isn't kept, because the change that repairs it can be anywhere. */
  get(file: string, widget?: LoadedWidget): Promise<Bundle> {
    const known = this.bundles.get(file);
    if (known) {
      return known;
    }
    const created = (widget ? getResourceFiles(widget) : Promise.resolve(new Map<string, string>())).then(resources =>
      bundle(file, { root: this.root, resources, keepExports: file !== widget?.entry, isDevelopment: true }),
    );
    this.bundles.set(file, created);
    created.catch(() => this.bundles.delete(file));
    return created;
  }

  /** Forgets the bundles that depend on these files and returns what they were made of. */
  async drop(changed: ReadonlySet<string>): Promise<Set<string>> {
    const dropped = new Set<string>();
    for (const [file, created] of this.bundles) {
      const { dependencies } = await created.catch(() => ({ dependencies: changed }));
      if ([...changed].some(changedFile => dependencies.has(changedFile))) {
        this.bundles.delete(file);
        dropped.add(file);
      }
    }
    return dropped;
  }

  async getDependencies(): Promise<Set<string>> {
    const bundles = await Promise.allSettled(this.bundles.values());
    return new Set(bundles.flatMap(result => (result.status === 'fulfilled' ? [...result.value.dependencies] : [])));
  }
}

/** The widgets of a package while their author works on them. */
export class DevPackage {
  private readonly bundles: Bundles;
  private readonly running = new Map<string, RunningWidget>();
  private readonly changed = new Set<string>();
  private widgetPackage: WidgetPackage | null = null;
  private isConfigOutdated = true;
  private reports = new Map<string, Report>();
  private options: Bundle | null = null;
  private optionsRevision = 0;
  private problems: string[] = [];
  private update: Promise<void> | null = null;

  constructor(
    private readonly root: string,
    /** Called after every update, also if nothing is different. */
    private readonly onUpdate: (state: DevState) => void,
  ) {
    this.bundles = new Bundles(root);
  }

  get state(): DevState {
    return {
      root: this.root,
      name: this.widgetPackage?.packageJson.name ?? path.basename(this.root),
      widgets: (this.widgetPackage?.widgets ?? []).flatMap(({ definition }) => this.running.get(definition.id)?.state ?? []),
      problems: this.problems,
      options: this.options ? this.optionsRevision : 0,
    };
  }

  /** Reads the package, or what a changed file has to do with. Doesn't reject: problems are part of the state. */
  refresh(...changed: string[]): Promise<void> {
    changed.forEach(file => this.changed.add(file));
    this.update ??= this.run();
    return this.update;
  }

  getContent(id: string): DevContent | null {
    const running = this.running.get(id);
    return running ? { script: toDevScript(running.content, getScriptUrl(id)), css: running.content.css } : null;
  }

  /** A resource of a widget as its code gets it. Rejects with an `UpmadeWidgetBuildError` if it can't be bundled. */
  async getResource(id: string, name: string): Promise<string | Buffer | null> {
    const widget = this.running.get(id)?.widget;
    const file = widget?.resources.find(resource => resource.name === name)?.file;
    if (!widget || !file) {
      return null;
    }
    return isScript(file)
      ? toDevScript(await this.bundles.get(file, widget), getScriptUrl(id, name))
      : await readFile(file);
  }

  /** The bundled `widget.dev.ts`. */
  getOptions(): string {
    return this.options ? toDevScript(this.options, 'upmade-widget://widget.dev.js') : '';
  }

  /** Turns the positions in a stack trace into those of the original files. */
  async locate(id: string, stack: string): Promise<DevSource> {
    const running = this.running.get(id);
    if (!running) {
      return { lines: [] };
    }
    const bundled = new Map([[getScriptUrl(id), Promise.resolve(running.content)]]);
    for (const { name, file } of running.widget.resources) {
      if (isScript(file)) {
        bundled.set(getScriptUrl(id, name), this.bundles.get(file, running.widget));
      }
    }
    const lines: DevSource['lines'] = [];
    for (const line of stack.split('\n')) {
      const [position, url, row, column] = BUNDLED_POSITION.exec(line) ?? [];
      const map = url && (await bundled.get(url))?.map;
      if (!map) {
        continue;
      }
      const origin = new SourceMap(JSON.parse(map.toString())).findOrigin(Number(row), Number(column));
      if ('fileName' in origin) {
        const file = `${origin.fileName}:${origin.lineNumber}:${origin.columnNumber}`;
        lines.push({ text: line.trim().replace(position!, file), file: path.resolve(this.root, file) });
      }
    }
    return { lines };
  }

  /** The files outside of `root` that the widgets are made of, such as other packages of the same repository. */
  async getOutsideFiles(): Promise<string[]> {
    const files = [...(await this.bundles.getDependencies()), ...(this.widgetPackage?.configDependencies ?? [])];
    return files.filter(
      file => path.isAbsolute(file) && !file.startsWith(this.root + path.sep) && !file.includes('/node_modules/'),
    );
  }

  private async run(): Promise<void> {
    try {
      do {
        await new Promise(resolve => setTimeout(resolve, SETTLE_TIME));
        const changed = new Set(this.changed);
        this.changed.clear();
        await this.apply(changed);
        this.onUpdate(this.state);
      } while (this.changed.size);
    } finally {
      this.update = null;
    }
  }

  private async apply(changed: ReadonlySet<string>): Promise<void> {
    this.problems = [];
    await this.loadConfig(changed);
    const dropped = await this.bundles.drop(changed);
    if (this.widgetPackage) {
      await Promise.all(this.widgetPackage.widgets.map(widget => this.loadWidget(widget, changed, dropped)));
      await this.loadOptions();
    }
  }

  private async loadConfig(changed: ReadonlySet<string>): Promise<void> {
    const { configFile, configDependencies = [] } = this.widgetPackage ?? {};
    const sources = [path.join(this.root, 'package.json'), configFile, ...configDependencies];
    this.isConfigOutdated ||= sources.some(file => file !== undefined && changed.has(file));
    if (!this.isConfigOutdated) {
      return;
    }
    try {
      this.widgetPackage = await loadWidgetPackage(this.root, 'development');
      this.isConfigOutdated = false;
    } catch (error) {
      this.problems.push(...toProblems(error));
      return;
    }
    this.reports = new Map();
    for (const { definition } of this.widgetPackage.widgets) {
      const report: Report = { problems: [], warnings: [], hints: [] };
      checkDefinition(definition, report);
      this.reports.set(definition.id, report);
    }
    const ids = [...this.reports.keys()];
    [...this.running.keys()].filter(id => !ids.includes(id)).forEach(id => this.running.delete(id));
  }

  private async loadWidget(
    widget: LoadedWidget,
    changed: ReadonlySet<string>,
    dropped: ReadonlySet<string>,
  ): Promise<void> {
    const { definition, entry, resources } = widget;
    const { id } = definition;
    let content: Bundle;
    try {
      content = await this.bundles.get(entry, widget);
    } catch (error) {
      this.problems.push(...toProblems(error));
      return;
    }
    const previous = this.running.get(id);
    const manifest = toManifest(definition, this.widgetPackage!.version);
    const isSame =
      previous?.content === content &&
      JSON.stringify(previous.state.manifest) === JSON.stringify(manifest) &&
      JSON.stringify(previous.widget.resources) === JSON.stringify(resources) &&
      !resources.some(({ file }) => changed.has(file) || dropped.has(file));
    const { problems, warnings } = this.reports.get(id)!;
    const revision = previous?.state.revision ?? 0;
    this.running.set(id, {
      widget,
      content,
      state: {
        id,
        revision: isSame ? revision : revision + 1,
        manifest,
        resources: resources.map(({ name }) => name),
        samples: await this.readSamples(widget),
        problems,
        warnings: [...warnings, ...content.warnings],
      },
    });
  }

  private async readSamples(widget: LoadedWidget): Promise<Record<string, object>> {
    const folder = path.join(this.root, 'samples', getWidgetFolder(this.widgetPackage!, widget));
    const samples: Record<string, object> = {};
    for (const name of await readdir(folder).catch(() => [])) {
      const version = SAMPLE.exec(name)?.[1];
      if (version) {
        try {
          samples[version] = JSON.parse(await readFile(path.join(folder, name), 'utf8')) as object;
        } catch (error) {
          this.problems.push(
            `${path.relative(this.root, path.join(folder, name))} is not valid JSON. ${(error as Error).message}`,
          );
        }
      }
    }
    return samples;
  }

  private async loadOptions(): Promise<void> {
    const file = OPTIONS_FILES.map(name => path.join(this.root, name)).find(candidate => existsSync(candidate));
    try {
      const options = file ? await this.bundles.get(file) : null;
      if (options !== this.options) {
        this.options = options;
        this.optionsRevision++;
      }
    } catch (error) {
      this.problems.push(...toProblems(error));
    }
  }
}

/** The code with the name and the source map for stack traces and the browser's tools. */
function toDevScript({ script, map }: Bundle, url: string): string {
  const encoded = Buffer.from(map?.toString() ?? '').toString('base64');
  return `${script}\n//# sourceURL=${url}\n//# sourceMappingURL=data:application/json;base64,${encoded}\n`;
}
