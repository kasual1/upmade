import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { UpmadeWidgetDefinition } from '@upmade/widget';
import { bundlePackage, getWidgetFolder, loadWidgetPackage } from '../build/widget-package.js';
import { UpmadeWidgetBuildError } from '../errors.js';
import { ICONS } from './icons.js';
import { checkSchema, findObjectLists, type Report } from './schema.js';

/** In characters. Agents choose actions by their descriptions. */
const SHORT_DESCRIPTION = 20;
/** In characters, about 5,000 tokens. */
const LARGE_GUIDE = 20_000;

export interface CheckedWidget {
  id: string;
  /** In bytes, as in `dist`. Unknown if it can't be built. */
  code?: number;
  resources?: number;
  /** In characters: what agents read before they use the widget. */
  guide: number;
}

/** Checks a widget package as thoroughly as possible. Writes nothing. Rejects if its definitions can't be read. */
export async function checkWidget(root: string): Promise<Report & { widgets: CheckedWidget[] }> {
  const widgetPackage = await loadWidgetPackage(root);
  const bundled = await bundlePackage(widgetPackage).catch(error => {
    if (error instanceof UpmadeWidgetBuildError) {
      return error;
    }
    throw error;
  });

  const report: Report = { problems: [], warnings: [], hints: [] };
  const widgets: CheckedWidget[] = [];
  for (const widget of widgetPackage.widgets) {
    const { definition } = widget;
    const folder = getWidgetFolder(widgetPackage, widget);
    const own: Report = { problems: [], warnings: [], hints: [] };
    checkDefinition(definition, own);
    await checkSamples(root, `samples/${folder}`, definition.data.version, own);
    const guide = getGuideSize(definition);
    if (guide > LARGE_GUIDE) {
      own.warnings.push(
        `Agents read ${guide.toLocaleString('en')} characters before they use the widget, which is slow and expensive. Shorten the schemas, descriptions and examples to less than ${LARGE_GUIDE.toLocaleString('en')}.`,
      );
    }
    const label = widgetPackage.widgets.length > 1 ? `${definition.id}: ` : '';
    for (const kind of ['problems', 'warnings', 'hints'] as const) {
      report[kind].push(...own[kind].map(sentence => label + sentence));
    }
    widgets.push({
      id: definition.id,
      guide,
      ...('files' in bundled && {
        code: getSize(bundled.files, `${folder}content.js`),
        resources: getSize(bundled.files, `${folder}resources/`),
      }),
    });
  }
  report.problems.push(...('problems' in bundled ? bundled.problems : []));
  report.warnings.push(...('warnings' in bundled ? bundled.warnings : []));
  return { ...report, widgets };
}

/** In bytes, of all files whose path starts with `prefix`. */
function getSize(files: Map<string, string>, prefix: string): number {
  return [...files]
    .filter(([file]) => file.startsWith(prefix))
    .reduce((size, [, content]) => size + Buffer.byteLength(content), 0);
}

/** Checks the icon and all schemas of a widget, and the values that have to match them. */
export function checkDefinition({ icon, data, actions, permissions }: UpmadeWidgetDefinition, report: Report): void {
  if (icon !== undefined && !icon.startsWith('data:') && !ICONS.has(icon)) {
    report.warnings.push(
      `icon is "${icon}", but there is no built-in icon with this name, so people see the default one. See https://upmade.io/docs/react/api-reference/icons/ for the names.`,
    );
  }

  const checkData = checkSchema(data.schema, 'data.schema', report);
  if (checkData) {
    report.problems.push(...checkData(data.initial, 'data.initial'));
    const lists = findObjectLists(data.schema, 'data.schema');
    if (lists.length) {
      report.hints.push(
        `${lists.join(', ')} ${lists.length > 1 ? 'are lists' : 'is a list'} of objects. If two people change the same list at once, one of them loses their change. Objects with ids keep both, see "Data" in the readme of @upmade/widget.`,
      );
    }
  }

  for (const [name, { description, inputSchema, outputSchema, examples = [] }] of Object.entries(actions ?? {})) {
    const path = `actions.${name}`;
    if (description.trim().length < SHORT_DESCRIPTION) {
      report.warnings.push(
        `${path}.description is very short. Agents choose actions by it, so say what the action does and returns.`,
      );
    }
    const checkInput = checkSchema(inputSchema, `${path}.inputSchema`, report);
    examples.forEach((example, index) =>
      report.problems.push(...(checkInput?.(example, `${path}.examples[${index}]`) ?? [])),
    );
    if (outputSchema) {
      checkSchema(outputSchema, `${path}.outputSchema`, report);
    }
  }

  for (const [name, { inputSchema, outputSchema }] of Object.entries(permissions?.services ?? {})) {
    for (const [keyword, schema] of Object.entries({ inputSchema, outputSchema })) {
      if (schema) {
        checkSchema(schema, `permissions.services.${name}.${keyword}`, report);
      }
    }
  }
}

/** Looks for an example of the data of each older version: `samples/v1.json`, `samples/v2.json`, ... */
async function checkSamples(root: string, folder: string, version: number, report: Report): Promise<void> {
  const missing: string[] = [];
  for (let older = 1; older < version; older++) {
    const file = `${folder}v${older}.json`;
    let text: string;
    try {
      text = await readFile(path.join(root, file), 'utf8');
    } catch {
      missing.push(file);
      continue;
    }
    try {
      JSON.parse(text);
    } catch (error) {
      report.problems.push(`${file} is not valid JSON. ${(error as Error).message}`);
    }
  }
  if (missing.length) {
    report.hints.push(
      `${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} missing. Keep an example of the data of each older version there and convert it in a test.`,
    );
  }
}

/** What the board tells agents about a widget. */
function getGuideSize({ agents, actions, data, exports }: UpmadeWidgetDefinition): number {
  const guide = {
    instructions: agents?.instructions,
    actions,
    dataFormat: agents?.data === 'none' ? undefined : data.schema,
    exports,
  };
  return JSON.stringify(guide).length;
}
