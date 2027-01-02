import { checkSchema, findObjectLists, type Report } from './schema.js';

const check = (schema: object) => {
  const report: Report = { problems: [], warnings: [], hints: [] };
  const checkValue = checkSchema(schema, 'schema', report);
  return { ...report, checkValue };
};
/** Checks a value with a schema that has to be fine. */
const checkValue = (schema: object, value: unknown) => {
  const result = check(schema);
  expect(result).toMatchObject({ problems: [], warnings: [] });
  return result.checkValue!(value, 'value');
};

describe('the keywords of a schema', () => {
  it('can be all of 2020-12', () => {
    const { problems, warnings } = check({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $comment: 'x',
      $defs: { text: { $anchor: 'text', type: 'string', pattern: '^a', format: 'email', minLength: 1, maxLength: 2 } },
      title: 'x',
      description: 'x',
      type: ['object', 'null'],
      properties: {
        list: {
          type: 'array',
          prefixItems: [{ const: null }, true],
          items: { $ref: '#/$defs/text' },
          contains: { enum: [1, null] },
          minContains: 0,
          maxContains: 2,
          minItems: 0,
          maxItems: 1000,
          uniqueItems: true,
          unevaluatedItems: false,
        },
        number: { multipleOf: 0.5, minimum: -1, exclusiveMinimum: -2, maximum: 1, exclusiveMaximum: 2, default: 0 },
      },
      patternProperties: { '^\\p{L}$': { type: 'integer', examples: [1], deprecated: true, readOnly: true } },
      additionalProperties: { allOf: [{ not: false }], anyOf: [true], oneOf: [{}] },
      propertyNames: { maxLength: 3 },
      required: ['list'],
      dependentRequired: { a: ['b'] },
      dependentSchemas: { a: { if: {}, then: {}, else: {} } },
      unevaluatedProperties: false,
      minProperties: 1,
      maxProperties: 3,
      'x-own': 1,
    });
    expect({ problems, warnings }).toEqual({ problems: [], warnings: [] });
  });

  it('are reported if they have no effect on a board', () => {
    const { warnings, problems } = check({
      type: 'object',
      definitions: {},
      properties: { a: { type: 'string', nullable: true, maxlength: 3, format: 'colour' } },
    });
    expect(problems).toEqual([]);
    expect(warnings).toEqual([
      'schema.definitions is not part of JSON Schema 2020-12. Use "$defs".',
      'schema.properties.a.nullable is not part of JSON Schema 2020-12. Use a list such as ["string", "null"] in "type".',
      'schema.properties.a.maxlength is not a keyword of JSON Schema 2020-12, so it has no effect.',
      'schema.properties.a.format is "colour", which is unknown, so it has no effect.',
    ]);
  });

  it('can refer to themselves for the values inside', () => {
    const { checkValue, problems } = check({
      $ref: '#/$defs/folder',
      $defs: { folder: { type: 'object', properties: { folders: { items: { $ref: '#/$defs/folder' } } } } },
    });
    expect(problems).toEqual([]);
    expect(checkValue!({ folders: [{ folders: [] }] }, 'data')).toEqual([]);
    expect(checkValue!({ folders: [{ folders: [1] }] }, 'data')).not.toEqual([]);
  });

  it.each([undefined, 5000])('warn about long lists of unique items (maxItems: %s)', maxItems => {
    expect(check({ type: 'array', uniqueItems: true, ...(maxItems && { maxItems }) }).warnings).toEqual([
      'schema.uniqueItems is slow for long lists. Add a "maxItems" of at most 1000, or use an object with ids in place of the list.',
    ]);
  });

  it.each([
    [{ $schema: 'http://json-schema.org/draft-07/schema#' }, /^schema\.\$schema must be "https:.*2020-12\/schema"\./],
    [{ type: 'text' }, /^schema\.type must be one or several of array, boolean/],
    [{ type: [] }, /^schema\.type must be/],
    [{ properties: { a: 'string' } }, /^schema\.properties\.a must be a schema\.$/],
    [{ properties: [] }, /^schema\.properties must be an object with schemas\.$/],
    [{ items: [{}] }, /^schema\.items must be a schema\. Use "prefixItems" for a list of schemas\.$/],
    [{ anyOf: [] }, /^schema\.anyOf must be a list of schemas\.$/],
    [{ oneOf: [{}, 1] }, /^schema\.oneOf\[1\] must be a schema\.$/],
    [{ required: ['a', 'a'] }, /^schema\.required must be a list of different names\.$/],
    [{ dependentRequired: { a: 'b' } }, /^schema\.dependentRequired must be an object with lists of names\.$/],
    [{ maxLength: -1 }, /^schema\.maxLength must be a whole number from 0\.$/],
    [{ multipleOf: 0 }, /^schema\.multipleOf must be a number above 0\.$/],
    [{ uniqueItems: 'yes' }, /^schema\.uniqueItems must be true or false\.$/],
    [{ enum: 'a' }, /^schema\.enum must be a list\.$/],
    [
      { items: { pattern: '(' } },
      /^schema\.items has an invalid pattern\. Invalid regular expression: \/\(\/u?: .*\.$/,
    ],
    [{ patternProperties: { '\\-': {} } }, /^schema has an invalid pattern\./],
    [
      { $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } } },
      /^schema has the reference "#\/\$defs\/[ab]", which leads back to itself\.$/,
    ],
    [
      { $defs: { a: { allOf: [{ type: 'object' }, { $ref: '#/$defs/a' }] } } },
      /^schema has the reference "#\/\$defs\/a", which leads back to itself\.$/,
    ],
    [{ anyOf: [{ type: 'string' }, { not: { $ref: '#' } }] }, /^schema has the reference "#", which leads back/],
    [
      { if: { $ref: '#/$defs/a' }, $defs: { a: { dependentSchemas: { b: { $ref: '#' } } } } },
      /^schema has the reference "#(\/\$defs\/a)?", which leads back to itself\.$/,
    ],
    [{ $defs: { a: { $id: 'https://a.test' }, b: { $id: 'https://a.test' } } }, /^schema can't be used\. Duplicate/],
  ])('must be valid: %j', (schema, problem) => {
    const { problems, checkValue } = check(schema);
    expect(problems[0]).toMatch(problem);
    expect(checkValue).toBeNull();
  });
});

describe('a value', () => {
  const schema = {
    type: 'object',
    required: ['items'],
    additionalProperties: false,
    properties: { items: { type: 'object', additionalProperties: { $ref: '#/$defs/node' } } },
    $defs: {
      node: {
        oneOf: [
          { type: 'object', properties: { kind: { const: 'a' }, text: { type: 'string' } } },
          { type: 'object', properties: { kind: { const: 'b' }, child: { $ref: '#/$defs/node' } } },
        ],
      },
    },
  };

  it('fits', () => {
    expect(checkValue(schema, { items: { x: { kind: 'b', child: { kind: 'a', text: '' } } } })).toEqual([]);
  });

  it('is reported with the place and the reason', () => {
    expect(checkValue(schema, {})).toEqual([
      `value doesn't match its schema. Instance does not have required property "items".`,
    ]);
    expect(checkValue(schema, { items: {}, other: 1 })).toEqual([
      `value doesn't match its schema. Property "other" does not match additional properties schema.`,
    ]);
    expect(checkValue(schema, { items: { 'a b/c': { kind: 'a', text: 1 } } })).toEqual([
      `value/items/a b~1c/text doesn't match its schema. Instance type "number" is invalid. Expected "string".`,
      `value/items/a b~1c/kind doesn't match its schema. Instance does not match "b".`,
    ]);
  });

  it('with many mistakes is reported once', () => {
    const mistakes = checkValue({ type: 'array', items: { type: 'string' } }, [1, 2, 3, 4, 5]);
    expect(mistakes).toHaveLength(4);
    expect(mistakes[3]).toBe('value has 2 more mistakes like these.');
  });
});

it('finds lists of objects, also behind references', () => {
  const schema = {
    type: 'object',
    properties: {
      points: { type: 'array', items: { type: 'number' } },
      'a/b': { type: 'array', items: { $ref: '#/$defs/task' } },
      blocks: { type: 'array', items: { oneOf: [{ type: 'string' }, { $ref: '#/$defs/task' }] } },
    },
    additionalProperties: { type: 'array', items: { type: ['object', 'string'] } },
    $defs: { task: { type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } } },
  };
  expect(findObjectLists(schema, 'schema')).toEqual([
    'schema.properties.a~1b',
    'schema.properties.blocks',
    'schema.additionalProperties',
  ]);
});
