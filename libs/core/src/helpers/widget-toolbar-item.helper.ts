import { UpmadeWidgetTool } from '../classes/tools/widget-tool.class';
import type { UpmadeToolbarItem } from '../interfaces/toolbar-item.interface';
import type { UpmadeWidgetDefinition } from '../interfaces/widget.interface';

/**
 * A toolbar item that places one widget, or any of those that the insert menus offer when `widget` is omitted. It shows
 * the widget's icon and title, or a menu when there are several, and is hidden while there is nothing to place.
 */
export function createWidgetToolbarItem(widget?: UpmadeWidgetDefinition | string): UpmadeToolbarItem {
  if (widget === undefined) {
    return { type: 'tool', name: 'upmade.widgets', tool: UpmadeWidgetTool, icon: 'layoutTemplate', label: 'toolbar.widgets' };
  }
  const id = typeof widget === 'string' ? widget : widget.id;
  return { type: 'tool', name: id, tool: UpmadeWidgetTool, config: { widget: id } };
}
