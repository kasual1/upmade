import { Validator } from '@cfworker/json-schema';
import { JsonSchemaHelper } from './json-schema.helper';
import { JsonHelper, type JsonObject, type JsonValue } from './json.helper';
import type { UpmadeJsonSchema } from '../interfaces/widget.interface';

const messages = (schema: UpmadeJsonSchema, value: JsonValue, root?: string) =>
  JsonSchemaHelper.validate(schema, value, root).map(error => error.message);

/** The messages for the change that these patches make. */
const changeMessages = (schema: UpmadeJsonSchema, before: JsonObject, ...patches: JsonObject[]) =>
  JsonSchemaHelper.validateChange(schema, before, patches.reduce(JsonHelper.applyPatch, before), patches).map(
    error => error.message,
  );

const documentSchema = {
  type: 'object',
  required: ['format', 'elements'],
  additionalProperties: false,
  properties: {
    format: {
      type: 'object',
      required: ['size'],
      additionalProperties: false,
      properties: { size: { enum: ['A4', 'A5'] }, margin: { type: 'number', minimum: 0 } },
    },
    elements: {
      type: 'object',
      maxProperties: 4,
      propertyNames: { pattern: '^e\\d+$' },
      additionalProperties: { $ref: '#/$defs/element' },
    },
  },
  $defs: {
    element: {
      oneOf: [
        {
          type: 'object',
          required: ['kind', 'x', 'text'],
          additionalProperties: false,
          properties: { kind: { const: 'text' }, x: { type: 'number' }, text: { type: 'string' }, size: { type: 'integer' } },
        },
        { $ref: '#/$defs/image' },
      ],
    },
    image: {
      type: 'object',
      required: ['kind', 'x', 'image'],
      properties: {
        kind: { const: 'image' },
        x: { type: 'number' },
        image: { type: 'object', required: ['$asset'], properties: { $asset: { type: 'string' } } },
      },
    },
  },
} satisfies UpmadeJsonSchema;

const emptyDocument: JsonObject = { format: { size: 'A4' }, elements: {} };
const textDocument: JsonObject = { format: { size: 'A4' }, elements: { e1: { kind: 'text', x: 1, text: 'a' } } };

describe('JsonSchemaHelper', () => {
  describe('validate', () => {
    it('returns nothing for a valid value', () => {
      expect(messages(documentSchema, textDocument)).toEqual([]);
      expect(messages({}, [1, null, 'x'])).toEqual([]);
    });

    it('names the value, also in lists and with unusual keys', () => {
      const schema = {
        type: 'object',
        properties: { texts: { type: 'array', items: { type: 'string' } } },
        additionalProperties: { type: 'number' },
      };

      expect(JsonSchemaHelper.validate(schema, { texts: ['a', 'b', 'c', 4] }, 'input')).toEqual([
        { message: '"input.texts[3]" must be a string.', path: '/texts/3' },
      ]);
      expect(JsonSchemaHelper.validate(schema, { 'a/b ~%': 'x' })).toEqual([
        { message: '"data["a/b ~%"]" must be a number.', path: '/a~1b ~0%' },
      ]);
      expect(messages(schema, { '2:1': 'x', 'ä#': 'y', '\ud800': 'z' })).toHaveLength(3);
      expect(messages(schema, 5, 'input')).toEqual(['"input" must be an object.']);
      expect(messages(schema, 5)).toEqual(['"data" must be an object.']);
    });

    it.each<[UpmadeJsonSchema, JsonValue, string]>([
      [{ type: ['string', 'null', 'integer'] }, 1.5, 'must be a string, null or a whole number'],
      [{ type: 'boolean' }, 1, 'must be true or false'],
      [{ const: 'a' }, 'b', 'must be "a"'],
      [{ enum: ['a', 2] }, 'b', 'must be one of "a", 2'],
      [{ enum: [{ a: 1 }] }, {}, 'must be {"a":1}'],
      [{ minimum: 1 }, 0, 'must be at least 1'],
      [{ maximum: 1 }, 2, 'must be at most 1'],
      [{ exclusiveMinimum: 1 }, 1, 'must be greater than 1'],
      [{ exclusiveMaximum: 1 }, 1, 'must be less than 1'],
      [{ multipleOf: 0.1 }, 0.25, 'must be a multiple of 0.1'],
      [{ minLength: 1 }, '', 'must not be empty'],
      [{ minLength: 2 }, 'a', 'must have at least 2 characters'],
      [{ maxLength: 1 }, 'ab', 'must have at most 1 character'],
      [{ pattern: '^a$' }, 'b', 'must match the pattern ^a$'],
      [{ format: 'date' }, 'b', 'must have the format "date"'],
      [{ minItems: 1 }, [], 'must have at least 1 item'],
      [{ maxItems: 1 }, [1, 2], 'must have at most 1 item'],
      [{ uniqueItems: true }, [1, 1], 'must not contain the same item twice'],
      [{ contains: { type: 'string' } }, [1, 2], 'must have at least 1 item of the required form'],
      [{ contains: { type: 'string' }, minContains: 2 }, [1, 'a'], 'must have at least 2 items of the required form'],
      [{ contains: { type: 'string' }, maxContains: 1 }, ['a', 'b'], 'must have at most 1 item of the given form'],
      [{ minProperties: 1 }, {}, 'must have at least 1 entry'],
      [{ maxProperties: 1 }, { a: 1, b: 1 }, 'must have at most 1 entry'],
      [{ not: { type: 'string' } }, 'a', 'has a form that is not allowed'],
      [{ oneOf: [{ type: 'number' }, { type: 'integer' }] }, 1, 'matches more than one of the allowed forms'],
      [{ anyOf: [{ type: 'string' }, { type: ['number', 'null'] }] }, [], 'must be a string, a number or null'],
      [{ anyOf: [{ type: 'string', minLength: 2 }, { type: 'number' }] }, 'a', 'must have at least 2 characters'],
      [{ anyOf: [{ const: 'a' }, { enum: ['b', 'c'] }] }, 'd', 'must be one of "a", "b", "c"'],
      [{ anyOf: [{ minLength: 5 }, { pattern: '^a' }] }, 'b', 'does not match any of the allowed forms'],
      [{ allOf: [{ minLength: 2 }, { pattern: 'a' }] }, 'a', 'must have at least 2 characters'],
      [{ if: { minLength: 1 }, then: { pattern: '^a' } }, 'b', 'must match the pattern ^a'],
    ])('explains %j', (schema, value, reason) => {
      expect(messages(schema, value)).toEqual([`"data" ${reason}.`]);
    });

    it('names a missing key, an unknown key and a wrong name', () => {
      expect(messages(documentSchema, { elements: {} })).toEqual(['"format" is required.']);
      expect(messages(documentSchema, { ...emptyDocument, other: 1 })).toEqual(['"other" is not allowed.']);
      expect(messages(documentSchema, { ...emptyDocument, elements: { a: { kind: 'text', x: 1, text: '' } } })).toEqual([
        '"elements.a" is not an allowed name: it must match the pattern ^e\\d+$.',
      ]);
      expect(messages({ dependentRequired: { a: ['b', 'c'] } }, { a: 1, c: 1 })).toEqual(['"b" is required next to "a".']);
    });

    it('reports only the branch of oneOf that the shared key selects', () => {
      const inDocument = (element: JsonObject) => messages(documentSchema, { ...emptyDocument, elements: { e1: element } });

      expect(inDocument({ kind: 'text', x: '1', text: 'a', image: 1 })).toEqual([
        '"elements.e1.x" must be a number.',
        '"elements.e1.image" is not allowed.',
      ]);
      expect(inDocument({ kind: 'image', x: 1, image: {} })).toEqual(['"elements.e1.image.$asset" is required.']);
      expect(inDocument({ x: 1, text: 'a' })).toEqual(['"elements.e1.kind" is required.']);
      expect(inDocument({ kind: 'circle', x: 1 })).toEqual(['"elements.e1.kind" must be one of "text", "image".']);
      expect(messages(documentSchema, { ...emptyDocument, elements: { e1: 'a' } })).toEqual(['"elements.e1" must be an object.']);
    });

    it('finds the shared key in parts included with allOf, and nested oneOf', () => {
      const shape = (kind: string, extra: UpmadeJsonSchema) => ({
        allOf: [{ properties: { kind: { const: kind } }, required: ['kind'] }, extra],
      });
      const schema = {
        anyOf: [
          shape('circle', { properties: { r: { type: 'number' } } }),
          shape('path', {
            properties: {
              fill: {
                oneOf: [
                  { type: 'object', properties: { type: { enum: ['solid', 'none'] }, color: { type: 'string' } } },
                  { type: 'object', properties: { type: { const: 'image' }, url: { type: 'string' } } },
                ],
              },
            },
          }),
        ],
      };

      expect(messages(schema, { kind: 'circle', r: 'a' })).toEqual(['"r" must be a number.']);
      expect(messages(schema, { kind: 'path', fill: { type: 'solid', color: 1 } })).toEqual(['"fill.color" must be a string.']);
    });

    it('does not blame described keys when unevaluatedProperties follows another problem', () => {
      const schema = {
        allOf: [{ properties: { a: { type: 'string' }, b: { type: 'string' } } }],
        properties: { c: { type: 'string' } },
        unevaluatedProperties: false,
      };

      expect(messages(schema, { a: 1, b: 'b', c: 'c' })).toEqual(['"a" must be a string.']);
      expect(messages(schema, { a: 'a', d: 'd' })).toEqual(['"d" is not allowed.']);
    });

    it('returns at most 10 errors, each of limited length', () => {
      const schema = { additionalProperties: { enum: Array.from({ length: 1000 }, (_, i) => `value ${i}`) } };
      const value = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${i}`.repeat(200), 1]));

      const result = messages(schema, value);
      expect(result).toHaveLength(10);
      result.forEach(message => expect(message.length).toBeLessThan(1_200));
    });

    it('cuts a long list of allowed values between two of them and says how many are missing', () => {
      const values = Array.from({ length: 100 }, (_, i) => `avery-${5100 + i}`);
      const [message] = messages({ properties: { preset: { enum: values } } }, { preset: 'avery-1' });

      expect(message).toBe(`"preset" must be one of ${values.slice(0, 71).map(value => `"${value}"`).join(', ')} and 29 more.`);
      expect(messages({ enum: values.slice(0, 71) }, 'avery-1')[0]).toMatch(/"avery-5170"\.$/);
      expect(messages({ const: 'x'.repeat(300) }, 'x')[0]).toBe(`"data" must be "${'x'.repeat(199)}….`);
    });

    it('copes with very many errors', () => {
      const list = new Array(150_000).fill(1);

      expect(messages({ items: { type: 'string' } }, list)[0]).toBe('"data[0]" must be a string.');
    });

    it('accepts frozen schemas and leaves them unchanged', () => {
      const schema = Object.freeze({
        $defs: Object.freeze({ n: Object.freeze({ type: 'number' }) }),
        items: Object.freeze({ $ref: '#/$defs/n' }),
      });

      expect(messages(schema, ['a'])).toEqual(['"data[0]" must be a number.']);
      expect(Reflect.ownKeys(schema.items)).toEqual(['$ref']);
    });

    it('treats schemas that name another draft as 2020-12', () => {
      const schema = {
        $schema: 'http://json-schema.org/draft-07/schema#',
        definitions: { n: { type: 'number' } },
        properties: { a: { $ref: '#/definitions/n', minimum: 3 } },
      };

      expect(messages(schema, { a: 1 })).toEqual(['"a" must be at least 3.']);
    });

    it('throws for a broken schema, whatever the value', () => {
      expect(() => messages({ properties: { a: { $ref: '#/$defs/missing' } } }, {})).toThrow('refers to "#/$defs/missing"');
      expect(() => messages({ $defs: { a: { $ref: '#/$defs/a' } } }, {})).toThrow('leads back to itself');
      expect(() => messages({ properties: { a: { pattern: '(' } } }, {})).toThrow('pattern "("');
      expect(() => messages({ patternProperties: { '[': {} } }, {})).toThrow('pattern "["');
    });
  });

  describe('validateChange', () => {
    it('checks the result and not only the patch', () => {
      const change = { elements: { e1: { x: 5 } } };

      expect(changeMessages(documentSchema, textDocument, change)).toEqual([]);
      // The element was deleted in the meantime.
      expect(changeMessages(documentSchema, emptyDocument, change)).toEqual(['"elements.e1.kind" is required.']);
      expect(changeMessages(documentSchema, textDocument, { format: { size: null } })).toEqual(['"format.size" is required.']);
      expect(changeMessages(documentSchema, textDocument, { elements: { e1: null } }, change)).toEqual([
        '"elements.e1.kind" is required.',
      ]);
    });

    it('accepts a change that leaves old errors in place', () => {
      const broken: JsonObject = { format: { size: 'A0', old: 1 }, elements: { e1: { kind: 'text', x: 'left' }, a: 1 } };

      expect(changeMessages(documentSchema, broken, { format: { margin: 2 } })).toEqual([]);
      expect(changeMessages(documentSchema, broken, { elements: { e1: { text: 'a' } } })).toEqual([]);
      expect(changeMessages(documentSchema, broken, { elements: { e1: { size: 1.5 } } })).toEqual([
        '"elements.e1.size" must be a whole number.',
      ]);
      // Repairing one error can uncover another, which was there before.
      const unknownKind = { ...emptyDocument, elements: { e1: { kind: 'x', x: 'left', text: '' } } };
      expect(changeMessages(documentSchema, unknownKind, { elements: { e1: { kind: 'text' } } })).toEqual([]);
    });

    it('looks only at what the patches touch', () => {
      const cells = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`c${i}`, { v: i }]));
      const visited = new Set<string>();
      const observed = new Proxy(cells, {
        get: (target, key) => {
          visited.add(String(key));
          return Reflect.get(target, key);
        },
      });
      const schema = {
        properties: { cells: { maxProperties: 2000, additionalProperties: { properties: { v: { type: 'number' } } } } },
      };
      const after = { cells: new Proxy({ ...cells, c5: { v: 'x' } }, { get: Reflect.get }) };

      const errors = JsonSchemaHelper.validateChange(schema, { cells: observed }, after, [{ cells: { c5: { v: 'x' } } }]);
      expect(errors).toEqual([{ message: '"cells.c5.v" must be a number.', path: '/cells/c5/v' }]);
      expect([...visited]).toEqual(['c5']);
    });

    /**
     * Random schemas, values and patches. `allOf` makes the helper check the value as a whole, so both ways have to
     * find the same errors.
     */
    it('finds the same errors as a check of the whole value', () => {
      let rejected = 0;
      let repaired = 0;
      for (let seed = 1; seed <= 600; seed++) {
        const random = createRandom(seed);
        const schema = randomSchema(random);
        const whole = { allOf: [schema], $defs: schema.$defs };
        const validator = new Validator(JSON.parse(JSON.stringify(schema)), '2020-12', false);
        let data = randomObject(random, false);

        for (let step = 0; step < 6; step++) {
          const patches = Array.from({ length: random() < 0.8 ? 1 : 2 }, () => randomObject(random, true));
          const after = patches.reduce(JsonHelper.applyPatch, data);
          const errors = sorted(JsonSchemaHelper.validateChange(schema, data, after, patches));
          const wasValid = validator.validate(data).valid;
          const isValid = validator.validate(after).valid;
          try {
            const expected = sorted(JsonSchemaHelper.validateChange(whole, data, after, patches));
            expect(errors.length).toBe(expected.length);
            // Of more than 10 errors, each way may return others.
            if (errors.length < 10) {
              expect(errors).toEqual(expected);
            }
            expect(JsonSchemaHelper.validate(schema, after).length > 0).toBe(!isValid);
            if (wasValid) {
              expect(errors.length > 0).toBe(!isValid);
            }
            if (isValid) {
              expect(errors).toEqual([]);
            }
          } catch (error) {
            throw new Error(`Seed ${seed}: ${JSON.stringify({ schema, data, patches })}\n${(error as Error).message}`);
          }
          if (errors.length > 0) {
            rejected++;
          }
          if (isValid && !wasValid) {
            repaired++;
          }
          if (errors.length === 0 || random() < 0.3) {
            data = after;
          }
        }
      }
      expect(rejected).toBeGreaterThan(500);
      expect(repaired).toBeGreaterThan(20);
    });
  });
});

const KEYS = ['a', 'b', 'kind', 'x/y', 'contains'];

function sorted(errors: { message: string; path: string }[]): string[] {
  return errors.map(({ message, path }) => `${path} ${message}`).sort();
}

function randomObject(random: () => number, isPatch: boolean, depth = 0): JsonObject {
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const entries = Array.from({ length: Math.floor(random() * 4) }, (): [string, JsonValue] => {
    const kind = random();
    if (kind < 0.4 && depth < 3) {
      return [pick(KEYS), randomObject(random, isPatch, depth + 1)];
    }
    return [pick(KEYS), isPatch && kind < 0.6 ? null : pick<JsonValue>([0, 1, 2.5, 't', 'i', '', true, [], [1, 't', 1], [{ a: 1 }]])];
  });
  return Object.fromEntries(entries);
}

function randomSchema(random: () => number): { [keyword: string]: unknown; $defs: { [name: string]: unknown } } {
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const maybe = (chance: number, keyword: string, value: () => unknown) => (random() < chance ? { [keyword]: value() } : {});
  const leaf = () =>
    pick<() => unknown>([
      () => ({ type: pick(['string', 'number', 'integer', 'boolean', ['string', 'number']]) }),
      () => ({ enum: ['t', 1, 0] }),
      () => ({ const: pick(['t', 'i']) }),
      () => ({ minimum: 1, maxLength: 0 }),
      () => ({ type: 'array', items: { type: 'number' }, uniqueItems: true }),
      () => ({ contains: { type: 'string' }, minContains: 2 }),
      () => ({ items: { type: 'object', required: ['b'] } }),
      () => random() < 0.5,
    ])();
  const list = (depth: number) => Array.from({ length: 2 }, () => node(depth + 1));
  const branch = (kind: string, depth: number) => ({
    properties: { kind: { const: kind }, a: node(depth + 1) },
    required: ['kind'],
    ...maybe(0.5, 'type', () => 'object'),
    ...maybe(0.3, 'additionalProperties', () => false),
  });
  const node = (depth: number): unknown => {
    if (depth > 3 || random() < 0.25) {
      return leaf();
    }
    if (random() < 0.15) {
      return { $ref: pick(['#/$defs/one', '#/$defs/two']), ...maybe(0.3, 'description', () => 'text') };
    }
    return {
      ...maybe(0.5, 'type', () => 'object'),
      ...maybe(0.7, 'properties', () => Object.fromEntries(KEYS.slice(0, 1 + random() * 5).map(key => [key, node(depth + 1)]))),
      ...maybe(0.25, 'patternProperties', () => ({ [pick(['^a', 'n', 'x/'])]: node(depth + 1) })),
      ...maybe(0.35, 'additionalProperties', () => pick([false, leaf()])),
      ...maybe(0.25, 'required', () => [pick(KEYS), 'a']),
      ...maybe(0.15, 'minProperties', () => 1),
      ...maybe(0.15, 'maxProperties', () => 2),
      ...maybe(0.15, 'propertyNames', () => pick<unknown>([{ maxLength: 4 }, { enum: ['a', 'kind'] }, { not: { const: 'b' } }])),
      ...maybe(0.1, 'dependentRequired', () => ({ a: ['b'] })),
      ...maybe(0.1, 'oneOf', () => pick([[branch('t', depth), branch('i', depth)], list(depth)])),
      ...maybe(0.08, 'anyOf', () => list(depth)),
      ...maybe(0.08, 'allOf', () => list(depth)),
      ...maybe(0.05, 'not', () => node(depth + 1)),
      ...maybe(0.06, 'if', () => node(depth + 1)),
      ...maybe(0.06, 'then', () => node(depth + 1)),
      ...maybe(0.1, 'unevaluatedProperties', () => pick([false, { type: 'number' }])),
    };
  };
  const inner = () => ({ type: 'object', properties: { a: leaf(), b: { $ref: '#/$defs/one' } } });
  return { ...(node(0) as object), $defs: { one: leaf(), two: inner() } };
}

function createRandom(seed: number): () => number {
  let state = seed * 104729;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) | 0;
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}
