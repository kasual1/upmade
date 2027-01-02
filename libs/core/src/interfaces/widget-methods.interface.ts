import type { UpmadeWidgetCreateOptions, UpmadeWidgetObject } from '../classes/objects/widget-object.class';
import type { UpmadeWidgetActionInput, UpmadeWidgetActionName, UpmadeWidgetActionOutput, UpmadeWidgetDefinition, UpmadeWidgetPatch, UpmadeWidgetTypes } from './widget.interface';

/** What `callWidget` accepts: the widget's actions, or any name if its types aren't known. */
export type UpmadeWidgetCallableAction<T extends UpmadeWidgetTypes> = [UpmadeWidgetActionName<T>] extends [never] ? string : UpmadeWidgetActionName<T>;

/** What `exportWidget` accepts: the widget's exports, or any name if its types aren't known. */
export type UpmadeWidgetExportFormat<T extends UpmadeWidgetTypes> = [T['exports']] extends [string] ? T['exports'] : string;

/**
 * The methods for widgets that the engine and the editor share. Those that take a widget accept its object or ID. They
 * reject with an `UpmadeWidgetError`.
 */
export interface UpmadeWidgetMethods {
  addWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetDefinition<T> | string, options?: UpmadeWidgetCreateOptions<T>): Promise<UpmadeWidgetObject<T> | null>;
  updateWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> | string, patch: UpmadeWidgetPatch<T['data']>): Promise<void>;
  callWidget<T extends UpmadeWidgetTypes, K extends UpmadeWidgetCallableAction<T>>(
    widget: UpmadeWidgetObject<T> | string,
    action: K,
    input: UpmadeWidgetActionInput<T, K>,
    options?: { signal?: AbortSignal },
  ): Promise<UpmadeWidgetActionOutput<T, K>>;
  exportWidget<T extends UpmadeWidgetTypes>(widget: UpmadeWidgetObject<T> | string, format: UpmadeWidgetExportFormat<T>): Promise<File>;
}
