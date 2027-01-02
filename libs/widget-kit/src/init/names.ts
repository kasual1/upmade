import { validateWidgetConfig } from '@upmade/widget';
import { UpmadeWidgetBuildError } from '../errors.js';

/** What the files of a new package are filled with. */
export interface WidgetNames {
  /** Of the npm package. */
  name: string;
  id: string;
  title: string;
  /** What the package exports the widget as. */
  exportName: string;
}

const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const MAX_PACKAGE_NAME = 214;

const toPackageName = (folder: string) =>
  folder
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '');

/** `acme.checklist` for `acme-widget-checklist`, `@acme/widget-checklist`, `@acme/checklist` and `acme-checklist`. */
function toId(name: string): string {
  const words = name
    .split(/[^a-z0-9]+/)
    .filter(word => word && word !== 'widget')
    .join('-')
    .replace(/^[^a-z]+/, '');
  const [, vendor, rest] = /^([a-z0-9]+)-(?:[0-9-]+-)?([a-z].*)$/.exec(words) ?? [undefined, 'my', words];
  return `${vendor === 'upmade' && !name.startsWith('@upmade/') ? 'my' : vendor}.${rest}`;
}

const getLastPart = (id: string) => id.slice(id.lastIndexOf('.') + 1);

/** Fills in what the author didn't give. `folder` is the name of the package's folder. */
export function createNames(given: Partial<Pick<WidgetNames, 'name' | 'id' | 'title'>>, folder: string): WidgetNames {
  const name = given.name ?? toPackageName(folder);
  if (!PACKAGE_NAME.test(name) || name.length > MAX_PACKAGE_NAME) {
    throw new UpmadeWidgetBuildError([
      given.name === undefined
        ? `The folder "${folder}" gives no name for the package. Pass one with --name.`
        : `"${name}" can't be the name of an npm package.`,
    ]);
  }
  const id = given.id ?? toId(name);
  const words = getLastPart(id).replaceAll('-', ' ').trim();
  const title = given.title ?? words.charAt(0).toUpperCase() + words.slice(1);

  const problems = validateWidgetConfig(
    {
      id,
      title,
      description: 'A widget.',
      size: { width: 1, height: 1 },
      entry: './src/main.ts',
      data: { version: 1, schema: { type: 'object' }, initial: {} },
    },
    { official: name.startsWith('@upmade/') },
  );
  if (problems.length) {
    const isDerived = given.id === undefined && problems.some(problem => problem.startsWith('id '));
    throw new UpmadeWidgetBuildError(
      isDerived
        ? [`The name "${name}" gives no id for the widget. Pass one with --id, such as acme.checklist.`]
        : problems,
    );
  }
  const exportName = getLastPart(id)
    .replace(/-?widget$/, '')
    .replace(/-+([a-z0-9]?)/g, (_match, letter: string) => letter.toUpperCase());
  return { name, id, title, exportName: exportName ? `${exportName}Widget` : 'widget' };
}
