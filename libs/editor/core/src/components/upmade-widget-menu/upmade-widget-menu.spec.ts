jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Method: () => () => {},
  Event: () => () => {},
}));

import { UpmadeWidgetMenu } from './upmade-widget-menu';

describe('UpmadeWidgetMenu', () => {
  let component: UpmadeWidgetMenu;
  let select: jest.Mock;

  const createWidget = (title: string, props: any = {}) => ({ id: title.toLowerCase(), title, description: `About ${title}`, icon: 'layoutTemplate', size: { width: 1, height: 1 }, isInsertable: true, ...props });
  const nine = ['Calendar', 'Chart', 'Map', 'Mind map', 'Note', 'Poll', 'Table', 'Timer', 'Vote'].map(title => createWidget(title));
  /** All rendered nodes with this tag. */
  const find = (tag: string, node: any = component.render()): any[] => {
    const children = (node?.$children$ ?? []).flatMap((child: any) => find(tag, child));
    return node?.$tag$ === tag ? [node, ...children] : children;
  };
  const shown = () => find('button').map(button => button.$attrs$['aria-label']);
  const search = (query: string) => find('input')[0].$attrs$.onInput({ target: { value: query } });

  beforeEach(() => {
    component = new UpmadeWidgetMenu();
    select = jest.fn();
    component.widgetSelect = { emit: select } as any;
  });

  it('shows icons as images or from the registry, and never as markup', () => {
    const image = 'data:image/svg+xml,%3Csvg/%3E';
    component.widgets = [createWidget('Poll'), createWidget('Map', { icon: image })];
    expect(find('upmade-icon').map(icon => icon.$attrs$.name)).toEqual(['layoutTemplate']);
    expect(find('img').map(img => img.$attrs$.src)).toEqual([image]);
  });

  it('emits the widget that is picked', () => {
    component.widgets = nine.slice(0, 2);
    find('button')[1].$attrs$.onClick({ detail: 1 });
    expect(select).toHaveBeenLastCalledWith({ widget: nine[1], isKeyboard: false });
    find('button')[1].$attrs$.onClick({ detail: 0 });
    expect(select).toHaveBeenLastCalledWith({ widget: nine[1], isKeyboard: true });
  });

  it('has a search field only for more than eight widgets', () => {
    component.widgets = nine.slice(0, 8);
    expect(find('input')).toEqual([]);
    component.widgets = nine;
    expect(find('input')).toHaveLength(1);

    search(' MAP');
    expect(shown()).toEqual(['Map', 'Mind map']);
    search('about vote');
    expect(shown()).toEqual(['Vote']);
  });

  it('picks the first result with Enter, but not while text is composed', () => {
    component.widgets = nine;
    search('map');
    const press = (props: any) => find('input')[0].$attrs$.onKeyDown({ key: 'Enter', preventDefault: jest.fn(), ...props });
    press({ isComposing: true });
    press({ keyCode: 229 });
    expect(select).not.toHaveBeenCalled();
    press({});
    expect(select).toHaveBeenCalledWith({ widget: nine[2], isKeyboard: true });

    select.mockClear();
    search('zzz');
    press({});
    expect(select).not.toHaveBeenCalled();
  });

  it('shows everything again after a reset', async () => {
    component.widgets = nine;
    search('map');
    await component.reset();
    expect(shown()).toHaveLength(9);
  });
});
