import { isLabelPreset, LABEL_SHEETS, labelBox, resolveLabelSheet, type LabelPreset } from './labels';

const SHEETS = Object.entries(LABEL_SHEETS) as [LabelPreset, (typeof LABEL_SHEETS)[LabelPreset]][];

describe('label sheets', () => {
  it.each(SHEETS)('%s lies centred on its page', (_, sheet) => {
    const first = labelBox(sheet, 0);
    const last = labelBox(sheet, sheet.columns * sheet.rows - 1);
    const right = sheet.pageWidth - last.x - last.width;
    const bottom = sheet.pageHeight - last.y - last.height;
    expect(first).toMatchObject({ x: sheet.left, y: sheet.top });
    expect(Math.abs(right - first.x)).toBeLessThan(0.1);
    expect(Math.abs(bottom - first.y)).toBeLessThan(0.1);
  });

  // Distances between the left and top edges of two neighbours, as the makers print them on their templates.
  it.each([
    ['avery-l7160', 21, 66.04, 38.1],
    ['avery-l7163', 14, 101.6, 38.1],
    ['avery-l7165', 8, 101.6, 67.73],
    ['avery-l7651', 65, 40.64, 21.17],
    ['avery-5160', 30, 69.85, 25.4],
    ['avery-5163', 10, 106.36, 50.8],
    ['avery-5164', 6, 106.36, 84.67],
  ] as const)('%s has %d labels every %d x %d mm', (preset, count, across, down) => {
    const sheet = LABEL_SHEETS[preset];
    expect(sheet.columns * sheet.rows).toBe(count);
    expect(labelBox(sheet, 1).x - labelBox(sheet, 0).x).toBeCloseTo(across, 2);
    expect(labelBox(sheet, sheet.columns).y - labelBox(sheet, 0).y).toBeCloseTo(down, 2);
  });

  it('knows its presets', () => {
    expect(isLabelPreset('avery-l7160')).toBe(true);
    expect(isLabelPreset('toString')).toBe(false);
  });
});

describe('resolveLabelSheet', () => {
  it('shares an A4 page evenly when only columns and rows are given', () => {
    expect(resolveLabelSheet({ columns: 3, rows: 8 })).toEqual({
      pageWidth: 210,
      pageHeight: 297,
      columns: 3,
      rows: 8,
      width: 70,
      height: 37.13,
      left: 0,
      top: 0,
      gapX: 0,
      gapY: 0,
    });
  });

  it('centres labels of a given size', () => {
    const sheet = resolveLabelSheet({ columns: 2, rows: 4, width: 90, height: 60, gapX: 10, gapY: 5 });
    expect(sheet).toMatchObject({ left: 10, top: 21 });
  });

  it('subtracts margins and gaps when it works out the size', () => {
    const sheet = resolveLabelSheet({ columns: 2, rows: 2, left: 10, top: 20, gapX: 10, gapY: 7 });
    expect(sheet).toMatchObject({ width: 90, height: 125 });
  });

  it('says what is wrong if the labels do not fit', () => {
    expect(() => resolveLabelSheet({ columns: 3, rows: 7, width: 70, left: 5 })).toThrow(
      '3 labels across need 215 mm, but the page has 210 mm.',
    );
    expect(() => resolveLabelSheet({ columns: 1, rows: 2, top: 150 })).toThrow(
      'The margins and gaps leave no room for 2 labels down a page of 297 mm.',
    );
  });
});
