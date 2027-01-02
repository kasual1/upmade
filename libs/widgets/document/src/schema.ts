import { LABEL_SHEETS } from './labels';
import { PAGE_SIZES } from './layout';
import type { DocumentData } from './types';

/** JSON Schema 2020-12. */
type Schema = { readonly [keyword: string]: unknown };

const positive = (maximum: number, description?: string): Schema => ({
  type: 'number',
  exclusiveMinimum: 0,
  maximum,
  ...(description && { description }),
});
const between = (minimum: number, maximum: number, description?: string): Schema => ({
  type: 'number',
  minimum,
  maximum,
  ...(description && { description }),
});
const text = (maxLength: number, description?: string): Schema => ({
  type: 'string',
  maxLength,
  ...(description && { description }),
});
const object = (properties: Schema, required: readonly string[] = []): Schema => ({
  type: 'object',
  additionalProperties: false,
  ...(required.length && { required }),
  properties,
});

/** The largest page of a PDF is about 5 m, the largest useful poster is smaller. */
const pageLength = positive(2000);
const coordinate = between(-5000, 5000);
const length = positive(5000);
const order: Schema = { type: 'number' };
const color: Schema = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const flag: Schema = { type: 'boolean' };
const image = object({ $asset: text(200) }, ['$asset']);

const fontFamily: Schema = { enum: ['sans', 'serif', 'mono'] };
const fontSize = between(1, 1000, 'Points');
const align: Schema = { enum: ['left', 'center', 'right'] };

const paint = { fill: color, stroke: color, strokeWidth: between(0, 100) };
const boxed = { rotation: between(-360, 360, 'Degrees clockwise'), radius: between(0, 1000, 'Round corners') };

const element = (kind: string, properties: Schema, required: readonly string[] = []): Schema =>
  object(
    {
      kind: { const: kind },
      order,
      x: coordinate,
      y: coordinate,
      width: length,
      height: length,
      opacity: between(0, 1),
      ...properties,
    },
    ['kind', 'order', 'x', 'y', 'width', 'height', ...required],
  );

const margin = between(0, 2000);
const margins = object({ top: margin, right: margin, bottom: margin, left: margin }, [
  'top',
  'right',
  'bottom',
  'left',
]);

const labelGrid = {
  columns: { type: 'integer', minimum: 1, maximum: 50 },
  rows: { type: 'integer', minimum: 1, maximum: 100 },
  width: pageLength,
  height: pageLength,
  left: between(0, 2000),
  top: between(0, 2000),
  gapX: between(0, 2000),
  gapY: between(0, 2000),
};

/** Lengths and positions are in mm, which the widget's instructions say once for all of them. */
export const documentSchema: Schema = object(
  {
    pages: {
      type: 'object',
      maxProperties: 500,
      additionalProperties: object(
        {
          order,
          width: pageLength,
          height: pageLength,
          name: text(200),
          background: color,
          margins,
          labels: object(labelGrid, Object.keys(labelGrid)),
          elements: {
            type: 'object',
            maxProperties: 5000,
            additionalProperties: {
              oneOf: [
                element(
                  'text',
                  {
                    text: text(20_000),
                    fontFamily,
                    fontSize,
                    bold: flag,
                    italic: flag,
                    underline: flag,
                    color,
                    align,
                    verticalAlign: { enum: ['top', 'middle', 'bottom'] },
                    lineHeight: between(0.5, 5, 'Multiple of the font size'),
                    padding: between(0, 500),
                    ...paint,
                    ...boxed,
                  },
                  ['text'],
                ),
                element('image', { image, fit: { enum: ['contain', 'cover'] }, ...boxed }, ['image']),
                element('line', { width: coordinate, height: coordinate, stroke: color, strokeWidth: between(0, 100) }),
                element('rect', { ...paint, ...boxed }),
              ],
            },
          },
        },
        ['order', 'width', 'height', 'elements'],
      ),
    },
  },
  ['pages'],
);

/** One empty A4 page. */
export const initialData: DocumentData = { pages: { p1: { order: 1, ...PAGE_SIZES.a4, elements: {} } } };

/** The input of each action. */
export const actionSchemas = {
  add_page: object({
    size: { enum: Object.keys(PAGE_SIZES), description: 'Default: like the page before it' },
    orientation: { enum: ['portrait', 'landscape'] },
    width: { ...pageLength, description: 'Instead of size' },
    height: pageLength,
    name: text(200),
    after: text(200, 'Id of the page before it. Default: the last page'),
  }),
  fill_labels: object(
    {
      texts: {
        type: 'array',
        minItems: 1,
        maxItems: 2000,
        items: text(5000),
        description: 'One text per label. An empty text leaves its label free',
      },
      preset: { enum: Object.keys(LABEL_SHEETS) },
      grid: {
        ...object({ ...labelGrid, pageWidth: pageLength, pageHeight: pageLength }, ['columns', 'rows']),
        description:
          'Any other sheet, instead of preset. Default: A4, no gaps, centred; without width and height the labels share the page evenly',
      },
      skip: { type: 'integer', minimum: 0, description: 'Number of labels at the start that are already used' },
      fontSize: {
        ...fontSize,
        description: 'Points. Default: 11, or less if the longest text needs it, but at least 6',
      },
      fontFamily,
      bold: flag,
      align,
    },
    ['texts'],
  ),
  add_image: object({
    svg: text(500_000, 'SVG markup'),
    image: { ...image, description: 'An image that is already in the document, instead of svg' },
    page: text(200, 'Id. Default: the last page'),
    x: { ...coordinate, description: 'Default: in the middle' },
    y: coordinate,
    width: { ...length, description: 'With only one of width and height, the other follows' },
    height: length,
  }),
  check_layout: object({}),
} satisfies { [action: string]: Schema };
