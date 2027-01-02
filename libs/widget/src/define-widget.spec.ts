import { defineWidget, isWidgetDefinition } from './define-widget';
import { checklistConfig, type Checklist } from './test-utils/checklist';
import type { UpmadeWidgetBuiltConfig, UpmadeWidgetConfig } from './types';

const { entry: _entry, resources: _resources, ...rest } = checklistConfig;
const builtConfig: UpmadeWidgetBuiltConfig<Checklist> = {
  ...rest,
  version: '1.2.3',
  content: async () => ({ script: 'export {}', css: '' }),
  resources: { words: async () => 'a b', code: async () => new Uint8Array([1]) },
};
const defineBuilt = (config: UpmadeWidgetBuiltConfig<Checklist>) =>
  defineWidget(config as unknown as UpmadeWidgetConfig<Checklist>);

describe('defineWidget', () => {
  it('stamps the format version and brands the definition without a visible property', () => {
    const definition = defineBuilt(builtConfig);
    expect(definition).toEqual({ ...builtConfig, apiVersion: 1 });
    expect(Object.keys(definition)).not.toContain('Symbol(upmade.widget)');
    expect((definition as any)[Symbol.for('upmade.widget')]).toBe(true);
    expect(isWidgetDefinition(definition)).toBe(true);
  });

  it('keeps the format version a widget was built for', () => {
    expect(defineBuilt({ ...builtConfig, apiVersion: 0 }).apiVersion).toBe(0);
  });

  it('freezes everything', () => {
    const definition = defineBuilt(builtConfig);
    for (const part of [
      definition,
      definition.data.initial.items,
      definition.actions!.add_items.inputSchema,
      definition.resources,
    ]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
  });

  it('keeps the paths of an author’s definition for the kit and explains that it isn’t built', async () => {
    const definition = defineWidget(checklistConfig);
    expect(definition).toMatchObject({ entry: './src/main.ts', resources: { words: './src/words.txt' } });
    expect(isWidgetDefinition(definition)).toBe(true);
    await expect(definition.content()).rejects.toThrow('"acme.checklist" isn\'t built');
  });
});

describe('isWidgetDefinition', () => {
  it.each([[null], [undefined], ['acme.checklist'], [{}], [checklistConfig], [() => 1]])('is false for %p', value => {
    expect(isWidgetDefinition(value)).toBe(false);
  });

  it('accepts a definition from another copy of the package', () => {
    expect(isWidgetDefinition({ [Symbol.for('upmade.widget')]: true })).toBe(true);
  });
});
