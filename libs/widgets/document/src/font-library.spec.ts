import { FontLibrary } from './font-library';
import { registerFont } from './fonts';
import { measureTexts } from './measure';
import type { DocumentText } from './types';

jest.mock('./measure', () => ({
  measureTexts: jest.fn((texts: DocumentText[]) =>
    texts.map(({ text }) => ({ runs: [{ text, x: 0, y: 0 }], height: 5, overflows: false, missing: [] })),
  ),
}));
jest.mock('./fonts', () => ({
  ...jest.requireActual('./fonts'),
  registerFont: jest.fn(async () => undefined),
  readFontCoverage: () => () => true,
}));

const text = (value: string, style: Partial<DocumentText> = {}): DocumentText => ({
  kind: 'text',
  order: 1,
  x: 0,
  y: 0,
  width: 50,
  height: 10,
  text: value,
  ...style,
});

describe('FontLibrary', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads each font once, when a text needs it', async () => {
    const load = jest.fn(async () => new Uint8Array(4));
    const fonts = new FontLibrary(load);
    await Promise.all([fonts.loadFor([text('a'), text('b'), text('c', { bold: true })]), fonts.load('sans-regular')]);
    expect(load.mock.calls).toEqual([['sans-regular'], ['sans-bold']]);
    expect(registerFont).toHaveBeenCalledTimes(2);
  });

  it('tries again after a failure', async () => {
    const load = jest.fn(async () => new Uint8Array(4)).mockRejectedValueOnce(new Error('Offline'));
    const fonts = new FontLibrary(load);
    await expect(fonts.load('mono-regular')).rejects.toThrow('Offline');
    await expect(fonts.load('mono-regular')).resolves.toHaveLength(4);
  });

  it('measures only the texts that changed', async () => {
    const fonts = new FontLibrary(async () => new Uint8Array(4));
    const [first, second, changed] = [text('a'), text('b'), text('c')];
    const data = (...texts: DocumentText[]) => ({
      pages: { p1: { order: 1, width: 210, height: 297, elements: Object.fromEntries(texts.entries()) } },
    });
    await fonts.measureAll(data(first, second));
    const measured = await fonts.measureAll(data(first, changed));
    expect(jest.mocked(measureTexts).mock.calls.map(([texts]) => texts)).toEqual([[first, second], [changed]]);
    expect([...measured.keys()]).toEqual([first, changed]);
    expect(measured.get(changed)!.runs[0].text).toBe('c');
  });
});
