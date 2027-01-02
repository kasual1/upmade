import type { UpmadeWidgetDefinition, UpmadeWidgetTypes } from '@upmade/widget';

type Services<T> = T extends { services?: infer S extends object } ? S : {};
type Input<V> = V extends { input: infer I } ? I : {};
type Output<V> = V extends { output: infer O } ? O : void;

/** What a service learns about the call. */
export interface UpmadeWidgetDevServiceContext {
  /** The widget on the board that calls the service. */
  objectId: string;
  /** Who started it: the person using the widget, or an action that an agent or the app runs. */
  caller: 'user' | 'agent' | 'app';
  signal: AbortSignal;
}

/** What an app would register the widget with. */
export interface UpmadeWidgetDevOptions<T extends UpmadeWidgetTypes> {
  widget: UpmadeWidgetDefinition<T>;
  /** The servers it may reach. Only those in its `permissions` can be approved. */
  network?: readonly string[];
  /** Stand-ins for the app's services. They run in the page of the board, not in the widget. */
  services?: {
    [K in keyof Services<T>]?: (
      input: Input<Services<T>[K]>,
      context: UpmadeWidgetDevServiceContext,
    ) => Output<Services<T>[K]> | Promise<Output<Services<T>[K]>>;
  };
}

/**
 * Says what a widget may use in `upmade-widget dev`. Export the result from `widget.dev.ts`, next to
 * `widget.config.ts`. It takes what an app passes to Upmade too.
 *
 * ```ts
 * export default defineDev({
 *   widget: ratesWidget,
 *   network: ['api.acme.com'],
 *   services: { 'currency-rates': async ({ base }) => ({ usd: base === 'EUR' ? 1.08 : 1 }) },
 * });
 * ```
 */
export const defineDev = <T extends UpmadeWidgetTypes>(options: UpmadeWidgetDevOptions<T>): UpmadeWidgetDevOptions<T> =>
  options;
