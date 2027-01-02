import { sortByOrder } from '@upmade/widget/client';
import './styles.css';
import type { WidgetTypes } from './types';
import { addItems, widget } from './widget';

const main = document.body.appendChild(document.createElement('main'));
main.innerHTML = `
  <input class="title" aria-label="Title">
  <ul></ul>
  <input class="new" aria-label="New task" placeholder="Add a task" maxlength="500">`;
const list = main.querySelector('ul')!;
const rows = new Map<string, HTMLLIElement>();

function createRow(id: string) {
  const row = document.createElement('li');
  row.innerHTML = `
    <label><input type="checkbox"><span></span></label>
    <button type="button" aria-label="Delete">&times;</button>`;
  const checkbox = row.querySelector('input')!;
  checkbox.addEventListener('change', () => {
    widget.data.update({ items: { [id]: { done: checkbox.checked } } });
  });
  row.querySelector('button')!.addEventListener('click', () => {
    widget.data.update({ items: { [id]: null } });
  });
  rows.set(id, row);
  return row;
}

function render({ items }: WidgetTypes['data']) {
  for (const [id, row] of rows) {
    if (!items[id]) {
      row.remove();
      rows.delete(id);
    }
  }
  sortByOrder(items).forEach(([id, { text, done }], index) => {
    const row = rows.get(id) ?? createRow(id);
    row.querySelector('span')!.textContent = text;
    row.querySelector('input')!.checked = done;
    // Moving an element takes its focus away, so only those at the wrong place move.
    if (list.children[index] !== row) {
      list.insertBefore(row, list.children[index] ?? null);
    }
  });
}

main.querySelector<HTMLInputElement>('.new')!.addEventListener('keydown', event => {
  const input = event.currentTarget as HTMLInputElement;
  // With an input method, Enter also confirms a word. All browsers give it the code 229 then.
  if (event.key === 'Enter' && event.keyCode !== 229 && input.value.trim()) {
    widget.data.update(addItems(widget.data.get(), [input.value.trim()]));
    input.value = '';
  }
});

widget.bindText(main.querySelector<HTMLInputElement>('.title')!, ['title']);
widget.data.subscribe(({ data }) => render(data));
render(widget.data.get());
widget.ready();
