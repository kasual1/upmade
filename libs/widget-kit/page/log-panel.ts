import { DEV_PATHS } from '../src/dev/protocol.js';
import { h, option } from './dom.js';
import type { LogEntry, LogLevel } from './log.js';
import type { Panel, Workbench } from './workbench.js';

const FILTERS: Record<string, { label: string; levels: readonly LogLevel[] }> = {
  all: { label: 'Everything', levels: ['error', 'warning', 'console', 'message'] },
  problems: { label: 'Problems', levels: ['error', 'warning'] },
  console: { label: 'Without messages', levels: ['error', 'warning', 'console'] },
  messages: { label: 'Messages', levels: ['message'] },
};
const LEVELS: Record<LogLevel, string> = { error: 'Error', warning: 'Warning', console: 'Console', message: 'Message' };

const openInEditor = (file: string) => void fetch(`${DEV_PATHS.editor}?file=${encodeURIComponent(file)}`);

function createRow({ count, detail, level, origin, source, time, title }: LogEntry, hasOrigins: boolean): HTMLElement {
  const head = [
    h('time', {}, time.toLocaleTimeString('en-GB')),
    h('span', { className: 'visually-hidden' }, `${LEVELS[level]}: `),
    h('span', { className: 'title' }, hasOrigins && h('em', {}, `${origin} `), title),
    count > 1 && h('span', { className: 'count' }, `×${count}`),
  ];
  const links = source?.length
    ? h(
        'ul',
        { className: 'source' },
        ...source.map(({ text, file }) =>
          h('li', {}, file ? h('button', { type: 'button', onclick: () => openInEditor(file) }, text) : text),
        ),
      )
    : null;
  return detail
    ? h('details', { className: `entry ${level}`, open: level === 'error' }, h('summary', {}, ...head), h('pre', {}, detail), links)
    : h('div', { className: `entry ${level}` }, h('div', { className: 'head' }, ...head), links);
}

/** Shows what the widget and the board say, and what went wrong. */
export function createLogPanel(workbench: Workbench): Panel {
  const { log, settings } = workbench;
  let rows = new Map<LogEntry, { row: HTMLElement; revision: number }>();
  let filter = 'all';

  const list = h('div', { className: 'log', role: 'log', tabIndex: 0, 'aria-label': 'Log' });
  const select = h(
    'select',
    {
      'aria-label': 'Show',
      onchange: () => {
        filter = select.value;
        rows = new Map();
        list.replaceChildren();
        render();
      },
    },
    ...Object.entries(FILTERS).map(([id, { label }]) => option(id, label)),
  );

  function render(): void {
    const isAtEnd = list.scrollTop + list.clientHeight >= list.scrollHeight - 20 || !rows.size;
    const hasOrigins = settings.values.hasSecondBoard;
    const entries = log.entries.filter(({ level }) => FILTERS[filter]!.levels.includes(level));
    const next: typeof rows = new Map();
    entries.forEach((entry, index) => {
      const known = rows.get(entry);
      const isCurrent = known?.revision === entry.revision;
      const row = isCurrent ? known.row : createRow(entry, hasOrigins);
      if (known && !isCurrent) {
        if (row instanceof HTMLDetailsElement && known.row instanceof HTMLDetailsElement) {
          row.open = known.row.open;
        }
        known.row.replaceWith(row);
      } else if (list.children[index] !== row) {
        list.insertBefore(row, list.children[index] ?? null);
      }
      next.set(entry, { row, revision: entry.revision });
    });
    [...list.children].slice(entries.length).forEach(row => row.remove());
    rows = next;
    if (isAtEnd) {
      list.scrollTop = list.scrollHeight;
    }
  }

  return {
    id: 'log',
    label: 'Log',
    element: h(
      'div',
      { className: 'fill' },
      h('div', { className: 'row' }, select, h('button', { type: 'button', onclick: () => log.clear() }, 'Clear')),
      list,
    ),
    update() {
      log.unseen = 0;
      render();
    },
  };
}
