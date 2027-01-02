import { h } from './dom.js';
import type { Panel, Workbench } from './workbench.js';

/** The size, the name and what the app allows. */
export function createSetupPanel(workbench: Workbench): Panel {
  const { board, disabled } = workbench;

  const createSizeField = (side: 'width' | 'height') =>
    h('input', { type: 'number', min: '1', 'aria-label': side, onchange: () => void resize() });
  const width = createSizeField('width');
  const height = createSizeField('height');
  const name = h('input', { id: 'name', type: 'text', onchange: () => void board.rename(name.value.trim()) });
  const readOnly = h('input', {
    type: 'checkbox',
    onchange: () => {
      workbench.isReadOnly = readOnly.checked;
    },
  });
  const permissions = h('div', { className: 'stack' });

  const resize = () => board.resize({ width: Math.max(1, width.valueAsNumber || 1), height: Math.max(1, height.valueAsNumber || 1) });
  const getSize = () => workbench.shown!.definition.size;

  function createPermission(key: string, title: string, reason: string, isProvided: boolean): HTMLElement {
    const checkbox = h('input', {
      type: 'checkbox',
      checked: isProvided && !disabled.has(key),
      disabled: !isProvided,
      onchange: () => {
        disabled[checkbox.checked ? 'delete' : 'add'](key);
        void workbench.register();
      },
    });
    return h(
      'label',
      { className: 'check' },
      checkbox,
      h(
        'span',
        {},
        title,
        h('small', {}, reason),
        !isProvided && h('small', { className: 'failed' }, 'widget.dev.ts doesn\'t provide it.'),
      ),
    );
  }

  return {
    id: 'setup',
    label: 'Setup',
    element: h(
      'div',
      { className: 'stack' },
      h('h2', {}, 'Size'),
      h(
        'div',
        { className: 'buttons' },
        width,
        '×',
        height,
        h('button', { type: 'button', onclick: () => void board.resize(getSize()) }, 'Default'),
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              const { minWidth, minHeight, width: defaultWidth, height: defaultHeight } = getSize();
              void board.resize({ width: minWidth ?? defaultWidth, height: minHeight ?? defaultHeight });
            },
          },
          'Minimum',
        ),
      ),
      h('label', { for: 'name' }, 'Name'),
      name,
      h('h2', {}, 'State'),
      h(
        'label',
        { className: 'check' },
        readOnly,
        h('span', {}, 'Read-only', h('small', {}, 'As while the data of an older version is converted.')),
      ),
      h('div', { className: 'buttons' }, h('button', { type: 'button', onclick: () => board.reload() }, 'Reload the widget')),
      h('h2', {}, 'Services and servers'),
      permissions,
    ),
    update() {
      const { widget } = board;
      if (!widget || !workbench.shown) {
        return;
      }
      if (document.activeElement !== width && document.activeElement !== height) {
        width.valueAsNumber = Math.round(widget.width);
        height.valueAsNumber = Math.round(widget.height);
      }
      if (document.activeElement !== name) {
        name.value = widget.name ?? '';
      }
      name.placeholder = widget.title;
      readOnly.checked = workbench.isReadOnly;
      const { definition, options } = workbench.shown;
      const { network = [], services = {} } = definition.permissions ?? {};
      const items = [
        ...Object.entries(services).map(([service, { reason }]) =>
          createPermission(`service ${service}`, service, reason, typeof options.services?.[service] === 'function'),
        ),
        ...network.map(({ host, reason }) =>
          createPermission(`server ${host}`, host, reason, options.network?.includes(host) ?? false),
        ),
      ];
      permissions.replaceChildren(
        ...(items.length ? items : [h('p', { className: 'hint' }, 'The widget asks for none.')]),
      );
    },
  };
}
