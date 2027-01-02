import { connect, newId, sortByOrder } from '@upmade/widget/client';
import './styles.css';
import type { Checklist, Item } from './types';

type Data = Checklist['data'];

/** The patch that puts new tasks at the end of the list. */
function addItems(data: Data, texts: string[]) {
  const last = Math.max(0, ...Object.values(data.items).map(item => item.order));
  return {
    items: Object.fromEntries(texts.map((text, i) => [newId(), { text, done: false, order: last + i + 1 }])),
  };
}

const widget = await connect<Checklist>({
  actions: {
    add_items({ texts }, { data }) {
      data.update(addItems(data.get(), texts));
      return { added: texts.length };
    },
  },
  exports: {
    txt: ({ data }) =>
      new Blob([
        [data.title, ...sortByOrder(data.items).map(([, { text, done }]) => `[${done ? 'x' : ' '}] ${text}`)].join(
          '\n',
        ),
      ]),
  },
});

document.body.innerHTML = `
  <input class="title" aria-label="Title">
  <ul></ul>
  <div class="new">
    <input aria-label="New task" placeholder="Add a task" maxlength="500">
    <button type="button">Add</button>
  </div>`;
const title = document.querySelector<HTMLInputElement>('.title')!;
const list = document.querySelector('ul')!;
const newTask = document.querySelector<HTMLInputElement>('.new input')!;

interface Row {
  element: HTMLLIElement;
  show(item: Item): void;
  remove(): void;
}
const rows = new Map<string, Row>();

function createRow(id: string): Row {
  const element = document.createElement('li');
  element.innerHTML = `
    <input type="checkbox" aria-label="Done">
    <input class="text" aria-label="Task">
    <button type="button" aria-label="Delete">&times;</button>`;
  const checkbox = element.querySelector<HTMLInputElement>('[type=checkbox]')!;
  checkbox.addEventListener('change', () => {
    widget.data.update({ items: { [id]: { done: checkbox.checked } } });
  });
  element.querySelector('button')!.addEventListener('click', () => {
    widget.data.update({ items: { [id]: null } });
  });
  const unbind = widget.bindText(element.querySelector<HTMLInputElement>('.text')!, ['items', id, 'text']);
  return {
    element,
    show({ done }) {
      checkbox.checked = done;
      element.classList.toggle('done', done);
    },
    remove() {
      unbind();
      element.remove();
    },
  };
}

function render({ items }: Data) {
  for (const [id, row] of rows) {
    if (!items[id]) {
      row.remove();
      rows.delete(id);
    }
  }
  const sorted = sortByOrder(items);
  sorted.forEach(([id, item], index) => {
    const row = rows.get(id) ?? createRow(id);
    rows.set(id, row);
    row.show(item);
    // Moving an element takes its focus away, so only those at the wrong place move.
    if (list.children[index] !== row.element) {
      list.insertBefore(row.element, list.children[index] ?? null);
    }
  });
  widget.setSummary(`${sorted.filter(([, item]) => item.done).length} of ${sorted.length} tasks done`);
}

function addNewTask() {
  const text = newTask.value.trim();
  if (text) {
    widget.data.update(addItems(widget.data.get(), [text]));
    newTask.value = '';
  }
}

// No <form>: the sandbox of a widget blocks submitting one.
document.querySelector('.new button')!.addEventListener('click', addNewTask);
newTask.addEventListener('keydown', event => {
  // With an input method, Enter also confirms a word. All browsers give it the code 229 then.
  if (event.key === 'Enter' && event.keyCode !== 229) {
    addNewTask();
  }
});

widget.bindText(title, ['title']);
widget.data.subscribe(({ data }) => render(data));
render(widget.data.get());
widget.ready();
