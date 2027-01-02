import { Validator } from '@cfworker/json-schema';
import { validateWidgetConfig, type UpmadeWidgetAction } from '@upmade/widget';
import { exports as entries } from '../package.json';
import { documentWidget } from '../widget.config';
import { LOCALES } from './locales';

describe('documentWidget', () => {
  it('follows the format', () => {
    expect(validateWidgetConfig(documentWidget, { official: true })).toEqual([]);
  });

  it('can be found by tools that use require()', () => {
    expect(entries['.']).toHaveProperty('default', './dist/index.js');
  });

  it('is described in the languages of the interface', () => {
    const languages = Object.keys(LOCALES).sort();
    expect(Object.keys(documentWidget.title).sort()).toEqual(languages);
    expect(Object.keys(documentWidget.description).sort()).toEqual(languages);
  });

  it.each(Object.entries(documentWidget.actions as { [name: string]: UpmadeWidgetAction }))(
    'has valid examples for %s',
    (_, { inputSchema, examples = [] }) => {
      const validator = new Validator(structuredClone(inputSchema), '2020-12');
      expect(examples.map(example => validator.validate(example).errors)).toEqual(examples.map(() => []));
    },
  );

  it('explains a patch that the data accepts', () => {
    const { schema } = documentWidget.data;
    const example = JSON.parse(documentWidget.agents!.instructions!.split('\n').at(-1)!);
    const data = { pages: { p1: { ...documentWidget.data.initial.pages.p1, ...example.pages.p1 } } };
    expect(new Validator(structuredClone(schema), '2020-12').validate(data).errors).toEqual([]);
  });
});
