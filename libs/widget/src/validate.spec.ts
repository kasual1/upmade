import { defineWidget } from './define-widget';
import { checklistConfig } from './test-utils/checklist';
import { validateWidgetConfig } from './validate';

const { entry: _entry, resources: _resources, ...rest } = checklistConfig;

/** The checklist with the value at a dotted path replaced. */
const changed = (path: string, value: unknown): unknown => {
  const config: any = {
    ...structuredClone({ ...checklistConfig, permissions: undefined }),
    permissions: { network: [{ host: 'api.acme.com', reason: 'Loads rates.' }], services: {} },
    agents: {},
  };
  const keys = path.split('.');
  const parent = keys.slice(0, -1).reduce((object, key) => object[key], config);
  parent[keys.at(-1)!] = value;
  return config;
};
const schema = (properties: object) => ({ type: 'object', properties });

describe('validateWidgetConfig', () => {
  it('accepts a complete config', () => {
    expect(validateWidgetConfig(checklistConfig)).toEqual([]);
    expect(validateWidgetConfig(defineWidget(checklistConfig))).toEqual([]);
  });

  it('accepts a built definition', () => {
    const built = {
      ...rest,
      version: '1.0.0',
      content: async () => ({ script: '' }),
      resources: { pdf: async () => '' },
    };
    expect(validateWidgetConfig(defineWidget(built as never))).toEqual([]);
    expect(validateWidgetConfig({ ...built, version: '', content: {}, resources: { pdf: './pdf.ts' } })).toEqual([
      'content must be a function that loads the code.',
      'version must be a text.',
      'resources.pdf must be a function that loads the file.',
    ]);
  });

  it.each([[null], ['acme.checklist'], [[checklistConfig]]])('refuses %p', config => {
    expect(validateWidgetConfig(config)).toEqual(['The widget must be an object.']);
  });

  it('reserves "upmade." for the official packages', () => {
    const config = changed('id', 'upmade.document');
    expect(validateWidgetConfig(config)).toEqual(['id must not start with "upmade.".']);
    expect(validateWidgetConfig(config, { official: true })).toEqual([]);
  });

  it('reports all problems at once', () => {
    expect(validateWidgetConfig({}).map(problem => problem.split(' ')[0])).toEqual([
      'id',
      'title',
      'description',
      'size',
      'entry',
      'data',
    ]);
  });

  const invalidId = 'id must be lowercase and have a dot, such as "acme.checklist".';
  const invalidResource =
    'resources.pdf must be a relative path, such as "./src/pdf.ts", or a file in an npm package, such as "library/engine.wasm".';
  it.each([
    ['id', 'checklist', invalidId],
    ['id', 'Acme.checklist', invalidId],
    ['id', 'acme.1list', invalidId],
    ['id', `acme.${'x'.repeat(60)}`, 'id must have at most 64 characters.'],
    ['title', '', 'title must be a text.'],
    ['title', { de: 'Liste' }, 'title needs an English text in "en".'],
    ['title', { en: 'List', german: 'Liste' }, 'title.german is not a locale such as "de" or "de-AT".'],
    ['title', 'x'.repeat(61), 'title has 61 characters. At most 60 are allowed.'],
    ['description', { en: 'x', de: 'x'.repeat(201) }, 'description.de has 201 characters. At most 200 are allowed.'],
    ['icon', 'https://acme.com/icon.svg', 'icon must be a "data:image/" URL or the name of a built-in icon.'],
    ['icon', '<svg></svg>', 'icon must be a "data:image/" URL or the name of a built-in icon.'],
    ['size.width', 0, 'size.width must be a positive number.'],
    ['size.height', '400', 'size.height must be a positive number.'],
    ['size.minWidth', 400, 'size.minWidth is larger than size.width.'],
    ['entry', '/src/main.ts', 'entry must be a relative path, such as "./src/main.ts".'],
    ['entry', 'https://acme.com/main.js', 'entry must be a relative path, such as "./src/main.ts".'],
    ['resources', { '../x': './x.ts' }, 'resources.../x must have a name that matches ^[a-zA-Z0-9][a-zA-Z0-9._-]*$.'],
    ['resources', { pdf: 1 }, invalidResource],
    ['resources', { pdf: '/src/pdf.ts' }, invalidResource],
    ['resources', { pdf: 'https://acme.com/pdf.js' }, invalidResource],
    ['data.version', 1.5, 'data.version must be a whole number from 1.'],
    ['data.version', 0, 'data.version must be a whole number from 1.'],
    ['data.schema', undefined, 'data.schema must be a JSON Schema.'],
    ['data.schema', { type: 'array' }, 'data.schema must have "type": "object".'],
    [
      'data.schema',
      { type: 'object', pattern: /x/ },
      'data.schema must be JSON: "/pattern" must be JSON, not a RegExp.',
    ],
    [
      'data.initial',
      { title: null },
      'data.initial is not valid: "/title" must not be null. Leave the key out instead.',
    ],
    [
      'data.initial',
      JSON.parse('{"__proto__":{}}'),
      'data.initial is not valid: The value must not have the key "__proto__".',
    ],
    ['data.initial', undefined, 'data.initial is not valid: The value must be JSON, not undefined.'],
    [
      'actions',
      { 'add-items': checklistConfig.actions!.add_items },
      'actions.add-items must have a name that matches ^[a-z][a-z0-9_]*$.',
    ],
    ['actions', { add: true }, 'actions.add must be an object.'],
    ['actions.count.description', '', 'actions.count.description must be a text.'],
    [
      'actions.count.description',
      'x'.repeat(1001),
      'actions.count.description has 1001 characters. At most 1000 are allowed.',
    ],
    ['actions.count.inputSchema', {}, 'actions.count.inputSchema must have "type": "object".'],
    ['actions.count.timeoutMs', 300_001, 'actions.count.timeoutMs must be a whole number from 1 to 300000.'],
    ['actions.count.examples', [{}, 'x'], 'actions.count.examples[1] is not valid: The value must be an object.'],
    ['exports.txt.extension', '.txt', 'exports.txt.extension must be lowercase without a leading dot, such as "csv".'],
    ['exports.txt.mimeType', 'text', 'exports.txt.mimeType must be a type such as "text/csv".'],
    ['agents.instructions', 'x'.repeat(4001), 'agents.instructions has 4001 characters. At most 4000 are allowed.'],
    ['agents.data', 'all', 'agents.data must be "write", "read" or "none".'],
    ['permissions.network.0.reason', '', 'permissions.network[0].reason must be a text.'],
    [
      'permissions.services',
      { Translate: { reason: 'x' } },
      'permissions.services.Translate must have a name that matches ^[a-z][a-z0-9-]*$.',
    ],
    ['permissions.services', { translate: {} }, 'permissions.services.translate.reason must be a text.'],
  ])('%s: %j', (path, value, problem) => {
    expect(validateWidgetConfig(changed(path, value))).toEqual([problem]);
  });

  it.each([
    'https://acme.com',
    'acme.com/path',
    '*.acme.com',
    'acme.com:99999',
    'acme.com; script-src *',
    'ACME.com',
    '-acme.com',
    '',
  ])('refuses the server "%s"', host => {
    expect(validateWidgetConfig(changed('permissions.network.0.host', host))).toEqual([
      'permissions.network[0].host must be a host name with an optional port, such as "api.acme.com".',
    ]);
  });

  it.each(['acme.com', 'api.acme.com:8443', 'localhost:3000', '127.0.0.1'])('accepts the server %s', host => {
    expect(validateWidgetConfig(changed('permissions.network.0.host', host))).toEqual([]);
  });

  it('accepts schemas for results that are not objects', () => {
    expect(validateWidgetConfig(changed('actions.count.outputSchema', { type: 'number' }))).toEqual([]);
  });

  describe('oneOf', () => {
    const text = { type: 'object', properties: { kind: { const: 'text' } } };
    const image = { type: 'object', properties: { kind: { const: 'image' } } };
    const problem =
      'data.schema.properties.element.oneOf needs a property with a different "const" in each of its objects, such as "kind".';

    it.each([
      ['objects with a shared constant', { oneOf: [text, image] }, []],
      ['references to them', { oneOf: [{ $ref: '#/$defs/text' }, { $ref: '#/$defs/image' }] }, []],
      ['one object and other types', { oneOf: [{ type: 'string' }, { type: 'object' }] }, []],
      ['the same constant twice', { oneOf: [text, text] }, [problem]],
      ['no constant', { oneOf: [{ type: 'object' }, text] }, [problem]],
    ])('with %s', (_name, element, problems) => {
      const dataSchema = { ...schema({ element }), $defs: { text, image } };
      expect(validateWidgetConfig(changed('data.schema', dataSchema))).toEqual(problems);
    });
  });

  it('finds references to nowhere at any depth', () => {
    const dataSchema = schema({ items: { type: 'object', additionalProperties: { $ref: '#/$defs/item' } } });
    expect(validateWidgetConfig(changed('data.schema', dataSchema))).toEqual([
      'data.schema.properties.items.additionalProperties.$ref points to "#/$defs/item", which is not in this schema.',
    ]);
  });

  it('doesn’t take a property called "oneOf" for the keyword', () => {
    expect(validateWidgetConfig(changed('data.schema', schema({ oneOf: { type: 'array' } })))).toEqual([]);
  });
});
