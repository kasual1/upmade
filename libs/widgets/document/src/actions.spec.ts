import { applyPatch } from '@upmade/widget';
import { sortByOrder } from '@upmade/widget/client';
import {
  addImage,
  addPage,
  alignElements,
  checkLayout,
  deletePage,
  duplicatePage,
  fillLabels,
  insertElements,
  movePage,
  moveToPage,
  patchElements,
  pickElements,
  reorderElements,
  type Alignment,
  type StackingMove,
} from './actions';
import { initialData } from './schema';
import type { DocumentData, DocumentElement, DocumentPatch, DocumentText, FillLabelsInput } from './types';

const A4 = { width: 210, height: 297 };
const rect = (order: number, values: Partial<DocumentElement> = {}) =>
  ({ kind: 'rect', order, x: 10, y: 10, width: 20, height: 10, ...values }) as DocumentElement;
const text = (order: number, values: Partial<DocumentText> = {}): DocumentText => ({
  kind: 'text',
  order,
  x: 10,
  y: 10,
  width: 20,
  height: 10,
  text: 'Hallo',
  ...values,
});
const image = (order: number, $asset: string) => rect(order, { kind: 'image', image: { $asset } });
const onePage = (elements: { [id: string]: DocumentElement }): DocumentData => ({
  pages: { p1: { order: 1, ...A4, elements } },
});

let ids = 0;
const newId = () => `n${++ids}`;
beforeEach(() => {
  ids = 0;
});

const apply = (data: DocumentData, ...patches: DocumentPatch[]) => patches.reduce(applyPatch<DocumentData>, data);
const pageIds = (data: DocumentData) => sortByOrder(data.pages).map(([id]) => id);
const elementIds = (data: DocumentData) => sortByOrder(data.pages.p1.elements).map(([id]) => id);

describe('addPage', () => {
  const landscape: DocumentData = {
    pages: { p1: { order: 1, width: 297, height: 210, elements: {} }, p2: { order: 2, ...A4, elements: {} } },
  };

  it('adds an A4 page to an empty document', () => {
    const { patches, result } = addPage({ pages: {} }, {}, newId);
    expect(result).toEqual({ page: 'n1' });
    expect(apply({ pages: {} }, ...patches).pages.n1).toEqual({ order: 1, ...A4, elements: {} });
  });

  it('puts it after another page and takes over its size', () => {
    const { patches } = addPage(landscape, { after: 'p1', name: 'Plan' }, newId);
    const data = apply(landscape, ...patches);
    expect(pageIds(data)).toEqual(['p1', 'n1', 'p2']);
    expect(data.pages.n1).toMatchObject({ width: 297, height: 210, name: 'Plan' });
  });

  it('takes over the margins together with the size', () => {
    const margins = { top: 20, right: 15, bottom: 20, left: 25 };
    const data: DocumentData = { pages: { p1: { order: 1, ...A4, margins, elements: {} } } };
    const add = (input: object) => apply(data, ...addPage(data, input, () => 'n').patches).pages.n;
    expect(add({}).margins).toEqual(margins);
    expect(add({ size: 'a5' })).not.toHaveProperty('margins');
  });

  it.each([
    [{ size: 'a5' }, { width: 148, height: 210 }],
    [
      { size: 'a5', orientation: 'landscape' },
      { width: 210, height: 148 },
    ],
    [
      { width: 50, height: 90 },
      { width: 50, height: 90 },
    ],
    [{ after: 'p1', orientation: 'portrait' }, A4],
  ] as const)('turns %j into a size', (input, size) => {
    const { patches } = addPage(landscape, input, newId);
    expect(apply(landscape, ...patches).pages.n1).toMatchObject(size);
  });

  it('rejects half a size and an unknown page', () => {
    expect(() => addPage(landscape, { width: 50 }, newId)).toThrow('Give both "width" and "height"');
    expect(() => addPage(landscape, { after: 'p9' }, newId)).toThrow('There is no page "p9".');
  });
});

describe('fillLabels', () => {
  const fits = (texts: readonly DocumentText[]) => texts.map(() => ({ overflows: false, missing: [] as string[] }));
  const fill = (data: DocumentData, input: FillLabelsInput, measure = fits) => {
    const { patches, result } = fillLabels(data, input, newId, measure);
    return { result, data: apply(data, ...patches) };
  };
  const names = Array.from({ length: 50 }, (_, index) => `Name ${index + 1}`);

  it('uses an empty last page first and adds as many as it needs', () => {
    const { data, result } = fill(initialData, { texts: names, preset: 'avery-l7160' });
    expect(result).toMatchObject({ labels: 50, overflowing: [], missingCharacters: '' });
    expect(result.pages).toEqual(pageIds(data));
    expect(result.pages[0]).toBe('p1');
    const counts = result.pages.map(id => Object.keys(data.pages[id].elements).length);
    expect(counts).toEqual([21, 21, 8]);
    expect(data.pages.p1).toMatchObject({ ...A4, labels: { columns: 3, rows: 7, width: 63.5 } });
  });

  it('puts one text into the box of each label', () => {
    const { data } = fill(initialData, { texts: names, preset: 'avery-l7160', bold: true, align: 'center' });
    const labels = sortByOrder(data.pages.p1.elements).map(([, element]) => element);
    expect(labels[0]).toEqual({
      kind: 'text',
      order: 1,
      x: 7.21,
      y: 15.15,
      width: 63.5,
      height: 38.1,
      text: 'Name 1',
      fontSize: 11,
      verticalAlign: 'middle',
      padding: 3,
      bold: true,
      align: 'center',
    });
    expect(labels[4]).toMatchObject({ text: 'Name 5', x: 73.25, y: 53.25 });
  });

  it('starts after the labels that are already used', () => {
    const { data, result } = fill(initialData, { texts: names.slice(0, 10), preset: 'avery-l7163', skip: 6 });
    expect(result.pages).toHaveLength(2);
    const first = sortByOrder(data.pages.p1.elements).map(([, element]) => element);
    expect(first).toHaveLength(8);
    expect(first[0]).toMatchObject({ text: 'Name 1', x: 4.67, y: 129.45 });
  });

  it('leaves a label free for an empty text', () => {
    const { data, result } = fill(initialData, { texts: ['A', ' ', 'C'], preset: 'avery-l7160' });
    expect(result.labels).toBe(2);
    expect(Object.values(data.pages.p1.elements).map(element => element.order)).toEqual([1, 3]);
  });

  it('keeps pages with content and adds its own behind them', () => {
    const existing = onePage({ e1: rect(1) });
    const { data, result } = fill(existing, { texts: ['A'], grid: { columns: 2, rows: 5 } });
    expect(pageIds(data)).toEqual(['p1', ...result.pages]);
    expect(data.pages.p1).toEqual(existing.pages.p1);
  });

  it('uses a smaller font on small labels', () => {
    expect(fill(initialData, { texts: ['A\nB\nC'], preset: 'avery-l7651' }).result.fontSize).toBe(11);
    expect(fill(initialData, { texts: ['A\r\nB\r\nC\r\nD'], preset: 'avery-5167' }).result.fontSize).toBe(6);
    expect(fill(initialData, { texts: ['A\nB\nC'], preset: 'avery-5167', fontSize: 9 }).result.fontSize).toBe(9);
  });

  it('makes the font smaller until the longest text fits', () => {
    const fillWith = (text: string, limit: number) =>
      fill(initialData, { texts: ['Short', text, ''], preset: 'avery-l7651' }, texts =>
        texts.map(({ text, fontSize }) => ({ overflows: text.length * fontSize! > limit, missing: [] })),
      ).result;
    expect(fillWith('A long street name', 150)).toMatchObject({ fontSize: 8, overflowing: [] });
    expect(fillWith('A text that fits at no size', 100)).toMatchObject({ fontSize: 11, overflowing: [1] });
  });

  it('reports texts that do not fit, by their position in the input', () => {
    const measure = (texts: readonly DocumentText[]) =>
      texts.map(({ text }) => ({ overflows: text.length > 5, missing: text.includes('😀') ? ['😀'] : [] }));
    const { result } = fill(initialData, { texts: ['A', '', 'Too long', '😀', '😀'], preset: 'avery-l7160' }, measure);
    expect(result).toMatchObject({ labels: 4, overflowing: [2], missingCharacters: '😀' });
  });

  it('rejects sheets it does not know and a skip beyond the sheet', () => {
    expect(() => fill(initialData, { texts: ['A'] })).toThrow('Give either "preset" or "grid".');
    expect(() => fill(initialData, { texts: ['A'], preset: 'avery-0' })).toThrow('Unknown label sheet "avery-0"');
    expect(() => fill(initialData, { texts: ['A'], preset: 'avery-l7160', skip: 21 })).toThrow('less than 21');
  });
});

describe('addImage', () => {
  const image = { $asset: 'a1' };
  const place = (input: object, data = initialData) => {
    const { patches, result } = addImage(data, { image, ...input }, { width: 960, height: 480 }, newId);
    return apply(data, ...patches).pages[result.page].elements[result.element];
  };

  it('puts a large image into the middle of the last page', () => {
    expect(place({})).toEqual({ kind: 'image', order: 1, x: 21, y: 106.5, width: 168, height: 84, image });
  });

  it('works out the missing side', () => {
    expect(place({ width: 40, x: 5, y: 6 })).toMatchObject({ x: 5, y: 6, width: 40, height: 20 });
    expect(place({ height: 40 })).toMatchObject({ width: 80, height: 40 });
    expect(place({ width: 30, height: 30 })).toMatchObject({ width: 30, height: 30 });
  });

  it('lies on top of the page', () => {
    expect(place({}, onePage({ e1: rect(7) }))).toMatchObject({ order: 8 });
  });

  it('needs a page', () => {
    expect(() => place({ page: 'p9' })).toThrow('There is no page "p9".');
    expect(() => place({}, { pages: {} })).toThrow('The document has no pages.');
  });
});

it('checkLayout reports what a reader of the data can not see', () => {
  const long = text(1);
  const emoji = text(2);
  const data = onePage({
    long,
    emoji,
    bleeding: rect(3, { x: -5 }),
    lost: rect(4, { x: 300 }),
    cut: text(5, { x: 195 }),
    photo: image(6, 'there'),
    gone: image(7, 'gone'),
  });
  const checks = new Map([
    [long, { overflows: true, missing: [] }],
    [emoji, { overflows: false, missing: ['😀', '漢'] }],
  ]);
  expect(checkLayout(data, checks, new Set(['gone']))).toEqual([
    { page: 'p1', element: 'long', problem: 'text-overflow' },
    { page: 'p1', element: 'emoji', problem: 'missing-characters', characters: '😀漢' },
    { page: 'p1', element: 'lost', problem: 'outside-page' },
    { page: 'p1', element: 'cut', problem: 'outside-page' },
    { page: 'p1', element: 'gone', problem: 'missing-image' },
  ]);
});

describe('pages', () => {
  const data: DocumentData = {
    pages: {
      p1: { order: 1, ...A4, name: 'One', elements: { e1: rect(1) } },
      p2: { order: 2, ...A4, elements: {} },
      p3: { order: 3, ...A4, elements: {} },
    },
  };

  it.each([
    [0, ['p2', 'p1', 'p3']],
    [1, ['p1', 'p2', 'p3']],
    [9, ['p1', 'p3', 'p2']],
  ])('move to position %d', (position, expected) => {
    expect(pageIds(apply(data, movePage(data, 'p2', position)))).toEqual(expected);
  });

  it('can be copied with their content', () => {
    const { patches, result } = duplicatePage(data, 'p1', newId);
    const copied = apply(data, ...patches);
    expect(pageIds(copied)).toEqual(['p1', result.page, 'p2', 'p3']);
    expect(copied.pages[result.page]).toMatchObject({ name: 'One' });
    expect(Object.values(copied.pages[result.page].elements)).toEqual([rect(1)]);
    expect(copied.pages[result.page].elements).not.toHaveProperty('e1');
  });

  it('can be deleted', () => {
    expect(pageIds(apply(data, deletePage('p2')))).toEqual(['p1', 'p3']);
  });
});

describe('elements', () => {
  const data = onePage({ a: rect(1), b: rect(2, { x: 50, y: 40, width: 40 }), c: rect(3), d: rect(4) });

  it('can be copied on top, a little further down', () => {
    const copies = pickElements(data.pages.p1, ['b', 'a']).map(([, element]) => element);
    const { patches, result } = insertElements(data, 'p1', copies, newId, 5);
    const copied = apply(data, ...patches);
    expect(elementIds(copied)).toEqual(['a', 'b', 'c', 'd', ...result.elements]);
    expect(copied.pages.p1.elements[result.elements[1]]).toMatchObject({ x: 55, y: 45, width: 40 });
  });

  it('can move to another page, where they lie on top', () => {
    const two = apply(data, { pages: { p2: { order: 2, ...A4, elements: { z: rect(9) } } } });
    const { patches, result } = moveToPage(two, 'p1', ['b', 'a', 'gone'], 'p2', { dx: 1, dy: -2 }, newId);
    const moved = apply(two, ...patches);
    expect(elementIds(moved)).toEqual(['c', 'd']);
    expect(result.elements.map(id => moved.pages.p2.elements[id])).toEqual([
      rect(10, { x: 11, y: 8 }),
      rect(11, { x: 51, y: 38, width: 40 }),
    ]);
  });

  it('can be changed and deleted together', () => {
    const changed = apply(data, patchElements('p1', ['b', 'c'], { opacity: 0.5 }));
    expect(Object.values(changed.pages.p1.elements).map(({ opacity }) => opacity)).toEqual([
      undefined,
      0.5,
      0.5,
      undefined,
    ]);
    expect(elementIds(apply(data, patchElements('p1', ['b', 'c'], null)))).toEqual(['a', 'd']);
  });

  it.each<[StackingMove, string[], string]>([
    ['front', ['b', 'a'], 'cdab'],
    ['back', ['c', 'd'], 'cdab'],
    ['forward', ['a', 'b'], 'cabd'],
    ['forward', ['a', 'd'], 'bacd'],
    ['backward', ['c', 'd'], 'acdb'],
    ['backward', ['a'], 'abcd'],
  ])('move to the %s: %j', (move, selected, expected) => {
    const moved = apply(data, reorderElements(data, 'p1', selected, move));
    expect(elementIds(moved).join('')).toBe(expected);
  });

  it('can change places even if they have the same order', () => {
    const equal = onePage({ a: rect(1), b: rect(1), c: rect(1) });
    const moved = apply(equal, reorderElements(equal, 'p1', ['a'], 'forward'));
    expect(elementIds(moved)).toEqual(['b', 'a', 'c']);
  });

  it.each<[Alignment, number, number]>([
    ['left', 10, 10],
    ['center', 40, 30],
    ['right', 70, 50],
  ])('line up with each other: %s', (alignment, a, b) => {
    const { elements } = apply(data, alignElements(data, 'p1', ['a', 'b'], alignment)).pages.p1;
    expect([elements.a.x, elements.b.x]).toEqual([a, b]);
    expect([elements.a.y, elements.b.y]).toEqual([10, 40]);
  });

  it('line up with the page when only one is selected', () => {
    const { a } = apply(data, alignElements(data, 'p1', ['a'], 'middle')).pages.p1.elements;
    expect(a).toMatchObject({ x: 10, y: 143.5 });
  });

  it('line up by what is visible of a turned element', () => {
    const turned = onePage({ a: rect(1, { rotation: 90 }) });
    const { a } = apply(turned, alignElements(turned, 'p1', ['a'], 'left')).pages.p1.elements;
    expect(a.x).toBeCloseTo(-5);
  });
});
