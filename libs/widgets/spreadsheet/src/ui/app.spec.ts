/** @jest-environment jsdom */
import { connectWidget, type TestWidget, type TestWidgetOptions } from '../test-widget';
import { createEngine, show } from '../test-utils';
import { SpreadsheetApp } from './app';

let current: TestWidget | undefined;

/** jsdom lays nothing out, so the grid shows as much as fits into the size that the board reports. */
async function open(options: TestWidgetOptions = {}) {
  document.body.replaceChildren();
  current = await connectWidget(options);
  const { host, widget, results, exporters } = current;
  new SpreadsheetApp(document.body, widget, results, exporters);
  await host.ready();
  field().focus();
  return host;
}

beforeAll(() => {
  Element.prototype.setPointerCapture = () => undefined;
});

afterEach(() => current?.host.dispose());

const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const field = () => document.querySelector<HTMLTextAreaElement>('.cell-field textarea')!;
const bar = () => document.querySelector<HTMLTextAreaElement>('.bar-field textarea')!;
const nameBox = () => document.querySelector<HTMLInputElement>('.name-box')!;
const isEditing = () => document.querySelector('.cell-field.is-open') !== null;
const status = () => document.querySelector('.message')!.textContent;

function cell(row: number, col: number): string | undefined {
  return document.querySelector(`[aria-rowindex="${row + 2}"] [role=gridcell][aria-colindex="${col + 2}"]`)?.textContent ?? undefined;
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  document.activeElement!.dispatchEvent(event);
  return event;
}

/** Types into the field that has the focus, as the browser does. */
function type(text: string): void {
  for (const character of text) {
    if (press(character).defaultPrevented) continue;
    const input = document.activeElement as HTMLTextAreaElement;
    input.setRangeText(character, input.selectionStart, input.selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function goTo(name: string): void {
  nameBox().focus();
  nameBox().value = name;
  press('Enter');
}

function paste(data: { [type: string]: string }): void {
  const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: (format: string) => data[format] ?? '', files: [] } });
  field().dispatchEvent(event);
}

/** What is on the board once it has answered. */
async function saved(host: TestWidget['host']): Promise<ReturnType<typeof show>> {
  await host.settled();
  return show(host.data);
}

/** Waits for the formula engine, which reads its file. */
async function compute(): Promise<void> {
  await current!.results.load();
  await frame();
  await frame();
}

describe('typing', () => {
  it('writes cells and moves on', async () => {
    const host = await open();
    type('Tea');
    press('Tab');
    type('2.5');
    press('Enter');
    await frame();
    expect(await saved(host)).toEqual({ A1: 'Tea', B1: 2.5 });
    expect([cell(0, 0), cell(0, 1), nameBox().value]).toEqual(['Tea', '2.5', 'A2']);
  });

  it('shows the same text in the formula bar', async () => {
    await open({ cells: { A1: '=1+1' } });
    expect(bar().value).toBe('=1+1');
    press('F2');
    type('0');
    expect([field().value, bar().value]).toEqual(['=1+10', '=1+10']);
    press('Escape');
    await frame();
    expect([isEditing(), bar().value]).toEqual([false, '=1+1']);
  });

  it('leaves the keys of an input method alone', async () => {
    const host = await open();
    type('か');
    for (const init of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(press('Enter', init).defaultPrevented).toBe(false);
      expect(press('Escape', init).defaultPrevented).toBe(false);
    }
    await frame();
    expect([isEditing(), field().value]).toEqual([true, 'か']);
    press('Enter');
    expect(await saved(host)).toEqual({ A1: 'か' });
    nameBox().focus();
    expect(press('Escape', { keyCode: 229 }).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(nameBox());
  });

  it('works before the formula engine has loaded', async () => {
    let finish!: () => void;
    const loaded = new Promise<void>(resolve => (finish = resolve));
    const host = await open({ cells: { A1: 1, A2: '=A1+1' }, loadEngine: () => loaded.then(() => createEngine()) });
    await frame();
    expect([cell(0, 0), cell(1, 0), status()]).toEqual(['1', '…', 'Loading formulas']);
    type('5');
    press('Enter');
    await frame();
    expect([cell(0, 0), cell(1, 0)]).toEqual(['5', '…']);
    finish();
    await compute();
    expect([cell(1, 0), status()]).toEqual(['6', '']);
    expect(await saved(host)).toMatchObject({ A1: 5 });
  });

  it('completes formulas and function names', async () => {
    const host = await open({ cells: { A1: 1, A2: 2 } });
    goTo('B1');
    type('=su');
    await frame();
    expect(document.querySelector('.suggestion')!.textContent).toBe('SUM');
    press('Tab');
    press('ArrowLeft');
    press('ArrowDown', { shiftKey: true });
    expect(field().value).toBe('=SUM(A1:A2');
    press('Enter');
    expect(await saved(host)).toMatchObject({ B1: '=SUM(A1:A2)' });
    await compute();
    expect(cell(0, 1)).toBe('3');
  });

  it('does not take a suggestion for an earlier text', async () => {
    const host = await open();
    type('=A1+A');
    await frame();
    type('2');
    press('Enter');
    expect(await saved(host)).toEqual({ A1: '=A1+A2' });
  });

  it('uses the notation of the language', async () => {
    const host = await open({ context: { locale: 'de' } });
    type('1.234,5');
    press('Enter');
    type('=SUMME(A1;0,5)');
    press('Enter');
    type('31.12.2026');
    press('Enter');
    expect(await saved(host)).toEqual({ A1: 1234.5, A2: '=SUM(A1,0.5)', A3: 46387 });
    await compute();
    expect([cell(0, 0), cell(1, 0), cell(2, 0)]).toEqual(['1234,5', '1235', '31.12.2026']);
    goTo('A2');
    await frame();
    expect(bar().value).toBe('=SUM(A1;0,5)');
  });
});

describe('with others', () => {
  const insertRow = (host: TestWidget['host'], before: number) => host.callAction('insert_rows', { before });

  it('keeps an open editor at its cell', async () => {
    const host = await open({ cells: { A1: 1, A3: 'old' } });
    goTo('A3');
    type('=A1+');
    await insertRow(host, 1);
    await frame();
    expect([isEditing(), field().value, nameBox().value]).toEqual([true, '=A2+', 'A4']);
    type('1');
    press('Enter');
    expect(await saved(host)).toEqual({ A2: 1, A4: '=A2+1' });
  });

  it('keeps the text when somebody deletes the cell', async () => {
    const host = await open({ cells: { A2: 'x' } });
    goTo('A2');
    type('my text');
    await host.callAction('delete_rows', { from: 2 });
    await frame();
    expect([isEditing(), field().value]).toEqual([true, 'my text']);
    expect(status()).toContain('deleted this cell');
    press('Enter');
    await frame();
    expect([isEditing(), await saved(host)]).toEqual([true, {}]);
    press('Escape');
    await frame();
    expect([isEditing(), status()]).toEqual([false, '']);
  });

  it('shows their changes while somebody types', async () => {
    const host = await open();
    type('dra');
    host.update({ cells: { '2:1': 'from a colleague' } });
    await frame();
    expect(cell(1, 0)).toBe('from a colleague');
    type('ft');
    press('Enter');
    expect(await saved(host)).toEqual({ A1: 'draft', A2: 'from a colleague' });
  });

  it('undoes only what the person did', async () => {
    const host = await open();
    type('mine');
    press('Enter');
    host.update({ cells: { '1:2': 'theirs' } });
    await frame();
    press('z', { ctrlKey: true });
    expect(await saved(host)).toEqual({ B1: 'theirs' });
  });
});

describe('a read-only sheet', () => {
  it('can be read but not changed', async () => {
    const host = await open({ cells: { A1: 1, A2: '=A1*2' }, context: { readOnly: true } });
    await compute();
    const before = host.data;
    press('Delete');
    press('Enter');
    press('b', { ctrlKey: true });
    paste({ 'text/plain': '7' });
    await frame();
    expect(host.data).toBe(before);
    expect([isEditing(), status(), cell(1, 0), nameBox().value]).toEqual([false, 'Read-only', '2', 'A2']);
    expect(bar().readOnly).toBe(true);
  });

  it('keeps the text of somebody who was typing', async () => {
    const host = await open();
    type('draft');
    host.setContext({ readOnly: true });
    await frame();
    press('Enter');
    await frame();
    expect([isEditing(), field().value]).toEqual([true, 'draft']);
    host.setContext({ readOnly: false });
    await frame();
    press('Enter');
    expect(await saved(host)).toEqual({ A1: 'draft' });
  });
});

describe('the clipboard', () => {
  it('pastes 5,000 cells in one step', async () => {
    const host = await open({ cells: { A1: 'before' } });
    paste({ 'text/plain': Array.from({ length: 500 }, (_, row) => Array.from({ length: 10 }, (_col, col) => row * 10 + col).join('\t')).join('\n') });
    await host.settled();
    expect(Object.keys(host.data.cells)).toHaveLength(5_000);
    expect(nameBox().value).toBe('A1:J500');
    press('z', { ctrlKey: true });
    expect(await saved(host)).toEqual({ A1: 'before' });
  });

  it('adds rows for a table that is longer than the sheet', async () => {
    const host = await open();
    await host.callAction('delete_rows', { from: 4, count: 9_997 });
    await frame();
    goTo('A3');
    paste({ 'text/plain': '1\n2\n3\n' });
    await frame();
    expect([await saved(host), nameBox().value]).toEqual([{ A3: 1, A4: 2, A5: 3 }, 'A3:A5']);
  });
});

it('leaves a cell when somebody clicks on the board', async () => {
  const host = await open();
  type('kept');
  host.setContext({ active: false });
  expect([await saved(host), isEditing()]).toEqual([{ A1: 'kept' }, false]);
});

it('opens the menu of the cell with the Menu key, but not while somebody types', async () => {
  await open({ cells: { A1: 1 } });
  const openMenu = () => document.activeElement!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

  expect(openMenu()).toBe(false);
  expect(document.activeElement!.getAttribute('role')).toBe('menuitem');
  expect(openMenu()).toBe(false);
  expect(document.querySelectorAll('[role=menu]')).toHaveLength(1);
  press('Escape');
  expect(document.activeElement).toBe(field());

  type('2');
  expect(openMenu()).toBe(true);
  expect(document.querySelector('[role=menu]')).toBeNull();
});

it('tries again after the formula engine could not be loaded', async () => {
  const load = jest.fn(createEngine).mockRejectedValueOnce(new Error('offline'));
  await open({ cells: { A1: '=1+1' }, loadEngine: load });
  await frame();
  await frame();
  expect(status()).toContain('can’t be calculated');
  document.querySelector<HTMLButtonElement>('.message .link-button')!.click();
  await compute();
  expect([cell(0, 0), load.mock.calls.length]).toEqual(['2', 2]);
});

it('takes over a new language', async () => {
  const host = await open({ cells: { A1: 1.5 } });
  host.setContext({ locale: 'fr' });
  await frame();
  expect(cell(0, 0)).toBe('1,5');
  expect(document.querySelector('.toolbar')!.getAttribute('aria-label')).toBe('Outils');
  expect(document.documentElement.lang).toBe('fr');
});

it('tells agents about the sheet as soon as it can be used, and after changes', async () => {
  const host = await open({ cells: { A1: 1.5 } });
  expect(host.summary).toContain('content in A1');
  goTo('B2');
  type('7');
  press('Enter');
  expect(host.summary).toContain('content in A1');
  await new Promise(resolve => setTimeout(resolve, 700));
  expect(host.summary).toContain('content in A1:B2');
});

it('tells agents about the sheet before an action answers, and at once when others change it', async () => {
  const host = await open({ cells: { A1: 1.5 } });
  await host.callAction('set_cells', { cells: { C3: 'Total' } });
  expect(host.summary).toContain('content in A1:C3');
  host.update({ cells: { '4:4': 1 } });
  await host.settled();
  expect(host.summary).toContain('content in A1:D4');
  // What the person has typed a moment ago is in there too.
  goTo('E5');
  type('7');
  press('Enter');
  await host.callAction('get_range', { range: 'A1' });
  expect(host.summary).toContain('content in A1:E5');
});

it('says how many cells a CSV file has replaced, and takes them back in one step', async () => {
  const host = await open({ cells: { A1: 'Name', B1: 'Price', A2: 'Apples', B2: 3 } });
  goTo('A1');
  const importCsv = async (csv: string) => {
    const file = Object.assign(new Blob([csv]), { arrayBuffer: async () => new TextEncoder().encode(csv).buffer });
    const event = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { files: [file], types: ['Files'] } });
    document.querySelector('.scroller')!.dispatchEvent(event);
    await new Promise(resolve => setTimeout(resolve, 20));
    await frame();
  };
  await importCsv('Name,Price\nPears,4\nPlums,5');
  expect([cell(1, 0), cell(2, 0)]).toEqual(['Pears', 'Plums']);
  expect(status()).toContain('Cells replaced: 2');
  host.undo();
  await frame();
  expect([cell(1, 0), cell(2, 0)]).toEqual(['Apples', '']);
});
