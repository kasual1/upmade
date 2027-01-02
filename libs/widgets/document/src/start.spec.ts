/** @jest-environment jsdom */
import { createTestHost, type UpmadeWidgetTestHost } from '@upmade/widget/testing';
import { documentWidget } from '../widget.config';
import { exportPdf } from './export-pdf';
import { start } from './start';
import type { DocumentData, DocumentElement, DocumentText, DocumentTypes } from './types';

// jsdom has no layout, no fonts and no images.
jest.mock('./measure', () => ({
  measureTexts: (texts: DocumentText[]) =>
    texts.map(({ text, height }) => ({ runs: [], height: 5, overflows: text.length > 20 && height < 20, missing: [] })),
}));
jest.mock('./fonts', () => ({
  ...jest.requireActual('./fonts'),
  registerFont: async () => undefined,
  readFontCoverage: () => () => true,
}));
jest.mock('./load-image', () => ({ loadImage: async () => ({ naturalWidth: 96, naturalHeight: 48 }) }));
jest.mock('./export-pdf');

const text = (order: number, value: string, extra: Partial<DocumentText> = {}): DocumentText => ({
  kind: 'text',
  order,
  x: 20,
  y: order * 20,
  width: 60,
  height: 10,
  text: value,
  ...extra,
});
const data: DocumentData = {
  pages: {
    p1: { order: 1, width: 210, height: 297, elements: { a: text(1, 'First'), b: text(2, 'Second') } },
    p2: { order: 2, width: 210, height: 297, elements: {} },
  },
};

let host: UpmadeWidgetTestHost<DocumentTypes>;

beforeAll(() => {
  Object.assign(globalThis, {
    ResizeObserver: class {
      observe = () => undefined;
    },
  });
  Object.assign(URL, { createObjectURL: () => 'blob:test' });
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollBy = () => undefined;
});

beforeEach(async () => {
  document.body.replaceChildren();
  host = createTestHost<DocumentTypes>(documentWidget, {
    data,
    context: { name: 'Plans: 2027' },
    resources: { 'sans-regular': new Uint8Array(4), 'sans-bold': new Uint8Array(4) },
  });
  await start();
  await host.ready();
});

afterEach(async () => {
  // The document keeps the listeners of every test.
  host.setContext({ readOnly: true });
  await host.settled();
  host.dispose();
});

const elements = (page = 'p1') => host.data.pages[page].elements;
const find = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
const selected = () =>
  [...document.querySelectorAll<HTMLElement>('[aria-selected=true]')].map(({ dataset }) => dataset['id']);
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const press = async (key: string, options: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
  (document.activeElement ?? document.body).dispatchEvent(event);
  await host.settled();
  return event.defaultPrevented;
};
/** As with the right mouse button. Returns whether the widget shows its own menu. */
const openMenuOn = (target: Element) => {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 40, clientY: 40 });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const menuItems = () => [...document.querySelectorAll<HTMLButtonElement>('.menu-item')];
const choose = async (label: string) => {
  menuItems()
    .find(item => item.querySelector('.menu-text')!.textContent === label)!
    .click();
  await host.settled();
};
const enterPage = async () => {
  document.querySelector<HTMLElement>('.page-frame')!.focus();
  await press('Enter');
};

describe('the keyboard', () => {
  it('selects, moves and deletes elements', async () => {
    await enterPage();
    expect(selected()).toEqual(['a']);
    await press('Tab');
    expect(selected()).toEqual(['b']);
    expect(document.activeElement).toBe(find('b'));
    await press('ArrowRight');
    await press('ArrowDown', { shiftKey: true });
    await press('ArrowLeft', { altKey: true });
    expect(elements()['b']).toMatchObject({ x: 20.9, y: 50 });
    host.undo();
    expect(elements()['b']).toMatchObject({ x: 20, y: 40 });
    await press('Delete');
    expect(Object.keys(elements())).toEqual(['a']);
    expect(document.activeElement!.className).toBe('page-frame');
  });

  it('ends the editing, then the selection, and leaves the last Escape to the board', async () => {
    await enterPage();
    await press('Enter');
    expect(find('a').classList).toContain('is-editing');
    expect(await press('Escape')).toBe(true);
    expect(find('a').classList).not.toContain('is-editing');
    expect(selected()).toEqual(['a']);
    expect(await press('Escape')).toBe(true);
    expect(selected()).toEqual([]);
    expect(await press('Escape')).toBe(false);
  });

  it('selects all, copies them and changes their style', async () => {
    await enterPage();
    await press('a', { ctrlKey: true });
    expect(selected()).toEqual(['a', 'b']);
    await press('b', { ctrlKey: true });
    await press('d', { ctrlKey: true });
    const texts = Object.values(elements()) as DocumentText[];
    expect(texts.map(({ text, bold }) => [text, bold])).toEqual([
      ['First', true],
      ['Second', true],
      ['First', true],
      ['Second', true],
    ]);
    expect(selected()).toHaveLength(2);
    expect(selected()).not.toContain('a');
  });

  it('underlines a text and ends it again', async () => {
    await enterPage();
    await press('u', { ctrlKey: true });
    expect(elements()['a']).toMatchObject({ underline: true });
    expect(button('Underline').getAttribute('aria-pressed')).toBe('true');
    expect(find('a').querySelector<HTMLElement>('.text-box')!.style.cssText).toContain('underline');
    await press('u', { ctrlKey: true });
    expect(elements()['a']).toMatchObject({ underline: false });
  });

  it('puts a tab into an open text instead of leaving it', async () => {
    const execCommand = jest.fn();
    Object.assign(document, { execCommand });
    await enterPage();
    await press('Enter');
    expect(await press('Tab')).toBe(true);
    expect(await press('Tab', { shiftKey: true })).toBe(true);
    expect(execCommand.mock.calls).toEqual([['insertText', false, '\t']]);
    expect(find('a').classList).toContain('is-editing');
  });

  it('starts a text at the top margin of an empty page', async () => {
    await press('x');
    expect(Object.keys(elements())).toEqual(['a', 'b']);
    host.update({ pages: { p1: null } });
    await host.settled();
    expect(await press('x', { ctrlKey: true })).toBe(false);
    expect(elements('p2')).toEqual({});
    // The browser puts the character into the open text.
    expect(await press('x')).toBe(false);
    const [[id, added]] = Object.entries(elements('p2'));
    expect(added).toMatchObject({ kind: 'text', x: 20, y: 20, width: 170, text: '' });
    expect(find(id).classList).toContain('is-editing');
  });
});

describe('the clipboard', () => {
  const paste = async (text: string) => {
    const clipboardData = { files: [], getData: (type: string) => (type === 'text/plain' ? text : '') };
    document.body.dispatchEvent(Object.assign(new Event('paste', { bubbles: true }), { clipboardData }));
    await host.settled();
  };

  it('puts a text of another program below the texts at the top, in the full width', async () => {
    await paste('Dear neighbours');
    expect(Object.values(elements())).toMatchObject([
      { text: 'First', y: 20, height: 10 },
      { text: 'Second', y: 40, height: 10 },
      { text: 'Dear neighbours', x: 20, y: 30, width: 170 },
    ]);
    host.update({ pages: { p1: { margins: { top: 10, right: 30, bottom: 10, left: 25 }, elements: { a: null } } } });
    await host.settled();
    await press('Escape');
    await paste('We are celebrating');
    expect(Object.values(elements()).at(-1)).toMatchObject({ x: 25, y: 10, width: 155 });
  });
});

describe('the menu', () => {
  it('has the commands for the element under the pointer', async () => {
    expect(openMenuOn(find('a').querySelector('.text')!)).toBe(true);
    expect(selected()).toEqual(['a']);
    expect(menuItems().map(item => item.textContent)).toEqual([
      'CutCtrl+X',
      'CopyCtrl+C',
      'DuplicateCtrl+D',
      'Bring to front',
      'Bring forward',
      'Send backward',
      'Send to back',
      'Delete',
    ]);
    await choose('Bring to front');
    expect(elements()['a'].order).toBeGreaterThan(elements()['b'].order);
    openMenuOn(find('a'));
    await choose('Delete');
    expect(Object.keys(elements())).toEqual(['b']);
  });

  it('keeps a selection of several elements', async () => {
    await enterPage();
    await press('a', { ctrlKey: true });
    openMenuOn(find('b'));
    expect(selected()).toEqual(['a', 'b']);
    await choose('Duplicate');
    expect(Object.keys(elements())).toHaveLength(4);
  });

  it('pastes on a page what was copied here, and otherwise names the keys', async () => {
    const page = document.querySelectorAll('.page-frame')[1];
    openMenuOn(page);
    expect(menuItems().map(({ textContent, disabled }) => [textContent, disabled])).toEqual([
      ['PasteCtrl+V', false],
      ['Add text here', false],
      ['Select allCtrl+A', true],
    ]);
    await choose('Paste');
    expect(document.querySelector('.notice')!.textContent).toContain('Ctrl+V');

    // jsdom has no clipboard, the event is what a browser makes of the command.
    const clipboardData = { setData: () => undefined };
    const execCommand = (type: string) =>
      document.body.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { clipboardData }));
    Object.assign(document, { execCommand });
    openMenuOn(find('a'));
    await choose('Cut');
    expect(Object.keys(elements())).toEqual(['b']);
    openMenuOn(page);
    await choose('Paste');
    expect(Object.values(elements('p2'))).toMatchObject([{ text: 'First', x: 20, y: 20 }]);
  });

  it('is the one of the board beside the pages, in an open text and while nothing can be changed', async () => {
    expect(openMenuOn(document.querySelector('.workspace')!)).toBe(false);
    expect(openMenuOn(document.querySelector('.page-header')!)).toBe(false);
    await enterPage();
    await press('Enter');
    expect(openMenuOn(find('a').querySelector('.text')!)).toBe(false);
    host.setContext({ readOnly: true });
    await host.settled();
    expect(openMenuOn(find('a'))).toBe(false);
    expect(menuItems()).toEqual([]);
  });
});

it('leaves the keys of an input method alone', async () => {
  await enterPage();
  await press('Enter');
  expect(await press('Escape', { isComposing: true })).toBe(false);
  expect(await press('Escape', { keyCode: 229 })).toBe(false);
  expect(find('a').classList).toContain('is-editing');
});

describe('changes of others', () => {
  it('appear while a text is open, which stays open', async () => {
    await enterPage();
    await press('Enter');
    host.update({ pages: { p1: { elements: { a: { x: 50 }, c: text(3, 'Third') } } } });
    await host.settled();
    expect(find('c').textContent).toBe('Third');
    expect(find('a').style.left).toBe(`${(50 * 96) / 25.4}px`);
    expect(find('a').classList).toContain('is-editing');
  });

  it('end the selection of what they delete', async () => {
    await enterPage();
    await press('Enter');
    host.update({ pages: { p1: { elements: { a: null } } } });
    await host.settled();
    expect(find('a')).toBeNull();
    expect(selected()).toEqual([]);
    host.update({ pages: { p1: null } });
    await host.settled();
    expect(document.querySelectorAll('.page')).toHaveLength(1);
  });
});

describe('the toolbar', () => {
  it('adds a text, which goes away again if it stays empty', async () => {
    button('Text').click();
    await host.settled();
    const added = Object.keys(elements()).find(id => id !== 'a' && id !== 'b')!;
    expect(find(added).classList).toContain('is-editing');
    host.update({ pages: { p1: { elements: { [added]: { text: '' } } } } });
    await host.settled();
    await press('Escape');
    expect(Object.keys(elements())).toEqual(['a', 'b']);
  });

  it('adds a page and turns it', async () => {
    button('Add page').click();
    button('Landscape').click();
    await host.settled();
    expect(Object.values(host.data.pages).map(({ width, height }) => [width, height])).toEqual([
      [210, 297],
      [210, 297],
      [297, 210],
    ]);
  });

  it('saves the PDF under the name of the widget and says what to check', async () => {
    const file = new Blob(['%PDF'], { type: 'application/pdf' });
    const place = { page: 'p1', element: 'a' };
    const problems = [
      { ...place, problem: 'text-overflow' },
      { ...place, element: 'b', problem: 'text-overflow' },
      { ...place, problem: 'outside-page' },
      { ...place, problem: 'missing-characters', characters: '漢' },
    ] as const;
    jest.mocked(exportPdf).mockResolvedValue({ file, problems: [...problems] });
    button('Save as PDF').click();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(host.downloads.map(({ name }) => name)).toEqual(['Plans  2027.pdf']);
    expect(document.querySelector('.notice')!.textContent).toBe(
      'The PDF is saved. Please check: Text doesn’t fit · Lies outside the page · Can’t be printed: 漢',
    );
  });

  it('shows no controls for changes while the board is read-only', async () => {
    await enterPage();
    host.setContext({ readOnly: true });
    await host.settled();
    expect(selected()).toEqual([]);
    expect(button('Delete').closest<HTMLElement>('.bar')!.hidden).toBe(true);
    expect(button('Save as PDF').closest('[hidden]')).toBeNull();
    await enterPage();
    expect(selected()).toEqual([]);
  });

  it('changes its language', async () => {
    host.setContext({ locale: 'de-CH' });
    await host.settled();
    expect(document.querySelectorAll('.app')).toHaveLength(1);
    expect(button('Als PDF speichern')).not.toBeNull();
    expect(find('a').textContent).toBe('First');
  });

  it('keeps the selection and the zoom when the language changes', async () => {
    await enterPage();
    button('Zoom in').click();
    expect(document.querySelector('.zoom')!.textContent).toBe('125%');
    host.setContext({ locale: 'de' });
    await host.settled();
    expect(selected()).toEqual(['a']);
    expect(document.querySelector('.zoom')!.textContent).toBe((1.25).toLocaleString('de', { style: 'percent' }));
  });
});

describe('actions', () => {
  it('add a page after another one', async () => {
    const { page } = await host.callAction('add_page', { after: 'p1', size: 'a5' });
    expect(host.data.pages[page]).toMatchObject({ order: 1.5, width: 148, height: 210 });
  });

  it('fill a label sheet', async () => {
    const result = await host.callAction('fill_labels', { texts: ['Anna', 'Ben'], preset: 'avery-l7160', skip: 1 });
    expect(result).toMatchObject({ labels: 2, pages: ['p2'], fontSize: 11, overflowing: [] });
    expect(Object.values(elements('p2')).map(element => (element as DocumentText).text)).toEqual(['Anna', 'Ben']);
  });

  it('store an SVG as an image and can use it again', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 48"><rect width="9" height="9"/></svg>';
    const { page, element } = await host.callAction('add_image', { svg, page: 'p1', width: 50 });
    const { image, ...box } = elements(page)[element] as Extract<DocumentElement, { kind: 'image' }>;
    expect(box).toMatchObject({ width: 50, height: 25 });
    expect(host.assets.get(image.$asset)!.type).toBe('image/svg+xml');
    await host.callAction('add_image', { image, page: 'p2' });
    expect(Object.values(elements('p2'))).toMatchObject([{ kind: 'image', image }]);
    await expect(host.callAction('add_image', { svg, image })).rejects.toThrow('Give either "svg" or "image".');
    await expect(host.callAction('add_image', { image: { $asset: 'board-photo' } })).rejects.toThrow(
      /no image "board-photo".*ask the person/,
    );
  });

  it('report texts that do not fit', async () => {
    host.update({ pages: { p1: { elements: { a: { text: 'Much too long for such a small box' } } } } });
    const { problems } = await host.callAction('check_layout', {});
    expect(problems).toEqual([{ page: 'p1', element: 'a', problem: 'text-overflow' }]);
  });

  it('report images that are not there', async () => {
    host.assets.set('there', new Blob(['x'], { type: 'image/png' }));
    const image = (order: number, $asset: string) =>
      ({ kind: 'image', order, x: 20, y: 100, width: 40, height: 20, image: { $asset } }) as const;
    host.update({ pages: { p1: { elements: { photo: image(3, 'there'), gone: image(4, 'gone') } } } });
    const { problems } = await host.callAction('check_layout', {});
    expect(problems).toEqual([{ page: 'p1', element: 'gone', problem: 'missing-image' }]);
  });
});

describe('the summary for agents', () => {
  it('describes the document', () => {
    expect(host.summary).toBe('2 pages. Page 1 (p1): A4, 2 texts. Page 2 (p2): A4, empty.');
  });

  it('is up to date when an action answers', async () => {
    await host.callAction('fill_labels', { texts: ['Anna'], preset: 'avery-l7160' });
    expect(host.summary).toContain('Page 2 (p2): A4, sheet of 3 x 7 labels');
  });

  it('follows the changes of others at once, and those of the person after a pause', async () => {
    host.update({ pages: { p2: null } });
    await host.settled();
    expect(host.summary).toBe('1 page. Page 1 (p1): A4, 2 texts.');
    await enterPage();
    await press('Delete');
    expect(host.summary).toBe('1 page. Page 1 (p1): A4, 2 texts.');
    await host.callAction('check_layout', {});
    expect(host.summary).toBe('1 page. Page 1 (p1): A4, 1 text.');
    await press('a', { ctrlKey: true });
    await press('Delete');
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(host.summary).toBe('1 page. Page 1 (p1): A4, empty.');
  });
});
