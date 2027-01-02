jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Method: () => () => {},
  Listen: () => () => {},
  Event: () => () => {},
  Element: () => () => {},
}));

import { UpmadeIconRegistry, createWidgetToolbarItem } from '@upmade/core';
import { UpmadeToolbar } from './upmade-toolbar';

describe('UpmadeToolbar: widgets', () => {
  let component: UpmadeToolbar;
  let tool: any;
  let setActiveTool: jest.Mock;
  let insertWidget: jest.Mock;

  const image = 'data:image/png;base64,AA==';
  const checklist = { id: 'acme.checklist', title: 'Checklist', description: 'Tasks', icon: 'layoutTemplate', size: { width: 320, height: 400 }, isInsertable: true };
  const poll = { ...checklist, id: 'acme.poll', title: 'Poll', icon: image };
  const hidden = { ...checklist, id: 'acme.hidden', title: 'Hidden', isInsertable: false };

  const find = (tag: string, node: any = component.render()): any[] => {
    const children = (node?.$children$ ?? []).flatMap((child: any) => find(tag, child));
    return node?.$tag$ === tag ? [node, ...children] : children;
  };
  const button = () => find('button').find(node => node.$attrs$['data-testid']?.startsWith('tool-'));
  const show = async (item: any) => {
    component.toolbarItems = [item];
    await (component as any).initializeTools();
    setActiveTool.mockClear();
  };

  beforeEach(async () => {
    component = new UpmadeToolbar();
    component.host = { shadowRoot: null } as any;
    tool = { toolType: 'widget', widget: '' };
    setActiveTool = jest.fn().mockResolvedValue(undefined);
    insertWidget = jest.fn().mockResolvedValue({});
    component.upmadeEngine = { getTool: async () => tool, setActiveTool, insertWidget } as any;
    component.terms = { 'toolbar.widgets': 'Widżety' };
    (globalThis as any).document ??= { dispatchEvent: () => true };
    await show(createWidgetToolbarItem());
  });

  it('has nothing to show without a widget that can be inserted', () => {
    expect(button()).toBeUndefined();
    component.widgets = [hidden];
    expect(button()).toBeUndefined();
  });

  it('shows the only widget as a button that places it', async () => {
    component.widgets = [hidden, poll];
    expect(button().$attrs$).toMatchObject({ 'aria-label': 'Poll', 'title': 'Poll' });
    expect(find('img')[0].$attrs$.src).toBe(image);

    await button().$attrs$.onClick({ detail: 1 });
    expect(tool.widget).toBe('acme.poll');
    expect(setActiveTool).toHaveBeenCalledWith('upmade.widgets');
  });

  it('shows several widgets in a menu', async () => {
    component.widgets = [checklist, poll, hidden];
    expect(button().$attrs$).toMatchObject({ 'aria-label': 'Widżety', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    find('upmade-tooltip')[0].$attrs$.onTooltipOpened();
    expect(button().$attrs$['aria-expanded']).toBe('true');

    const [menu] = find('upmade-widget-menu');
    expect(menu.$attrs$.widgets).toEqual([checklist, poll]);
    await menu.$attrs$.onWidgetSelect({ detail: { widget: checklist, isKeyboard: false } });
    expect(tool.widget).toBe('acme.checklist');
    expect(setActiveTool).toHaveBeenCalledWith('upmade.widgets');
  });

  it('inserts a widget that is picked with the keyboard at once', async () => {
    component.widgets = [poll];
    await button().$attrs$.onClick({ detail: 0 });
    component.widgets = [checklist, poll];
    await find('upmade-widget-menu')[0].$attrs$.onWidgetSelect({ detail: { widget: checklist, isKeyboard: true } });
    expect(insertWidget.mock.calls).toEqual([['acme.poll'], ['acme.checklist']]);
    expect(setActiveTool).not.toHaveBeenCalled();
  });

  it('starts with the first other tool if none is the default', async () => {
    const pen = { type: 'tool', name: 'pen', tool: { toolType: 'brush' }, icon: 'pen' };
    component.upmadeEngine!.getTool = async (name: string) => (name === 'pen' ? pen.tool : tool) as any;
    component.toolbarItems = [createWidgetToolbarItem(), pen as any];
    await (component as any).initializeTools();
    expect(setActiveTool.mock.calls).toEqual([['pen']]);
  });

  it('changes with the widgets without touching the active tool', () => {
    component.widgets = [checklist];
    const { activeControl, internalToolbar } = component;
    component.widgets = [{ ...checklist, title: 'Liste' }];
    expect(button().$attrs$['aria-label']).toBe('Liste');
    component.widgets = [checklist, poll];
    expect(find('upmade-widget-menu')).toHaveLength(1);
    expect(component.activeControl).toBe(activeControl);
    expect(component.internalToolbar).toBe(internalToolbar);
    expect(setActiveTool).not.toHaveBeenCalled();
  });

  it('shows an item for one widget also if the menus leave it out, with its own look if it has one', async () => {
    component.widgets = [checklist, { ...hidden, icon: image }];
    await show(createWidgetToolbarItem('acme.hidden'));
    expect(button().$attrs$['aria-label']).toBe('Hidden');
    expect(find('img')).toHaveLength(1);

    await show({ ...createWidgetToolbarItem('acme.hidden'), icon: 'shapes', label: 'My label' });
    expect(button().$attrs$['aria-label']).toBe('My label');
    expect(find('img')).toHaveLength(0);
    expect(UpmadeIconRegistry.has(find('upmade-icon')[0].$attrs$.name)).toBe(true);

    await show(createWidgetToolbarItem('acme.removed'));
    expect(button()).toBeUndefined();
  });

  it('names other tools as before, or with their label', async () => {
    tool = { toolType: 'brush' };
    await show({ type: 'tool', name: 'pen', tool, icon: 'pen' });
    expect(button().$attrs$['aria-label']).toBe('Pen');
    expect(button().$attrs$.title).toBeUndefined();
    await show({ type: 'tool', name: 'pen', tool, iconSrc: image, label: 'Felt pen' });
    expect(button().$attrs$).toMatchObject({ 'aria-label': 'Felt pen', 'title': 'Felt pen' });
    expect(find('img')[0].$attrs$.src).toBe(image);
  });
});
