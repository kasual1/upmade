import { defineWidget } from '../define-widget';
import type { UpmadeWidgetConfig } from '../types';

export interface Checklist {
  data: { title: string; items: { [id: string]: { text: string; done: boolean; order: number } } };
  actions: {
    add_items: { input: { texts: string[] }; output: { added: number } };
    count: { input: {}; output: { items: number } };
  };
  exports: 'txt';
  services: { translate: { input: { text: string }; output: { text: string } } };
  resources: 'words' | 'code';
}

export const checklistConfig: UpmadeWidgetConfig<Checklist> = {
  id: 'acme.checklist',
  title: { en: 'Checklist', de: 'Checkliste' },
  description: 'A list of tasks to tick off.',
  size: { width: 320, height: 400 },
  entry: './src/main.ts',
  resources: { words: './src/words.txt', code: './src/code.ts' },
  data: {
    version: 1,
    schema: { type: 'object' },
    initial: { title: 'To do', items: { a: { text: 'Milk', done: false, order: 1 } } },
  },
  actions: {
    add_items: { description: 'Adds tasks at the end of the list.', inputSchema: { type: 'object' } },
    count: {
      description: 'Counts the tasks.',
      inputSchema: { type: 'object' },
      annotations: { readOnlyHint: true },
      timeoutMs: 1000,
    },
  },
  exports: { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } },
  permissions: { services: { translate: { reason: 'Translates tasks.' } } },
};

export const checklistWidget = defineWidget(checklistConfig);
