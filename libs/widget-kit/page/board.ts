import {
  UpmadeSelectionTool,
  UpmadeWidgetObject,
  UpmadeWorkspace,
  type UpmadeBaseObject,
  type UpmadeCore,
  type UpmadeViewport,
  type UpmadeWidgetRegistration,
  type UpmadeWidgetState,
} from '@upmade/core';
import { defineCustomElement } from '@upmade/engine/dist/components/upmade-engine.js';
import { h } from './dom.js';
import type { Network } from './network.js';
import { READ_ONLY_MESSAGE, REPORT_MESSAGE, type Report } from './reports.js';
import type { StoredWidget } from './settings.js';

defineCustomElement();

const WORKSPACE = 'widget';
/** Room around the widget, for its titlebar and handles. */
const MARGIN = 60;

export interface BoardOptions {
  /** Shown above the board and to others. */
  name: string;
  network: Network;
  onReport(report: Report): void;
}

/** A board with one widget. */
export class Board {
  readonly element: HTMLElement;
  readonly engine: HTMLUpmadeEngineElement;
  private readonly ready: Promise<void>;
  private readonly removed = new AbortController();

  constructor({ name, network, onReport }: BoardOptions) {
    this.engine = document.createElement('upmade-engine');
    Object.assign(this.engine, {
      editorId: name.toLowerCase().replaceAll(' ', '-'),
      user: { id: name, displayName: name },
      syncConfig: { providers: [network.provider] },
      workspaces: [new UpmadeWorkspace({ id: WORKSPACE, name: 'Widget' })],
      activeWorkspaceId: WORKSPACE,
      tools: [{ name: 'selection', tool: UpmadeSelectionTool }],
      isWatermarkVisible: false,
    });
    this.ready = new Promise<void>(resolve =>
      this.engine.addEventListener('isEngineReady', () => resolve(), { once: true }),
    ).then(() => this.engine.setActiveTool('selection'));
    this.element = h('section', { className: 'board', 'aria-label': name }, this.engine);
    new ResizeObserver(() => void this.fit()).observe(this.element);
    window.addEventListener(
      'message',
      ({ source, data }) => {
        if (data?.type === REPORT_MESSAGE && source && source === this.iframe?.contentWindow) {
          onReport(data.report as Report);
        }
      },
      { signal: this.removed.signal },
    );
  }

  /** The page comes with its own engine, so it can rely on what isn't public. */
  private get internals(): { core: UpmadeCore; viewport: UpmadeViewport } {
    return this.engine as never;
  }

  private get core(): UpmadeCore {
    return this.internals.core;
  }

  /** The widget on the board. It is another object after every change that comes from the other board. */
  get widget(): UpmadeWidgetObject | null {
    const objects = this.core?.store?.objects.allObjects() ?? [];
    return (objects.find(object => object instanceof UpmadeWidgetObject) as UpmadeWidgetObject | undefined) ?? null;
  }

  get state(): UpmadeWidgetState | 'missing' {
    return this.widget?.session.state ?? 'missing';
  }

  get canUndo(): boolean {
    return this.core.store.objects.canUndo();
  }

  get canRedo(): boolean {
    return this.core.store.objects.canRedo();
  }

  private get iframe(): HTMLIFrameElement | null {
    const { widget } = this;
    return widget?.isMounted ? widget.elementRef : null;
  }

  async register(registrations: UpmadeWidgetRegistration[]): Promise<void> {
    this.engine.widgets = registrations;
    await this.ready;
  }

  /** Puts a widget in the place of the one that is there. Nobody can undo that. */
  async show(widgetId: string, { data, dataVersion, ...stored }: StoredWidget): Promise<void> {
    await this.ready;
    const { objects } = this.core.store;
    await this.engine.removeObjects(objects.allObjects() as UpmadeBaseObject[]);
    const widget = UpmadeWidgetObject.create(this.core).deserialize<UpmadeWidgetObject>({
      ...stored,
      widgetId,
      data,
      dataVersion,
      workspaceId: WORKSPACE,
    });
    await this.engine.addObject(widget);
    objects.clearHistory();
    await this.center();
  }

  /** Shows the whole widget in the middle, at most in its real size. */
  async center(): Promise<void> {
    await this.ready;
    const { widget } = this;
    if (widget) {
      const { clientWidth, clientHeight } = this.element;
      const scale = Math.min(
        1,
        clientWidth / (widget.totalWidth + 2 * MARGIN),
        clientHeight / (widget.totalHeight + 2 * MARGIN),
      );
      await this.engine.setViewport(widget.centerX, widget.centerY, scale);
    }
  }

  private async fit(): Promise<void> {
    await this.ready;
    // The engine measures itself only when the window changes.
    this.internals.viewport.handleResize();
    await this.center();
  }

  onDataChange(listener: () => void): void {
    void this.ready.then(() => this.core.store.objects.onWidgetDataChange(listener));
  }

  async resize(size: { width: number; height: number }): Promise<void> {
    if (this.widget) {
      await this.engine.updateObject(this.widget, size);
      await this.center();
    }
  }

  async rename(name: string): Promise<void> {
    if (this.widget) {
      await this.engine.updateObject(this.widget, { name: name || undefined });
    }
  }

  /** Runs an action like the board does for agents and for the app. */
  async callAction(
    name: string,
    input: unknown,
    { caller, signal }: { caller: 'agent' | 'app'; signal: AbortSignal },
  ): Promise<unknown> {
    return this.widget!.session.callAction(name, input, { caller, signal });
  }

  /** Loads the widget's page again, also after the board has stopped it. */
  reload(): void {
    this.widget?.session.reload();
  }

  setReadOnly(readOnly: boolean): void {
    this.iframe?.contentWindow?.postMessage({ type: READ_ONLY_MESSAGE, readOnly }, '*');
  }

  remove(): void {
    this.removed.abort();
    this.element.remove();
  }
}
