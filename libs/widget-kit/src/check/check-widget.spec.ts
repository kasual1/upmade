import { existsSync } from 'node:fs';
import path from 'node:path';
import { defaultIcons } from '@upmade/core';
import { buildWidget } from '../build/build-widget.js';
import { config, createChecklist, createPackage, definition, removePackages } from '../test-utils/package.js';
import { checkWidget } from './check-widget.js';
import { ICONS } from './icons.js';

/** Changes the whole definition, with code. */
const configWith = (data: string, rest = '') => config(change(data, rest));
const change = (data: string, rest = '') => `...({ data: { ${data} }, ${rest} } as object)`;

afterEach(removePackages);

describe('checkWidget', () => {
  it('finds nothing wrong with the checklist and writes nothing', async () => {
    const root = await createChecklist();
    const { widgets, ...report } = await checkWidget(root);
    expect(report).toEqual({ problems: [], warnings: [], hints: [] });
    expect(existsSync(path.join(root, 'dist'))).toBe(false);
    const { files } = await buildWidget({ root });
    expect(widgets).toEqual([
      { id: 'acme.checklist', guide: expect.any(Number), code: expect.any(Number), resources: 0 },
    ]);
    // The build adds a comment at the top.
    expect(files.find(file => file.path === 'content.js')!.size - widgets[0]!.code!).toBe(27);
  });

  it('rejects like the build if the definitions are wrong', async () => {
    const root = await createPackage({ 'widget.config.ts': 'export const a = 1;' });
    await expect(checkWidget(root)).rejects.toThrow('a: This is not a widget.');
  });

  it('reports values that do not match their schema', async () => {
    const root = await createPackage({
      'widget.config.ts': configWith(
        `version: 1, schema: { type: 'object', properties: { text: { type: 'string' } } }, initial: { text: 1 }`,
        `actions: {
          go: {
            description: 'Goes there and returns nothing.',
            inputSchema: { type: 'object', required: ['to'] },
            examples: [{ to: 'a' }, {}],
          },
        }`,
      ),
    });
    expect((await checkWidget(root)).problems).toEqual([
      `data.initial/text doesn't match its schema. Instance type "number" is invalid. Expected "string".`,
      `actions.go.examples[1] doesn't match its schema. Instance does not have required property "to".`,
    ]);
  });

  it('looks at all schemas and at what the build finds', async () => {
    const root = await createPackage({
      'widget.config.ts': configWith(
        `version: 1, schema: { type: 'object', own: 1 }, initial: {}`,
        `actions: { go: { description: 'Goes.', inputSchema: { type: 'object', own: 1 }, outputSchema: { own: 1 } } },
        permissions: { services: { rates: { reason: 'Rates.', inputSchema: { own: 1 }, outputSchema: { type: 'nope' } } } }`,
      ),
      'src/main.ts': `import a from 'https://acme.com/a.js'; console.log(a);`,
    });
    const { problems, warnings, widgets } = await checkWidget(root);
    expect(warnings.map(warning => warning.split(' ')[0])).toEqual([
      'data.schema.own',
      'actions.go.description',
      'actions.go.inputSchema.own',
      'actions.go.outputSchema.own',
      'permissions.services.rates.inputSchema.own',
    ]);
    expect(problems).toEqual([
      expect.stringMatching(/^permissions\.services\.rates\.outputSchema\.type must be/),
      expect.stringMatching(/^src\/main\.ts imports "https:\/\/acme\.com\/a\.js"\./),
    ]);
    expect(widgets).toEqual([{ id: 'acme.test', guide: expect.any(Number) }]);
  });

  it('knows the built-in icons', async () => {
    expect([...ICONS].sort()).toEqual(Object.keys(defaultIcons).sort());
    const check = async (icon: string) =>
      (await checkWidget(await createPackage({ 'widget.config.ts': config(`icon: '${icon}'`) }))).warnings;
    expect(await check('kanban')).toEqual([expect.stringMatching(/^icon is "kanban", but there is no built-in icon /)]);
    expect(await check('check')).toEqual([]);
    expect(await check('data:image/svg+xml,<svg/>')).toEqual([]);
  });

  it('hints at lists of objects in the data, which people overwrite for each other', async () => {
    const list = `{ type: 'array', items: { type: 'object' } }`;
    const root = await createPackage({
      'widget.config.ts': configWith(
        `version: 1, schema: { type: 'object', properties: { tasks: ${list} } }, initial: { tasks: [] }`,
        `actions: {
          go: { description: 'Goes there and returns nothing.', inputSchema: { type: 'object', properties: { a: ${list} } }, outputSchema: ${list} },
        }`,
      ),
    });
    expect(await checkWidget(root)).toMatchObject({
      problems: [],
      warnings: [],
      hints: [expect.stringMatching(/^data\.schema\.properties\.tasks is a list of objects\. /)],
    });
  });

  it('warns about a long guide for agents, unless they do not get the data', async () => {
    const data = `version: 1, schema: { type: 'object', description: 'x'.repeat(20_000) }, initial: {}`;
    const readable = await createPackage({ 'widget.config.ts': configWith(data) });
    expect((await checkWidget(readable)).warnings).toEqual([
      expect.stringMatching(/^Agents read 20,\d{3} characters before they use the widget, .* less than 20,000\.$/),
    ]);
    const hidden = await createPackage({ 'widget.config.ts': configWith(data, `agents: { data: 'none' }`) });
    expect((await checkWidget(hidden)).warnings).toEqual([]);
  });

  it('asks for an example of older data', async () => {
    const data = `version: 4, schema: { type: 'object' }, initial: {}`;
    const files = (ids: string[]) => ({
      'widget.config.ts': `import { defineWidget } from '@upmade/widget';
${ids.map(id => `export const ${id} = ${definition(`acme.${id}`, change(data))};`).join('\n')}`,
    });
    const root = await createPackage({ ...files(['one']), 'samples/v1.json': '{ "a": 1 }', 'samples/v3.json': '{' });
    const { problems, hints } = await checkWidget(root);
    expect(hints).toEqual([
      'samples/v2.json is missing. Keep an example of the data of each older version there and convert it in a test.',
    ]);
    expect(problems).toEqual([expect.stringMatching(/^samples\/v3\.json is not valid JSON\. /)]);

    const several = await createPackage({ ...files(['one', 'two']), 'samples/acme.one/v1.json': '{}' });
    expect((await checkWidget(several)).hints).toEqual([
      expect.stringMatching(/^acme\.one: samples\/acme\.one\/v2\.json, samples\/acme\.one\/v3\.json are missing\. /),
      expect.stringMatching(/^acme\.two: samples\/acme\.two\/v1\.json, /),
    ]);
  });
});
