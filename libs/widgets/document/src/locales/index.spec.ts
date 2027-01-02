import { fillIn, findTexts, LOCALES } from './index';

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('locales', () => {
  it.each(Object.entries(LOCALES))('%s has every text, with the same placeholders', (_, texts) => {
    expect(Object.keys(texts).sort()).toEqual(Object.keys(LOCALES.en).sort());
    for (const [name, english] of Object.entries(LOCALES.en)) {
      const text = texts[name as keyof typeof texts];
      expect(text.trim()).not.toBe('');
      expect({ [name]: placeholders(text) }).toEqual({ [name]: placeholders(english) });
    }
  });

  it('finds the language of a region and falls back to English', () => {
    expect(findTexts('de-AT')).toBe(LOCALES.de);
    expect(findTexts('pt-BR')).toBe(LOCALES.pt);
    expect(findTexts('ja')).toBe(LOCALES.en);
  });

  it('fills in values', () => {
    expect(fillIn('{labels} on {pages}, {labels}', { labels: 3, pages: 1 })).toBe('3 on 1, 3');
  });
});
