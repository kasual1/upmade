import { LABEL_SHEETS, labelBox, resolveLabelSheet, splitLabelTexts, type LabelPreset } from '../labels';
import { PAGE_SIZE_TITLES, PAGE_SIZES } from '../layout';
import { fillIn } from '../locales';
import type { FillLabelsInput, LabelSheet, LabelSheetInput, PageSizeName } from '../types';
import { iconButton, numberField, type Field } from './controls';
import { h, isComposing } from './dom';
import type { Editor } from './editor';
import { closePopover } from './popover';

const CUSTOM = 'custom';
const NAMESPACE = 'http://www.w3.org/2000/svg';

/** What the person chose last, as long as the widget is open. */
let lastFormat: string | undefined;

/** Asks for a label format and the texts, and shows what the first sheet will look like. */
export function openLabelDialog(editor: Editor): void {
  closePopover();
  const { texts, widget } = editor;
  const { locale } = widget.context;
  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 2 });
  const grid: LabelSheetInput = { columns: 3, rows: 8 };
  let skip = 0;

  const presets = (pageWidth: number) =>
    Object.entries(LABEL_SHEETS)
      .filter(([, sheet]) => sheet.pageWidth === pageWidth)
      .map(([value, { columns, rows, width, height }]) => {
        const size = `${number(width)} × ${number(height)} mm`;
        return h('option', { value }, `${getTitle(value)} (${size}, ${columns} × ${rows})`);
      });
  const format = h(
    'select',
    { onchange: () => update() },
    h('optgroup', { label: PAGE_SIZE_TITLES.a4 }, ...presets(PAGE_SIZES.a4.width)),
    h('optgroup', { label: PAGE_SIZE_TITLES.letter }, ...presets(PAGE_SIZES.letter.width)),
    h('option', { value: CUSTOM }, texts.custom),
  );
  format.value = lastFormat ?? (/-(?:US|CA)$/i.test(locale) ? 'avery-5160' : 'avery-l7160');

  const gridField = (label: string, key: keyof LabelSheetInput, isLength = true) => {
    const field: Field<number> = numberField({
      label,
      min: isLength ? 0 : 1,
      max: isLength ? 2000 : 50,
      unit: isLength ? 'mm' : '',
      placeholder: isLength ? texts.automatic : '',
      onChange(value) {
        grid[key] = isLength ? value : Math.round(value);
        field.show(grid[key]);
        update();
      },
      ...(isLength && {
        onClear() {
          delete grid[key];
          update();
        },
      }),
    });
    field.show(grid[key]);
    return field.root;
  };
  const pageSize = h(
    'select',
    {
      onchange: () => {
        const { width, height } = PAGE_SIZES[pageSize.value as PageSizeName];
        Object.assign(grid, { pageWidth: width, pageHeight: height });
        update();
      },
    },
    ...Object.entries(PAGE_SIZE_TITLES).map(([value, title]) => h('option', { value }, title)),
  );
  pageSize.value = 'a4';
  const custom = h(
    'div',
    { className: 'custom-grid' },
    h('label', { className: 'field' }, h('span', { className: 'field-label' }, texts.pageSize), pageSize),
    gridField(texts.columns, 'columns', false),
    gridField(texts.rows, 'rows', false),
    gridField(texts.labelWidth, 'width'),
    gridField(texts.labelHeight, 'height'),
    gridField(texts.marginLeft, 'left'),
    gridField(texts.marginTop, 'top'),
    gridField(texts.gapX, 'gapX'),
    gridField(texts.gapY, 'gapY'),
  );

  const input = h('textarea', {
    rows: 9,
    placeholder: texts.labelTextsExample,
    spellcheck: false,
    oninput: () => update(),
  });
  const first = numberField({
    label: texts.firstLabel,
    min: 1,
    max: 5000,
    onChange(value) {
      skip = Math.round(value) - 1;
      update();
    },
  });
  const preview = document.createElementNS(NAMESPACE, 'svg');
  preview.setAttribute('class', 'sheet-preview');
  preview.setAttribute('aria-hidden', 'true');
  preview.addEventListener('click', event => {
    const index = (event.target as Element).getAttribute('data-index');
    if (index !== null) {
      skip = Number(index);
      update();
    }
  });
  const count = h('p', { className: 'dialog-count', role: 'status' });
  const create = h(
    'button',
    {
      type: 'button',
      className: 'primary-button',
      onclick: () => {
        lastFormat = format.value;
        dialog.close();
        // Without texts, the sheet has only the outlines, to be filled by hand.
        const filled = splitLabelTexts(input.value);
        const source: Partial<FillLabelsInput> = format.value === CUSTOM ? { grid } : { preset: format.value };
        void editor.fillLabels({ ...source, skip, texts: filled.length ? filled : [''] });
      },
    },
    texts.create,
  );

  const dialog = h(
    'dialog',
    {
      className: 'dialog',
      'aria-label': texts.labelSheet,
      onclose: () => {
        dialog.remove();
        editor.viewport.focus();
      },
      onkeydown: event => {
        if (event.key === 'Escape' && !isComposing(event)) {
          // Otherwise the board would leave the widget as well.
          event.preventDefault();
          dialog.close();
        }
      },
    },
    h(
      'header',
      { className: 'dialog-header' },
      h('h2', {}, texts.labelSheet),
      iconButton('close', texts.close, () => dialog.close()),
    ),
    h(
      'div',
      { className: 'dialog-body' },
      h(
        'div',
        { className: 'dialog-main' },
        h('label', { className: 'stacked' }, h('span', {}, texts.labelFormat), format),
        custom,
        h('label', { className: 'stacked' }, h('span', {}, texts.labelTexts), input),
        h('p', { className: 'hint' }, texts.labelTextsHelp),
      ),
      h('div', { className: 'dialog-side' }, preview, first.root, h('p', { className: 'hint' }, texts.firstLabelHelp)),
    ),
    h(
      'footer',
      { className: 'dialog-footer' },
      count,
      h('button', { type: 'button', className: 'plain-button', onclick: () => dialog.close() }, texts.cancel),
      create,
    ),
  );

  const findSheet = (): LabelSheet | null => {
    if (format.value !== CUSTOM) {
      return LABEL_SHEETS[format.value as LabelPreset];
    }
    try {
      return resolveLabelSheet(grid);
    } catch {
      return null;
    }
  };

  function update(): void {
    custom.hidden = format.value !== CUSTOM;
    const sheet = findSheet();
    create.disabled = !sheet;
    count.classList.toggle('is-error', !sheet);
    if (!sheet) {
      count.textContent = texts.labelsTooLarge;
      preview.replaceChildren();
      return;
    }
    const perPage = sheet.columns * sheet.rows;
    skip = Math.max(0, Math.min(skip, perPage - 1));
    first.input.max = String(perPage);
    first.show(skip + 1);
    const labels = splitLabelTexts(input.value).length;
    count.textContent = labels ? fillIn(texts.labelCount, { labels, pages: Math.ceil((skip + labels) / perPage) }) : '';
    preview.setAttribute('viewBox', `0 0 ${sheet.pageWidth} ${sheet.pageHeight}`);
    preview.replaceChildren(
      ...Array.from({ length: perPage }, (_, index) => {
        const { x, y, width, height } = labelBox(sheet, index);
        const rect = document.createElementNS(NAMESPACE, 'rect');
        const state = index < skip ? 'is-used' : index < skip + labels ? 'is-filled' : 'is-free';
        const attributes = { x, y, width, height, rx: Math.min(2, height / 6), class: state, 'data-index': index };
        for (const [name, value] of Object.entries(attributes)) {
          rect.setAttribute(name, String(value));
        }
        return rect;
      }),
    );
  }

  document.body.append(dialog);
  update();
  dialog.showModal();
  input.focus();
}

/** `avery-l7160` as `Avery L7160`. */
function getTitle(preset: string): string {
  const [brand, number] = preset.split('-');
  return `${brand[0].toUpperCase()}${brand.slice(1)} ${number.toUpperCase()}`;
}
