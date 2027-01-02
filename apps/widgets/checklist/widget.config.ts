import { defineWidget } from '@upmade/widget';
import type { Checklist } from './src/types';

export type { Checklist } from './src/types';

export const checklistWidget = defineWidget<Checklist>({
  id: 'acme.checklist',
  title: { en: 'Checklist', de: 'Checkliste' },
  description: { en: 'A list of tasks to tick off.', de: 'Eine Liste mit Aufgaben zum Abhaken.' },
  size: { width: 320, height: 400, minWidth: 220, minHeight: 200 },
  entry: './src/main.ts',

  data: {
    version: 1,
    schema: {
      type: 'object',
      required: ['title', 'items'],
      additionalProperties: false,
      properties: {
        title: { type: 'string', maxLength: 200 },
        items: {
          description: 'The tasks by id, sorted by "order".',
          type: 'object',
          additionalProperties: {
            type: 'object',
            required: ['text', 'done', 'order'],
            additionalProperties: false,
            properties: {
              text: { type: 'string', maxLength: 500 },
              done: { type: 'boolean' },
              order: { type: 'number' },
            },
          },
        },
      },
    },
    initial: { title: 'To do', items: {} },
  },

  actions: {
    add_items: {
      description: 'Adds tasks at the end of the list. Returns how many were added.',
      inputSchema: {
        type: 'object',
        required: ['texts'],
        additionalProperties: false,
        properties: {
          texts: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1, maxLength: 500 } },
        },
      },
      outputSchema: { type: 'object', required: ['added'], properties: { added: { type: 'integer' } } },
      examples: [{ texts: ['Buy milk', 'Call Anna'] }],
    },
  },
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
  agents: {
    instructions: 'Use add_items for new tasks. Tick a task off by setting its "done" to true. Delete it with null.',
    data: 'write',
  },
});
