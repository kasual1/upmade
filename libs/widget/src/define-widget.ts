import { UPMADE_WIDGET_API_VERSION, UPMADE_WIDGET_BRAND } from './protocol';
import type { UpmadeWidgetBuiltConfig, UpmadeWidgetConfig, UpmadeWidgetDefinition, UpmadeWidgetTypes } from './types';

/** Freezes plain objects and arrays. Vue's `ref()` leaves frozen objects alone. */
function deepFreeze(value: unknown): void {
  if (typeof value === 'object' && value !== null && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
}

/**
 * Describes a widget. Export the result from `widget.config.ts`:
 *
 * ```ts
 * export const checklistWidget = defineWidget<Checklist>({
 *   id: 'acme.checklist',
 *   title: 'Checklist',
 *   description: 'A list of tasks to tick off.',
 *   size: { width: 320, height: 400 },
 *   entry: './src/main.ts',
 *   data: { version: 1, schema: { type: 'object' }, initial: { title: 'To do', items: {} } },
 * });
 * ```
 *
 * `upmade-widget build` calls it again with an `UpmadeWidgetBuiltConfig`, where loaders replace `entry` and the paths
 * in `resources`. An app registers that built widget; until then, loading the widget's code fails with an explanation.
 */
export function defineWidget<T extends UpmadeWidgetTypes>(config: UpmadeWidgetConfig<T>): UpmadeWidgetDefinition<T> {
  const notBuilt = {
    version: '0.0.0',
    content: () =>
      Promise.reject(
        new Error(`[Upmade widget] "${config.id}" isn't built. Run "upmade-widget build" and import it from dist.`),
      ),
  };
  const definition = {
    apiVersion: UPMADE_WIDGET_API_VERSION,
    ...('content' in config ? undefined : notBuilt),
    ...(config as UpmadeWidgetConfig<T> | UpmadeWidgetBuiltConfig<T>),
  };
  Object.defineProperty(definition, Symbol.for(UPMADE_WIDGET_BRAND), { value: true });
  deepFreeze(definition);
  return definition as unknown as UpmadeWidgetDefinition<T>;
}

/** Whether `value` comes from `defineWidget`, also from another copy of this package. */
export function isWidgetDefinition(value: unknown): value is UpmadeWidgetDefinition {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { [key: symbol]: unknown })[Symbol.for(UPMADE_WIDGET_BRAND)] === true
  );
}
