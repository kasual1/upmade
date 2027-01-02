import { UPMADE_WIDGET_LIMITS } from '@upmade/widget';
import { formatNumber, h, jsonField, option, parseJson, toJson } from './dom.js';
import type { Panel, Workbench } from './workbench.js';

type Schema = { [keyword: string]: any };

/** A start for the input of an action without examples: what is required, empty. */
export function createInput(schema: Schema): unknown {
  if ('const' in schema || 'default' in schema) {
    return schema['const'] ?? schema['default'];
  }
  if (Array.isArray(schema['enum'])) {
    return schema['enum'][0];
  }
  const type = [schema['type']].flat()[0] as string | undefined;
  switch (type) {
    case 'object':
      return Object.fromEntries(
        ((schema['required'] ?? []) as string[]).map(name => [name, createInput(schema['properties']?.[name] ?? {})]),
      );
    case 'array':
      return [];
    case 'string':
      return '';
    case 'integer':
    case 'number':
      return schema['minimum'] ?? 0;
    case 'boolean':
      return false;
    default:
      return null;
  }
}

/** Runs actions as agents and apps do, and exports. */
export function createActionsPanel(workbench: Workbench): Panel {
  const { board } = workbench;
  let definition: object | null = null;
  let running: AbortController | null = null;

  const select = h('select', { id: 'action', onchange: () => showAction() });
  const description = h('p', { className: 'description' });
  const examples = h('div', { className: 'buttons' });
  const input = jsonField('Input');
  const buttons = (['agent', 'app'] as const).map(caller =>
    h('button', { type: 'button', onclick: () => void run(caller) }, `Run as ${caller}`),
  );
  const cancel = h('button', { type: 'button', hidden: true, onclick: () => running?.abort() }, 'Cancel');
  const status = h('p', { className: 'message', role: 'status' });
  const output = h('pre', { className: 'json', 'aria-label': 'Result', tabIndex: 0 });
  const exports = h('div', { className: 'buttons' });
  const exported = h('p', { className: 'hint', role: 'status' });

  const getActions = () => workbench.shown?.definition.actions ?? {};
  const fill = (value: unknown) => (input.value = toJson(value));

  function showAction(): void {
    const action = getActions()[select.value];
    if (!action) {
      return;
    }
    const { annotations, description: text, examples: inputs = [], inputSchema } = action;
    description.textContent = annotations?.readOnlyHint ? `${text} (Changes nothing.)` : text;
    examples.replaceChildren(
      ...inputs.map((example, index) =>
        h('button', { type: 'button', onclick: () => fill(example) }, `Example ${index + 1}`),
      ),
    );
    fill(inputs[0] ?? createInput(inputSchema));
    status.textContent = output.textContent = '';
  }

  async function run(caller: 'agent' | 'app'): Promise<void> {
    const { widget } = board;
    if (!widget) {
      return;
    }
    output.textContent = '';
    status.classList.remove('failed');
    status.textContent = 'Running…';
    running = new AbortController();
    buttons.forEach(button => (button.disabled = true));
    cancel.hidden = false;
    const start = performance.now();
    try {
      const { signal } = running;
      const result = await board.callAction(select.value, parseJson(input.value), { caller, signal });
      const text = result === undefined ? 'Nothing' : toJson(result);
      const { length } = JSON.stringify(result) ?? '';
      const time = Math.round(performance.now() - start);
      const limit = UPMADE_WIDGET_LIMITS.actionResult;
      output.textContent = text;
      status.textContent = `Done in ${formatNumber(time)} ms with ${formatNumber(length)} characters.`;
      if (length > limit) {
        status.classList.add('failed');
        status.textContent += ` Agents get at most ${formatNumber(limit)}.`;
      }
    } catch (error) {
      status.classList.add('failed');
      status.textContent = running.signal.aborted ? 'Canceled.' : (error as Error).message;
    } finally {
      running = null;
      cancel.hidden = true;
      buttons.forEach(button => (button.disabled = false));
    }
  }

  async function runExport(name: string, button: HTMLButtonElement): Promise<void> {
    const { widget } = board;
    if (!widget) {
      return;
    }
    button.disabled = true;
    exported.classList.remove('failed');
    exported.textContent = 'Exporting…';
    const start = performance.now();
    try {
      const file = await board.engine.exportWidget(widget.id, name);
      const time = Math.round(performance.now() - start);
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      exported.textContent = `${file.name}: ${formatNumber(file.size)} bytes of ${file.type} in ${formatNumber(time)} ms`;
    } catch (error) {
      exported.classList.add('failed');
      exported.textContent = (error as Error).message;
    } finally {
      button.disabled = false;
    }
  }

  const actionsSection = h(
    'div',
    { className: 'stack' },
    h('label', { for: 'action' }, 'Action'),
    select,
    description,
    examples,
    input,
    h('div', { className: 'buttons' }, ...buttons, cancel),
    status,
    output,
  );
  const noActions = h('p', { className: 'hint' }, 'The widget has no actions. Agents can only change its data.');
  const exportsSection = h('div', { className: 'stack' }, h('h2', {}, 'Exports'), exports, exported);
  return {
    id: 'actions',
    label: 'Actions',
    element: h('div', { className: 'stack' }, actionsSection, noActions, exportsSection),
    update() {
      const current = workbench.shown?.definition ?? null;
      if (current === definition) {
        return;
      }
      definition = current;
      const names = Object.keys(getActions());
      const selected = select.value;
      select.replaceChildren(...names.map(name => option(name)));
      actionsSection.hidden = !names.length;
      noActions.hidden = names.length > 0;
      if (names.includes(selected)) {
        select.value = selected;
      } else {
        showAction();
      }
      const formats = Object.keys(current?.exports ?? {});
      exportsSection.hidden = !formats.length;
      exports.replaceChildren(
        ...formats.map(name => {
          const button = h('button', { type: 'button', onclick: () => void runExport(name, button) }, name);
          return button;
        }),
      );
    },
  };
}
