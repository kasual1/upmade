import { createInput } from './actions-panel.js';

it.each([
  [{ type: 'object' }, {}],
  [
    {
      type: 'object',
      required: ['text', 'count', 'kind', 'list', 'flag', 'any', 'size'],
      properties: {
        text: { type: 'string' },
        count: { type: 'integer', minimum: 3 },
        kind: { enum: ['a', 'b'] },
        list: { type: 'array' },
        flag: { type: ['boolean', 'null'] },
        size: { type: 'number', default: 5 },
        optional: { type: 'string' },
      },
    },
    { text: '', count: 3, kind: 'a', list: [], flag: false, any: null, size: 5 },
  ],
])('creates an input to start with for %j', (schema, input) => {
  expect(createInput(schema)).toEqual(input);
});
