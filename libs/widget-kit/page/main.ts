import type { UpmadeWidgetDefinition, UpmadeWidgetOptions, UpmadeWidgetRegistration } from '@upmade/core';
import { defineWidget } from '@upmade/widget';
import { DEV_PATHS, type DevContent, type DevError, type DevSource, type DevState, type DevWidget } from '../src/dev/protocol.js';
import { createActionsPanel } from './actions-panel.js';
import { Board } from './board.js';
import { createDataPanel } from './data-panel.js';
import { h, option } from './dom.js';
import { explainError, explainRefusal, explainWarning, Log, type LogEntry } from './log.js';
import { createLogPanel } from './log-panel.js';
import { Network } from './network.js';
import type { Report } from './reports.js';
import { SettingsStore, type Settings } from './settings.js';
import { createSetupPanel } from './setup-panel.js';
import './styles.css';
import type { Panel, Shown, Workbench } from './workbench.js';

/** The script of prelude.ts. Set by the build. */
declare const PRELUDE: string;

const FIRST_BOARD = 'You';
const SECOND_BOARD = 'Somebody else';
/** How often the state of the widget is looked at, in milliseconds. */
const STATE_INTERVAL = 200;
/** Messages can come faster than a list should be drawn, in milliseconds. */
const LOG_INTERVAL = 50;
/** How long a widget may take until it is worth a warning, in milliseconds. */
const SLOW_START = 5000;

const DELAYS: [string, string][] = [
  ['0', 'No delay'],
  ['300', '0.3 s delay'],
  ['2000', '2 s delay'],
  ['offline', 'Offline'],
];

const toQuery = (parameters: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(parameters).map(([name, value]) => [name, String(value)]));

async function request(path: string, parameters: Record<string, string | number>): Promise<Response> {
  const response = await fetch(`${path}?${toQuery(parameters)}`);
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response;
}

/** The widget as an app would import it from `dist`, but with the code of the dev server. */
function createDefinition({ id, manifest, resources, revision }: DevWidget): UpmadeWidgetDefinition {
  const loadResource = async (name: string) =>
    new Uint8Array(await (await request(DEV_PATHS.resource, { widget: id, name, revision })).arrayBuffer());
  return defineWidget({
    ...manifest,
    content: async () => ({
      ...((await (await request(DEV_PATHS.content, { widget: id, revision })).json()) as DevContent),
      html: `<script>${PRELUDE}</script>`,
    }),
    resources: Object.fromEntries(resources.map(name => [name, () => loadResource(name)])),
  } as never) as UpmadeWidgetDefinition;
}

class App implements Workbench {
  readonly log = new Log();
  readonly disabled = new Set<string>();
  readonly settings: SettingsStore;
  readonly board: Board;
  shown: Shown | null = null;

  private readonly network = new Network();
  private secondBoard: Board | null = null;
  private readonly definitions = new Map<string, { widget: DevWidget; definition: UpmadeWidgetDefinition }>();
  private options: UpmadeWidgetOptions[] = [];
  private optionsRevision = 0;
  private readOnly = false;
  private loadedAt = 0;
  private state = '';

  private readonly panels: Panel[];
  private readonly tabs: HTMLButtonElement[];
  private readonly boards = h('div', { className: 'boards' });
  private readonly problems = h('div', { className: 'problems', role: 'alert', hidden: true });
  private readonly status = h('span', { className: 'status', role: 'status' });
  private readonly undo = h('button', { type: 'button', onclick: () => void this.board.engine.undo() }, 'Undo');
  private readonly redo = h('button', { type: 'button', onclick: () => void this.board.engine.redo() }, 'Redo');
  private readonly widgets = h('select', {
    'aria-label': 'Widget',
    onchange: () => void this.select(this.widgets.value),
  });
  private readonly locales = h('select', {
    'aria-label': 'Language',
    onchange: () => this.change({ locale: this.locales.value }),
  });
  private readonly delays = h(
    'select',
    {
      'aria-label': 'Delay between the boards',
      onchange: () => this.change({ delay: this.delays.value === 'offline' ? null : Number(this.delays.value) }),
    },
    ...DELAYS.map(([value, label]) => option(value, label)),
  );

  constructor(root: string) {
    this.settings = new SettingsStore(root);
    this.board = this.createBoard(FIRST_BOARD);
    this.boards.append(this.board.element);
    this.panels = [createDataPanel, createActionsPanel, createSetupPanel, createLogPanel].map(create => create(this));
    this.tabs = this.panels.map(({ id, label }, index) =>
      h(
        'button',
        {
          type: 'button',
          id: `tab-${id}`,
          role: 'tab',
          'aria-controls': `panel-${id}`,
          onclick: () => this.change({ tab: id }),
          onkeydown: ({ key }) => {
            const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
            if (step) {
              const next = (index + step + this.panels.length) % this.panels.length;
              this.change({ tab: this.panels[next]!.id });
              this.tabs[next]!.focus();
            }
          },
        },
        label,
      ),
    );
    this.board.onDataChange(() => this.changed());
    this.board.engine.addEventListener('objectsUpdated', () => this.changed());
    let isLogOutdated = false;
    this.log.onChange(() => {
      if (!isLogOutdated) {
        isLogOutdated = true;
        setTimeout(() => {
          isLogOutdated = false;
          this.updateLog();
        }, LOG_INTERVAL);
      }
    });
    setInterval(() => this.watchState(), STATE_INTERVAL);
  }

  get isReadOnly(): boolean {
    return this.readOnly;
  }

  set isReadOnly(readOnly: boolean) {
    this.readOnly = readOnly;
    this.board.setReadOnly(readOnly);
  }

  /** Builds the page around the boards. */
  async start(): Promise<void> {
    const { hasSecondBoard, theme } = this.settings.values;
    const toggle = (label: string, checked: boolean, onchange: (checked: boolean) => void) => {
      const input = h('input', { type: 'checkbox', checked, onchange: () => onchange(input.checked) });
      return h('label', { className: 'check' }, input, label);
    };
    document.body.replaceChildren(
      h(
        'header',
        {},
        this.widgets,
        this.status,
        h('div', { className: 'buttons' }, this.undo, this.redo),
        toggle('Second board', hasSecondBoard, checked => this.change({ hasSecondBoard: checked })),
        this.delays,
        toggle('Dark', theme === 'dark', checked => this.change({ theme: checked ? 'dark' : 'light' })),
        this.locales,
      ),
      this.problems,
      h(
        'main',
        {},
        this.boards,
        h(
          'aside',
          {},
          h('div', { className: 'tabs', role: 'tablist' }, ...this.tabs),
          ...this.panels.map(({ id, element }) =>
            h(
              'div',
              { id: `panel-${id}`, className: 'panel', role: 'tabpanel', 'aria-labelledby': `tab-${id}` },
              element,
            ),
          ),
        ),
      ),
    );
    await this.board.register([]);
    const locales = await this.board.engine.getAvailableLocaleOptions();
    this.locales.replaceChildren(...locales.map(({ code, label }) => option(code, label)));
    this.change({});
  }

  /** Shows what the server has bundled. */
  async receive({ name, options, problems, widgets }: DevState): Promise<void> {
    document.title = name;
    this.problems.hidden = !problems.length;
    this.problems.replaceChildren(
      ...problems.map(problem => h('pre', {}, problem)),
      ...(problems.length && this.definitions.size ? [h('p', {}, 'The board shows the last code that worked.')] : []),
    );
    for (const widget of widgets) {
      const known = this.definitions.get(widget.id);
      if (known?.widget.revision !== widget.revision) {
        this.definitions.set(widget.id, { widget, definition: createDefinition(widget) });
        this.reportChecks(widget);
      } else {
        known.widget = widget;
      }
    }
    const ids = widgets.map(({ id }) => id);
    [...this.definitions.keys()].filter(id => !ids.includes(id)).forEach(id => this.definitions.delete(id));
    await this.loadOptions(options);

    this.widgets.replaceChildren(...ids.map(id => option(id)));
    this.widgets.disabled = ids.length < 2;
    const { widget: last } = this.settings.values;
    const selected = last && ids.includes(last) ? last : ids[0];
    if (selected) {
      this.widgets.value = selected;
      await this.register();
      if (this.board.widget?.widgetId !== selected) {
        await this.select(selected);
      }
    }
    this.changed();
  }

  async register(): Promise<void> {
    const registrations = [...this.definitions.values()].map(({ definition }): UpmadeWidgetRegistration => {
      const { network = [], services = {} } = this.getOptions(definition.id);
      return {
        widget: definition,
        network: network.filter(host => !this.disabled.has(`server ${host}`)),
        services: Object.fromEntries(
          Object.entries(services).filter(([service]) => !this.disabled.has(`service ${service}`)),
        ),
      };
    });
    this.updateShown();
    await Promise.all([this.board, this.secondBoard].map(board => board?.register(registrations)));
  }

  private getOptions(id: string): Partial<UpmadeWidgetOptions> {
    return this.options.find(({ widget }) => widget.id === id) ?? {};
  }

  private updateShown(): void {
    const known = this.definitions.get(this.widgets.value);
    this.shown = known ? { ...known, options: this.getOptions(this.widgets.value) } : null;
  }

  /** Puts a widget on the board, as it was when it was there last. */
  private async select(id: string): Promise<void> {
    const { definition } = this.definitions.get(id)!;
    const { data, size } = definition;
    this.settings.set({ widget: id });
    this.updateShown();
    await this.board.show(
      id,
      this.settings.values.widgets[id] ?? {
        data: data.initial,
        dataVersion: data.version,
        width: size.width,
        height: size.height,
      },
    );
    this.changed();
  }

  private async loadOptions(revision: number): Promise<void> {
    if (revision === this.optionsRevision) {
      return;
    }
    this.optionsRevision = revision;
    this.options = [];
    if (revision) {
      try {
        const exports: object = await import(/* @vite-ignore */ `${DEV_PATHS.options}?${toQuery({ revision })}`);
        this.options = Object.values(exports).filter(value => value?.widget?.id);
        if (!this.options.length) {
          throw new Error('It exports no result of defineDev().');
        }
      } catch (error) {
        const title = `widget.dev.ts can't be used. ${(error as Error).message}`;
        this.log.add({ origin: FIRST_BOARD, level: 'error', title });
      }
    }
  }

  private change(changes: Partial<Settings>): void {
    this.settings.set(changes);
    const { delay, hasSecondBoard, locale, tab, theme } = this.settings.values;
    document.documentElement.dataset['theme'] = theme;
    this.locales.value = locale;
    this.delays.value = delay === null ? 'offline' : String(delay);
    this.delays.hidden = !hasSecondBoard;
    this.network.delay = delay ?? Infinity;
    if (hasSecondBoard !== (this.secondBoard !== null)) {
      this.toggleSecondBoard();
    }
    for (const board of [this.board, this.secondBoard]) {
      if (board) {
        board.engine.theme = theme;
        board.engine.locale = locale;
      }
    }
    this.panels.forEach(({ id }, index) => {
      const isSelected = id === tab;
      this.tabs[index]!.ariaSelected = String(isSelected);
      this.tabs[index]!.tabIndex = isSelected ? 0 : -1;
      document.getElementById(`panel-${id}`)!.hidden = !isSelected;
    });
    this.updatePanel();
    this.updateLog();
  }

  private toggleSecondBoard(): void {
    if (this.secondBoard) {
      this.secondBoard.remove();
      this.secondBoard = null;
    } else {
      const board = this.createBoard(SECOND_BOARD);
      this.secondBoard = board;
      this.boards.append(board.element);
      void this.register().then(() => this.centerWhenThere(board));
    }
  }

  /** The widget arrives with the first changes from the other board. */
  private async centerWhenThere(board: Board): Promise<void> {
    while (this.secondBoard === board && !board.widget) {
      await new Promise(resolve => setTimeout(resolve, STATE_INTERVAL));
    }
    await board.center();
  }

  private createBoard(name: string): Board {
    return new Board({ name, network: this.network, onReport: report => this.handleReport(name, report) });
  }

  private handleReport(origin: string, report: Report): void {
    switch (report.kind) {
      case 'console': {
        const { level, text } = report;
        // Where the lines of a stack begin, if there is an error in it.
        const index = text.search(/\n[^\n]*upmade-widget:\/\//);
        void this.report({
          origin,
          level: level === 'error' ? 'error' : level === 'warn' ? 'warning' : 'console',
          title: index < 0 ? text : text.slice(0, index),
          stack: index < 0 ? '' : text.slice(index),
        });
        break;
      }
      case 'error': {
        const { message, stack } = report;
        void this.report({ origin, level: 'error', title: message, detail: explainError(message), stack });
        break;
      }
      case 'refused': {
        const hosts = this.shown?.definition.permissions?.network?.map(({ host }) => host);
        this.log.add({ origin, level: 'warning', title: explainRefusal(report.refusal, report.detail, hosts) });
        break;
      }
      case 'message':
        this.log.addMessage(origin, report);
        if (this.readOnly && origin === FIRST_BOARD && report.text.includes('"ui/notifications/initialized"')) {
          this.board.setReadOnly(true);
        }
    }
  }

  /** Adds something to the log, with the lines of the source that the server finds for the stack. */
  private async report({
    stack,
    ...entry
  }: Pick<LogEntry, 'detail' | 'level' | 'origin' | 'title'> & { stack: string }): Promise<void> {
    const added = this.log.add(entry);
    if (stack) {
      const response = await fetch(DEV_PATHS.errors, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ widget: this.widgets.value, message: entry.title, stack } satisfies DevError),
      });
      this.log.change(added, { source: ((await response.json()) as DevSource).lines });
    }
  }

  /** Says once per version of the code what `upmade-widget check` would say. */
  private reportChecks({ problems, warnings }: DevWidget): void {
    problems.forEach(title => this.log.add({ origin: FIRST_BOARD, level: 'error', title }));
    warnings.forEach(title => this.log.add({ origin: FIRST_BOARD, level: 'warning', title }));
  }

  /** The board doesn't tell when a widget is ready or was stopped. */
  private watchState(): void {
    const { state, widget } = this.board;
    this.undo.disabled = !widget?.session || !this.board.canUndo;
    this.redo.disabled = !widget?.session || !this.board.canRedo;
    if (state !== this.state) {
      this.state = state;
      if (state === 'loading') {
        this.loadedAt = performance.now();
        this.log.forgetPage(FIRST_BOARD);
      }
      this.updatePanel();
    }
    const isSlow = state === 'loading' && performance.now() - this.loadedAt > SLOW_START;
    const { text, tone } = describeState(state, isSlow, widget?.availability);
    if (this.status.textContent !== text) {
      this.status.textContent = text;
      this.status.dataset['tone'] = tone;
    }
  }

  /** The widget on the board or its data is different. */
  private changed(): void {
    const { widget } = this.board;
    if (widget) {
      const { data, dataVersion, height, name, width } = widget;
      const widgets = {
        ...this.settings.values.widgets,
        [widget.widgetId]: { data, dataVersion, height, name, width },
      };
      this.settings.set({ widgets });
    }
    this.updatePanel();
  }

  private updatePanel(): void {
    this.panels.find(({ id }) => id === this.settings.values.tab)?.update();
  }

  private updateLog(): void {
    const { tab } = this.settings.values;
    if (tab === 'log') {
      this.updatePanel();
    }
    const { unseen } = this.log;
    const label = this.tabs[this.panels.findIndex(({ id }) => id === 'log')]!;
    label.replaceChildren('Log', unseen > 0 ? h('span', { className: 'badge' }, String(unseen)) : '');
  }
}

function describeState(
  state: Board['state'],
  isSlow: boolean,
  availability?: string,
): { text: string; tone: 'bad' | 'busy' | 'good' } {
  if (availability === 'newer') {
    return { text: 'The data is of a newer version. Load other data.', tone: 'bad' };
  }
  switch (state) {
    case 'ready':
      return { text: 'Ready', tone: 'good' };
    case 'failed':
      return { text: 'Stopped. See the log.', tone: 'bad' };
    case 'missing':
      return { text: 'There is no widget on the board. Undo or load data.', tone: 'bad' };
    default:
      return isSlow
        ? { text: 'Still loading. Does the code call connect() and ready()?', tone: 'bad' }
        : { text: 'Loading…', tone: 'busy' };
  }
}

let app: App | null = null;
let received = Promise.resolve();
const events = new EventSource(DEV_PATHS.events);
events.addEventListener('message', ({ data }) => {
  const state = JSON.parse(data) as DevState;
  received = received.then(async () => {
    if (!app) {
      app = new App(state.root);
      await app.start();
    }
    await app.receive(state);
  });
});
events.addEventListener('error', () => {
  document.documentElement.classList.add('disconnected');
  // It is another server now, perhaps with another version of this page.
  events.addEventListener('open', () => location.reload());
});

// What the board says about the widget, such as a server that nothing approves.
for (const level of ['error', 'warn'] as const) {
  const write = console[level].bind(console);
  console[level] = (...values: unknown[]) => {
    write(...values);
    if (typeof values[0] === 'string' && values[0].startsWith('[Upmade]')) {
      const text = values.map(value => (value instanceof Error ? value.message : String(value))).join(' ');
      const title = explainWarning(text);
      if (title !== null) {
        app?.log.add({ origin: 'Board', level: level === 'error' ? 'error' : 'warning', title });
      }
    }
  };
}
