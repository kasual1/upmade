import { LocalizationHelper } from './localization.helper';

describe('LocalizationHelper', () => {
  describe('resolveText', () => {
    const text = { en: 'List', de: 'Liste' };

    it.each([
      ['de', 'Liste'],
      ['de-AT', 'Liste'],
      ['fr', 'List'],
      ['constructor', 'List'],
    ])('resolves %s to %s', (locale, expected) => {
      expect(LocalizationHelper.resolveText(text, locale)).toBe(expected);
    });

    it('returns a text without translations as it is', () => {
      expect(LocalizationHelper.resolveText('List', 'de')).toBe('List');
    });
  });

  describe('interpolate', () => {
    it('should return the template unchanged when no vars are provided', () => {
      expect(LocalizationHelper.interpolate('Hello world')).toBe('Hello world');
    });

    it('should replace a single placeholder', () => {
      expect(LocalizationHelper.interpolate('Hello {name}', { name: 'Ada' })).toBe('Hello Ada');
    });

    it('should replace multiple placeholders', () => {
      expect(LocalizationHelper.interpolate('{greeting}, {name}', { greeting: 'Hi', name: 'Ada' })).toBe('Hi, Ada');
    });

    it('should coerce numeric values to strings', () => {
      expect(LocalizationHelper.interpolate('Count: {count}', { count: 5 })).toBe('Count: 5');
    });

    it('should leave unknown placeholders untouched', () => {
      expect(LocalizationHelper.interpolate('Hello {name}', { other: 'x' })).toBe('Hello {name}');
    });
  });
});
