import { createNames } from './names.js';

const fail = (...args: Parameters<typeof createNames>): string[] => {
  try {
    createNames(...args);
  } catch (error) {
    return [...(error as { problems: string[] }).problems];
  }
  throw new Error('It did not fail.');
};

describe('createNames', () => {
  it.each([
    ['acme-widget-checklist', 'acme-widget-checklist', 'acme.checklist', 'Checklist', 'checklistWidget'],
    ['acme-label-maker', 'acme-label-maker', 'acme.label-maker', 'Label maker', 'labelMakerWidget'],
    ['My Widget Übersicht 2', 'my-widget-ubersicht-2', 'my.ubersicht-2', 'Ubersicht 2', 'ubersicht2Widget'],
    ['2026-acme-7-top_10', '2026-acme-7-top_10', 'acme.top-10', 'Top 10', 'top10Widget'],
    ['acme-10', 'acme-10', 'my.acme-10', 'Acme 10', 'acme10Widget'],
    ['checklist', 'checklist', 'my.checklist', 'Checklist', 'checklistWidget'],
    ['upmade-widget-checklist', 'upmade-widget-checklist', 'my.checklist', 'Checklist', 'checklistWidget'],
  ])('makes everything from the folder %s', (folder, name, id, title, exportName) => {
    expect(createNames({}, folder)).toEqual({ name, id, title, exportName });
  });

  it.each([
    ['@acme/checklist', 'acme.checklist'],
    ['@acme/widget-checklist', 'acme.checklist'],
    ['@acme/label-maker-widget', 'acme.label-maker'],
    ['@upmade/widget-checklist', 'upmade.checklist'],
  ])('makes the id from the name %s', (name, id) => {
    expect(createNames({ name }, 'folder')).toMatchObject({ name, id });
  });

  it('keeps what is given', () => {
    expect(createNames({ id: 'acme.tools.pick-a-widget', title: "Anna's picks" }, 'picks')).toEqual({
      name: 'picks',
      id: 'acme.tools.pick-a-widget',
      title: "Anna's picks",
      exportName: 'pickAWidget',
    });
    expect(createNames({ id: 'acme.widget' }, 'picks').exportName).toBe('widget');
    expect(createNames({ id: 'acme.a--1-' }, 'picks').exportName).toBe('a1Widget');
  });

  it('explains what is wrong', () => {
    expect(fail({}, '…')).toEqual(['The folder "…" gives no name for the package. Pass one with --name.']);
    expect(fail({ name: 'Acme' }, 'a')).toEqual(['"Acme" can\'t be the name of an npm package.']);
    expect(fail({ name: '123' }, 'a')).toEqual([
      'The name "123" gives no id for the widget. Pass one with --id, such as acme.checklist.',
    ]);
    expect(fail({ id: 'checklist', title: ' ' }, 'a')).toEqual([
      'id must be lowercase and have a dot, such as "acme.checklist".',
      'title must be a text.',
    ]);
    expect(fail({ id: 'upmade.checklist' }, 'a')).toEqual(['id must not start with "upmade.".']);
  });
});
