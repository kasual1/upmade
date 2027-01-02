import { createDefinition } from '../__fixtures__/widget-board';
import { UpmadeWidgetTool } from '../classes/tools/widget-tool.class';
import { createWidgetToolbarItem } from './widget-toolbar-item.helper';

describe('createWidgetToolbarItem', () => {
  it('makes an item for all widgets, or for one', () => {
    expect(createWidgetToolbarItem()).toMatchObject({ type: 'tool', name: 'upmade.widgets', tool: UpmadeWidgetTool, label: 'toolbar.widgets' });
    const item = { type: 'tool', name: 'acme.checklist', tool: UpmadeWidgetTool, config: { widget: 'acme.checklist' } };
    expect(createWidgetToolbarItem('acme.checklist')).toEqual(item);
    expect(createWidgetToolbarItem(createDefinition())).toEqual(item);
  });
});
