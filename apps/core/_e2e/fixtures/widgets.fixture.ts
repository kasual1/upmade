import { expect, type FrameLocator, type Locator } from '@playwright/test';
import { EditorPage, test as base } from './editor.fixture';

export const CHECKLIST = 'acme.checklist';

export interface ChecklistData {
  title: string;
  items: Record<string, { text: string; done: boolean; order: number }>;
}

/** A checklist with one open task for each text. Their IDs are `item-0`, `item-1`, … */
export const checklistData = (title: string, ...texts: string[]): ChecklistData => ({
  title,
  items: Object.fromEntries(texts.map((text, order) => [`item-${order}`, { text, done: false, order }])),
});

/** Connects without the SDK, so that a test can send anything. `request` returns the answer, `report` stores a result where tests read it. */
const CLIENT = `
const port = globalThis[Symbol.for('upmade.widget.port')];
const open = new Map();
const post = port.postMessage.bind(port);
const notify = (method, params) => post(JSON.stringify({ jsonrpc: '2.0', method, params }));
const requestText = (id, text) => new Promise(resolve => { open.set(id, resolve); post(text); });
const request = (method, params) => { const id = Math.random(); return requestText(id, JSON.stringify({ jsonrpc: '2.0', id, method, params })); };
const listeners = [];
port.onmessage = ({ data }) => {
  const message = JSON.parse(Array.isArray(data) ? data[0] : data);
  message.method ? listeners.forEach(listener => listener(message)) : open.get(message.id)?.(message);
};
const { result } = await request('ui/initialize', {});
const report = patch => request('upmade/data/update', { patches: [patch] });
notify('ui/notifications/initialized', {});
notify('upmade/ready', {});
`;

/** A widget that only exists in a test. */
export interface InlineWidget {
  id: string;
  /** Runs after `CLIENT`. */
  script?: string;
  html?: string;
  icon?: string;
  size?: { width: number; height: number; minWidth?: number; minHeight?: number };
  actions?: Record<string, object>;
  exports?: Record<string, object>;
  /** The servers it asks for and the app approves. */
  network?: string[];
}

/** Controls the page `/e2e/widgets`, where the checklist is registered and everything is stored and synced between tabs. */
export class WidgetsPage extends EditorPage {
  /** Opens the board with the top left corner of the world in the top left corner of the page. */
  async open(path = '/e2e/widgets') {
    await this.goto(path);
    await this.waitForReady();
    // A control can't get the focus while the editor is still hidden.
    await this.engine.waitFor({ state: 'visible' });
    await this.page.evaluate(() => (document.querySelector('upmade-engine') as any).core.store.objects.whenFullySynced());
    await this.setViewportRaw(0, 0, 1);
  }

  async registerWidget({ script = '', ...widget }: InlineWidget) {
    await this.page.evaluate(({ id, icon, size = { width: 300, height: 200 }, actions, exports, network = [], ...content }) => {
      const editor = document.querySelector('upmade-editor') as any;
      const definition = {
        [Symbol.for('upmade.widget')]: true,
        apiVersion: 1,
        id,
        icon,
        actions,
        exports,
        title: id,
        description: 'Used in a test.',
        size,
        data: { version: 1, schema: { type: 'object' }, initial: {} },
        permissions: { network: network.map(host => ({ host, reason: 'Used in a test.' })) },
        content: async () => content,
      };
      editor.widgets = [...editor.widgets, { widget: definition, network }];
    }, { ...widget, script: CLIENT + script });
  }

  /** Adds a widget and returns the ID of its object. */
  async addWidget(widgetId: string, options: Record<string, unknown> = {}): Promise<string> {
    return this.page.evaluate(
      async ([id, settings]) => (await (document.querySelector('upmade-editor') as any).addWidget(id, settings)).id,
      [widgetId, { x: 100, y: 100, ...options }] as const,
    );
  }

  /** Adds a widget, waits until it runs and selects it, so that it takes input. */
  async addActiveWidget(widgetId: string, options?: Record<string, unknown>): Promise<string> {
    const id = await this.addWidget(widgetId, options);
    await this.waitForWidget(id);
    await this.selectWidget(id);
    return id;
  }

  async addChecklist(data: ChecklistData, options?: Record<string, unknown>): Promise<string> {
    return this.addActiveWidget(CHECKLIST, { data, ...options });
  }

  async waitForWidget(id: string) {
    await this.page.waitForFunction(objectId => (document.querySelector('upmade-engine') as any).core.store.objects.findById(objectId)?.session.state === 'ready', id);
  }

  /** Selects a widget and waits until the board lets it have the mouse and the keyboard. */
  async selectWidget(id: string) {
    await this.page.evaluate(async objectId => {
      const editor = document.querySelector('upmade-editor') as any;
      await editor.selectObjects([await editor.getObjectById(objectId)]);
    }, id);
    await expect(this.objectWrapper({ id }).locator('iframe[tabindex]')).toHaveCount(0);
  }

  /** Reads a property of a widget on the board. */
  async readWidget<T>(id: string, property: string): Promise<T> {
    return this.page.evaluate(
      ([objectId, name]) => (document.querySelector('upmade-engine') as any).core.store.objects.findById(objectId)?.[name],
      [id, property] as const,
    );
  }

  async readData<T = ChecklistData>(id: string): Promise<T> {
    return this.readWidget<T>(id, 'data');
  }

  /** The widget's page. */
  frame(id: string): FrameLocator {
    return this.objectWrapper({ id }).locator('iframe').contentFrame();
  }

  placeholder(id: string): Locator {
    return this.objectWrapper({ id }).locator('.upmade-widget-placeholder');
  }

  titlebar(id: string): Locator {
    return this.engine.locator(`.object-titlebar[data-titlebar-owner-id="${id}"]`);
  }
}

export const test = base.extend<{ widgets: WidgetsPage }>({
  widgets: async ({ page }, use) => {
    const widgets = new WidgetsPage(page);
    await widgets.open();
    await use(widgets);
  },
});

export { expect } from '@playwright/test';
