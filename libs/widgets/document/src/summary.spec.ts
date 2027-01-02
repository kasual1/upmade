import { PAGE_SIZES } from './layout';
import { LABEL_SHEETS } from './labels';
import { initialData } from './schema';
import { describeDocument } from './summary';
import type { DocumentElement, DocumentPage } from './types';

const page = (order: number, extra: Partial<DocumentPage> = {}): DocumentPage => ({
  order,
  ...PAGE_SIZES.a4,
  elements: {},
  ...extra,
});

describe('describeDocument', () => {
  it('names the pages in their order, with their ids and contents', () => {
    const box = { order: 1, x: 0, y: 0, width: 10, height: 10 };
    const elements: { [id: string]: DocumentElement } = {
      a: { ...box, kind: 'text', text: 'Hello' },
      b: { ...box, kind: 'rect' },
      c: { ...box, kind: 'line' },
    };
    const { pageWidth, pageHeight, ...labels } = LABEL_SHEETS['avery-5160'];
    const pages = {
      sheet: page(2, { width: pageWidth, height: pageHeight, labels }),
      cover: page(1, { width: 297, height: 210, elements }),
      card: page(3, { width: 85, height: 55 }),
    };
    expect(describeDocument({ pages })).toBe(
      '3 pages. Page 1 (cover): A4 landscape, 1 text, 2 shapes. Page 2 (sheet): Letter, sheet of 3 x 10 labels, empty. Page 3 (card): 85 x 55 mm, empty.',
    );
    expect(describeDocument(initialData)).toBe('1 page. Page 1 (p1): A4, empty.');
  });

  it('counts the pages that it leaves out', () => {
    const pages = Object.fromEntries(Array.from({ length: 6 }, (_, index) => [`p${index}`, page(index)]));
    expect(describeDocument({ pages })).toMatch(/^6 pages\. .*\(p3\): A4, empty\. And 2 more pages\.$/);
  });
});
