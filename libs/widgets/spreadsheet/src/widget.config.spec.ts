import { Validator } from '@cfworker/json-schema';
import { validateWidgetConfig, type UpmadeWidgetAction } from '@upmade/widget';
import { exports as entries } from '../package.json';
import { spreadsheetWidget } from '../widget.config';
import { LOCALES } from './locales';

const actions = Object.entries(spreadsheetWidget.actions as { [name: string]: UpmadeWidgetAction });

describe('spreadsheetWidget', () => {
  it('follows the format', () => {
    expect(validateWidgetConfig(spreadsheetWidget, { official: true })).toEqual([]);
  });

  it('can be found by tools that use require()', () => {
    expect(entries['.']).toHaveProperty('default', './dist/index.js');
  });

  it('is described in the languages of the interface', () => {
    const languages = Object.keys(LOCALES).sort();
    for (const texts of [spreadsheetWidget.title, spreadsheetWidget.description, ...actions.map(([, { title }]) => title)]) {
      expect(Object.keys(texts as object).sort()).toEqual(languages);
    }
  });

  it.each(actions)('has valid examples for %s', (_, { inputSchema, examples = [] }) => {
    const validator = new Validator(structuredClone(inputSchema), '2020-12');
    expect(examples.length).toBeGreaterThan(0);
    expect(examples.map(example => validator.validate(example).errors)).toEqual(examples.map(() => []));
  });
});

describe('locales', () => {
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

  it.each(Object.entries(LOCALES))('has all texts in %s', (_, texts) => {
    expect(Object.keys(texts)).toEqual(Object.keys(LOCALES.en));
    for (const [name, text] of Object.entries(texts)) {
      expect(text.trim()).not.toBe('');
      expect(placeholders(text)).toEqual(placeholders(LOCALES.en[name as keyof typeof texts]));
    }
  });
});
