import { connect, newId, sortByOrder, type UpmadeWidgetClient } from '@upmade/widget/client';
import type { WidgetTypes } from './types';

type Data = WidgetTypes['data'];

/** The change that adds tasks at the end of the list. */
export function addItems({ items }: Data, texts: string[]) {
  const last = Math.max(0, ...Object.values(items).map(item => item.order));
  return {
    items: Object.fromEntries(texts.map((text, i) => [newId(), { text, done: false, order: last + i + 1 }])),
  };
}

/**
 * The connection to the board, with the actions and exports of widget.config.ts. It has its type written out, because
 * TypeScript can't find it if an action or export uses `widget` itself, e.g. to load a resource.
 */
export const widget: UpmadeWidgetClient<WidgetTypes> = await connect<WidgetTypes>({
  actions: {
    add_items({ texts }, { data }) {
      data.update(addItems(data.get(), texts));
      return { added: texts.length };
    },
  },
  exports: {
    txt: ({ data }) => {
      const lines = sortByOrder(data.items).map(([, { text, done }]) => `[${done ? 'x' : ' '}] ${text}`);
      return new Blob([[data.title, ...lines].join('\n')]);
    },
  },
});

/** Tells agents what the widget shows. */
function summarize({ items }: Data) {
  const tasks = Object.values(items);
  widget.setSummary(`${tasks.filter(task => task.done).length} of ${tasks.length} tasks done`);
}
widget.data.subscribe(({ data }) => summarize(data));
summarize(widget.data.get());
