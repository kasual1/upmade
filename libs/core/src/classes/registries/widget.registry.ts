import { UpmadeWidgetInfoHelper } from '../../helpers/widget-info.helper';
import type { UpmadeWidgetDefinition, UpmadeWidgetInfo, UpmadeWidgetOptions, UpmadeWidgetServiceContext } from '../../interfaces/widget.interface';
import { UPMADE_WIDGET_API_VERSION, UPMADE_WIDGET_BRAND } from '../../interfaces/widget-protocol.interface';
import type { UpmadeCore } from '../core/core.class';

/** A lowercase host name with an optional port. Anything else could say more than one server in a content security policy. */
const HOST = /^(?=[^:]{1,253}(?::|$))[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/;
const MAX_PORT = 65535;

/** A function of the app that a widget may call. */
export type UpmadeWidgetService = (input: unknown, context: UpmadeWidgetServiceContext) => unknown;

/** A widget of the `widgets` prop that passed all checks. */
export interface UpmadeRegisteredWidget {
  readonly definition: UpmadeWidgetDefinition;
  readonly options: UpmadeWidgetOptions;
  /** The servers it declares and the app approved. */
  readonly approvedHosts: readonly string[];
  /** The services it declares and the app provides, by name. */
  readonly services: ReadonlyMap<string, UpmadeWidgetService>;
}

/**
 * The widgets of one editor. Reads the engine's `widgets` every time, so a changed prop needs no update call, and
 * checks an entry again only when it is another object.
 *
 * A registered widget gets nothing but its own data. What else it asks for, and every registration that can't be used,
 * is reported once in the console.
 */
export class UpmadeWidgetRegistry {
  private _registrations: readonly unknown[] = [];
  private _widgets = new Map<string, UpmadeRegisteredWidget>();
  /** Ids of widgets made for a later version of the widget format. */
  private _tooNew = new Set<string>();
  private readonly _reported = new Set<string>();

  constructor(private readonly _core: UpmadeCore) {}

  /** All usable widgets in the order of the prop. */
  getAll(): UpmadeRegisteredWidget[] {
    return Array.from(this.read().values());
  }

  /** All usable widgets as menus show them, in the editor's language. */
  getInfos(): UpmadeWidgetInfo[] {
    return this.getAll().map(widget => UpmadeWidgetInfoHelper.describe(widget, this._core.localizationManager.currentLocale));
  }

  get(id: string): UpmadeRegisteredWidget | undefined {
    return this.read().get(id);
  }

  /** Whether the widget is registered, but made for a later version of Upmade. */
  needsNewerVersion(id: string): boolean {
    this.read();
    return this._tooNew.has(id);
  }

  private read(): Map<string, UpmadeRegisteredWidget> {
    const { widgets } = this._core.engine;
    const registrations: readonly unknown[] = Array.isArray(widgets) ? widgets : [];
    const isUnchanged = registrations.length === this._registrations.length && registrations.every((registration, index) => registration === this._registrations[index]);
    if (!isUnchanged) {
      this._registrations = [...registrations];
      this._widgets = new Map();
      this._tooNew = new Set();
      registrations.forEach((registration, index) => this.register(registration, index));
    }
    return this._widgets;
  }

  private register(registration: unknown, index: number): void {
    const options = this.toOptions(registration);
    if (!options) {
      this.report('error', `widgets[${index}] is not a widget. Pass what defineWidget() of @upmade/widget returned, or { widget, network, services } with it.`);
      return;
    }

    const definition = options.widget;
    const name = `Widget "${definition.id}"`;
    if (!(definition.apiVersion <= UPMADE_WIDGET_API_VERSION)) {
      this._tooNew.add(definition.id);
      this.report(
        'error',
        `${name} is made for version ${definition.apiVersion} of the widget format. This version of Upmade supports version ${UPMADE_WIDGET_API_VERSION}. Update the @upmade packages.`,
      );
      return;
    }
    if ('entry' in definition || typeof definition.content !== 'function') {
      this.report('error', `${name} isn't built. Run "upmade-widget build" in its folder and import it from "dist".`);
      return;
    }
    if (this._widgets.has(definition.id)) {
      this.report('error', `${name} is registered more than once. The first one is used. Remove the others, or give them their own ids.`);
      return;
    }

    this._widgets.set(definition.id, {
      definition,
      options,
      approvedHosts: this.approveHosts(name, options),
      services: this.approveServices(name, options),
    });
  }

  private toOptions(registration: unknown): UpmadeWidgetOptions | undefined {
    if (isDefinition(registration)) {
      return { widget: registration };
    }
    const widget = (registration as UpmadeWidgetOptions | null | undefined)?.widget;
    return isDefinition(widget) ? (registration as UpmadeWidgetOptions) : undefined;
  }

  private approveHosts(name: string, options: UpmadeWidgetOptions): string[] {
    const declared = options.widget.permissions?.network ?? [];
    const approved = new Set<string>();
    for (const host of options.network ?? []) {
      if (!isHost(host)) {
        this.report('warn', `${name} can't be given access to "${host}". Use a plain lowercase host name with an optional port, such as "api.acme.com".`);
      } else if (!declared.some(server => server.host === host)) {
        this.report('warn', `${name} doesn't ask for access to ${host}, so it doesn't get it. Remove it from "network".`);
      } else {
        approved.add(host);
      }
    }
    const missing = declared.filter(server => !approved.has(server.host));
    if (missing.length > 0) {
      const reasons = missing.map(server => `\n- ${server.host}: ${server.reason}`).join('');
      const hosts = missing.map(server => `'${server.host}'`).join(', ');
      this.report('warn', `${name} runs without access to these servers:${reasons}\nTo allow it, register the widget as { widget, network: [${hosts}] }.`);
    }
    return Array.from(approved);
  }

  private approveServices(name: string, options: UpmadeWidgetOptions): Map<string, UpmadeWidgetService> {
    const declared = new Map<string, { reason: string }>(Object.entries(options.widget.permissions?.services ?? {}));
    const provided = new Map<string, UpmadeWidgetService>();
    for (const [service, run] of Object.entries(options.services ?? {})) {
      if (!declared.has(service)) {
        this.report('warn', `${name} doesn't use the service "${service}". Remove it from "services".`);
      } else if (typeof run === 'function') {
        provided.set(service, run as UpmadeWidgetService);
      }
    }
    const missing = Array.from(declared).filter(([service]) => !provided.has(service));
    if (missing.length > 0) {
      const reasons = missing.map(([service, { reason }]) => `\n- ${service}: ${reason}`).join('');
      const functions = missing.map(([service]) => `'${service}': async input => { ... }`).join(', ');
      this.report('warn', `${name} runs without these services:${reasons}\nTo provide them, register the widget as { widget, services: { ${functions} } }.`);
    }
    return provided;
  }

  private report(level: 'warn' | 'error', message: string): void {
    if (!this._reported.has(message)) {
      this._reported.add(message);
      console[level](`[Upmade] ${message}`);
    }
  }
}

/** Recognises the definitions of every copy of @upmade/widget. */
function isDefinition(value: unknown): value is UpmadeWidgetDefinition {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { [key: symbol]: unknown })[Symbol.for(UPMADE_WIDGET_BRAND)] === true &&
    typeof (value as UpmadeWidgetDefinition).id === 'string'
  );
}

function isHost(value: unknown): value is string {
  return typeof value === 'string' && HOST.test(value) && Number(value.split(':')[1] ?? 1) <= MAX_PORT;
}
