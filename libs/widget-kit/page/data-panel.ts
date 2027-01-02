import { diff, UPMADE_WIDGET_LIMITS } from '@upmade/widget';
import { checkSchema, type Report, type ValueCheck } from '../src/check/schema.js';
import { formatNumber, h, jsonField, option, parseJson, toJson } from './dom.js';
import type { Panel, Workbench } from './workbench.js';

/** Checking more than this, in characters, after every change would slow the page down. */
const MAX_CHECKED = 200_000;

/** Shows the data and changes it, as the app would. */
export function createDataPanel(workbench: Workbench): Panel {
  const { board } = workbench;
  let isEdited = false;
  let shown: object | null = null;
  let checked: { schema: object; check: ValueCheck | null } | null = null;

  const field = jsonField('Data', () => {
    isEdited = true;
    show('');
  });
  const size = h('p', { className: 'hint' });
  const message = h('p', { className: 'message', role: 'status' });
  const summary = h('p', { className: 'hint' });
  const apply = h('button', { type: 'button', className: 'primary', onclick: () => void write() }, 'Apply');
  const discard = h('button', { type: 'button', onclick: () => revert() }, 'Discard');
  const samples = h('select', { 'aria-label': 'Load other data', onchange: () => void load() });
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void write();
    }
  });

  function show(text: string): void {
    message.textContent = text;
    apply.disabled = discard.disabled = !isEdited;
  }

  function revert(): void {
    isEdited = false;
    shown = null;
    update();
  }

  async function write(): Promise<void> {
    const { widget } = board;
    if (!widget) {
      return;
    }
    try {
      const data = parseJson(field.value) as object;
      await board.engine.updateWidget(widget.id, diff(widget.data, data));
      revert();
    } catch (error) {
      show((error as Error).message);
    }
  }

  async function load(): Promise<void> {
    const { definition, widget } = workbench.shown!;
    const version = samples.value === 'initial' ? definition.data.version : Number(samples.value);
    const data = samples.value === 'initial' ? definition.data.initial : widget.samples[version]!;
    samples.value = '';
    isEdited = false;
    await board.show(widget.id, { ...definition.size, data, dataVersion: version });
  }

  function getMistakes(data: object, length: number): string[] {
    const { schema } = workbench.shown!.definition.data;
    if (length > MAX_CHECKED) {
      return [];
    }
    if (checked?.schema !== schema) {
      const report: Report = { problems: [], warnings: [], hints: [] };
      checked = { schema, check: checkSchema(schema, 'schema', report) };
    }
    return checked.check?.(data, 'data') ?? [];
  }

  function update(): void {
    const { widget } = board;
    summary.textContent = widget?.session.summary
      ? `What the widget says about itself: ${widget.session.summary}`
      : "The widget says nothing about itself. Agents read what setSummary() gets in lists of what's on the board.";
    if (!widget || !workbench.shown || widget.data === shown) {
      return;
    }
    if (isEdited) {
      show('The data has changed meanwhile. "Apply" keeps your version, "Discard" shows the new one.');
      return;
    }
    shown = widget.data;
    const text = toJson(widget.data);
    const { length } = JSON.stringify(widget.data);
    const { scrollTop } = field;
    field.value = text;
    field.scrollTop = scrollTop;
    size.textContent = `Version ${widget.dataVersion}, ${formatNumber(length)} of ${formatNumber(UPMADE_WIDGET_LIMITS.data)} characters`;
    show(widget.availability === 'ready' ? getMistakes(widget.data, length).join('\n') : '');
  }

  const element = h(
    'div',
    { className: 'fill' },
    h('div', { className: 'row' }, size, samples),
    field,
    message,
    h('div', { className: 'row' }, h('div', { className: 'buttons' }, apply, discard), h('kbd', {}, 'Ctrl+Enter')),
    summary,
  );
  return {
    id: 'data',
    label: 'Data',
    element,
    update() {
      const versions = Object.keys(workbench.shown?.widget.samples ?? {});
      samples.replaceChildren(
        option('', 'Load…'),
        option('initial', 'Initial data'),
        ...versions.map(version => option(version, `Sample of version ${version}`)),
      );
      update();
    },
  };
}
