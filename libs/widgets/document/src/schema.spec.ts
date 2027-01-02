import { Validator } from '@cfworker/json-schema';
import { actionSchemas, documentSchema, initialData } from './schema';
import type { DocumentData, DocumentElement } from './types';

const isValid = (schema: object, value: unknown) => new Validator(schema, '2020-12').validate(value).valid;
const withElement = (element: object): object => ({
  pages: { p1: { order: 1, width: 210, height: 297, elements: { e1: element } } },
});
const box = { order: 1, x: 10, y: 10, width: 50, height: 20 };

describe('documentSchema', () => {
  it('accepts the initial document', () => {
    expect(isValid(documentSchema, initialData)).toBe(true);
  });

  it('accepts a page with every kind of element', () => {
    const elements: { [id: string]: DocumentElement } = {
      text: {
        ...box,
        kind: 'text',
        text: 'Hallo',
        fontFamily: 'serif',
        fontSize: 12,
        bold: true,
        italic: false,
        color: '#112233',
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: 1.5,
        padding: 2,
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 0.5,
        rotation: -30,
        radius: 2,
        opacity: 0.5,
      },
      image: { ...box, kind: 'image', image: { $asset: 'a1' }, fit: 'cover', rotation: 90, radius: 3 },
      line: { ...box, kind: 'line', width: -20, height: 0, stroke: '#ff0000', strokeWidth: 1 },
      rect: { ...box, kind: 'rect', fill: '#00ff00' },
    };
    const labels = { columns: 3, rows: 7, width: 63.5, height: 38.1, left: 7.21, top: 15.15, gapX: 2.54, gapY: 0 };
    const data: DocumentData = {
      pages: { p1: { order: 1.5, width: 210, height: 297, name: 'Labels', background: '#fafafa', labels, elements } },
    };
    expect(isValid(documentSchema, data)).toBe(true);
  });

  it.each([
    ['an unknown kind', { ...box, kind: 'circle' }],
    ['a property of another kind', { ...box, kind: 'rect', text: 'Hallo' }],
    ['a text without text', { ...box, kind: 'text' }],
    ['a box without a size', { ...box, kind: 'rect', width: 0 }],
    ['a named colour', { ...box, kind: 'rect', fill: 'red' }],
    ['a position far off the page', { ...box, kind: 'rect', x: 1e6 }],
    ['an image from the web', { ...box, kind: 'image', image: 'https://example.com/a.png' }],
  ])('rejects %s', (_, element) => {
    expect(isValid(documentSchema, withElement(element))).toBe(false);
  });
});

describe('actionSchemas', () => {
  it('describe what the actions take', () => {
    expect(isValid(actionSchemas.add_page, {})).toBe(true);
    expect(isValid(actionSchemas.add_page, { size: 'a5', orientation: 'landscape', after: 'p1' })).toBe(true);
    expect(isValid(actionSchemas.fill_labels, { texts: ['A'], preset: 'avery-l7160', skip: 3 })).toBe(true);
    expect(isValid(actionSchemas.fill_labels, { texts: ['A'], grid: { columns: 2, rows: 5, gapX: 3 } })).toBe(true);
    expect(isValid(actionSchemas.add_image, { svg: '<svg/>', width: 40 })).toBe(true);
    expect(isValid(actionSchemas.check_layout, {})).toBe(true);
  });

  it('reject unknown names', () => {
    expect(isValid(actionSchemas.add_page, { size: 'a9' })).toBe(false);
    expect(isValid(actionSchemas.fill_labels, { texts: ['A'], preset: 'avery-0000' })).toBe(false);
    expect(isValid(actionSchemas.fill_labels, { preset: 'avery-l7160' })).toBe(false);
    expect(isValid(actionSchemas.add_image, { url: 'https://example.com/a.png' })).toBe(false);
  });
});
