import { defineWidget } from '@upmade/widget';
import type { WidgetTypes } from './src/types';

export type { WidgetTypes };

export const {{exportName}} = defineWidget<WidgetTypes>({
  // Boards store the id. Never change it once somebody uses the widget.
  id: '{{id}}',
  title: '{{title}}',
  description: 'A list of tasks to tick off.',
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
      examples: [{ texts: ['Buy milk', 'Call Anna'] }],
    },
  },
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
  agents: {
    instructions: 'Use add_items for new tasks. To tick a task off, set its "done" to true. To delete it, set it to null.',
  },
});
