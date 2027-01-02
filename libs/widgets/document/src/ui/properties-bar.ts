import type { Alignment, StackingMove } from '../actions';
import { findPageSize, PAGE_SIZE_TITLES, PAGE_SIZES, round } from '../layout';
import {
  DEFAULT_LINE_COLOR,
  DEFAULT_STROKE_WIDTH,
  TEXT_DEFAULTS,
  type DocumentElement,
  type DocumentText,
  type FontFamily,
  type HorizontalAlign,
  type PageMargins,
  type PageSizeName,
  type VerticalAlign,
} from '../types';
import {
  choiceField,
  colorField,
  iconButton,
  markAsMenu,
  numberField,
  numberInput,
  section,
  setPressed,
  type Field,
} from './controls';
import { h } from './dom';
import type { Editor } from './editor';
import type { IconName } from './icons';
import { createImagePicker } from './insert-bar';
import { openPopover } from './popover';

const FONT_FAMILIES: readonly FontFamily[] = ['sans', 'serif', 'mono'];
const CUSTOM = 'custom';
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
/** In mm, offered as buttons. */
const COMMON_MARGINS = [10, 20];
const evenMargins = (size: number): PageMargins => ({ top: size, right: size, bottom: size, left: size });
/** In mm. Smaller boxes can't be grabbed. */
export const MIN_SIZE = 1;

interface Part {
  root: HTMLElement;
  update(): void;
}

/** The value that all of them have, or `undefined` if they differ. */
function common<T, V>(items: readonly T[], read: (item: T) => V): V | undefined {
  const [first, ...others] = items.map(read);
  return others.every(value => value === first) ? first : undefined;
}

/** The lower bar: the properties of the selected elements, or those of the page if nothing is selected. */
export function createPropertiesBar(editor: Editor): Part {
  const text = createTextProperties(editor);
  const paint = createPaintProperties(editor);
  const line = createLineProperties(editor);
  const image = createImageProperties(editor);
  const actions = createElementActions(editor);
  const page = createPageProperties(editor);
  const parts = [text, line, image, paint, page, actions];
  return {
    root: h(
      'div',
      { className: 'bar properties-bar', role: 'group', 'aria-label': editor.texts.properties },
      ...parts.map(({ root }) => root),
    ),
    update() {
      const kinds = new Set(editor.selected.map(([, { kind }]) => kind));
      const isOnly = (...allowed: DocumentElement['kind'][]) =>
        kinds.size > 0 && [...kinds].every(kind => allowed.includes(kind));
      text.root.hidden = !isOnly('text');
      paint.root.hidden = !isOnly('text', 'rect');
      line.root.hidden = !isOnly('line');
      image.root.hidden = !isOnly('image');
      actions.root.hidden = !kinds.size;
      page.root.hidden = kinds.size > 0 || !editor.currentPage;
      parts.filter(({ root }) => !root.hidden).forEach(part => part.update());
    },
  };
}

/** A button that opens a popover with fields. */
function popoverButton(name: IconName, label: string, create: () => Part & { onOpen?(): void }) {
  let part: Part | undefined;
  const button = markAsMenu(
    iconButton(name, label, () => {
      part ??= create();
      part.update();
      openPopover(button, part.root);
    }),
  );
  return {
    button,
    update() {
      if (part?.root.isConnected) {
        part.update();
      }
    },
  };
}

function createTextProperties(editor: Editor): Part {
  const { texts } = editor;
  const selected = () => editor.selected.map(([, element]) => ({ ...TEXT_DEFAULTS, ...(element as DocumentText) }));
  const change = (patch: Partial<DocumentText>, group?: string) => editor.changeText(patch, group);

  const family = h(
    'select',
    {
      className: 'font-family',
      title: texts.font,
      'aria-label': texts.font,
      onchange: () => change({ fontFamily: family.value as FontFamily }),
    },
    ...FONT_FAMILIES.map(value => h('option', { value }, texts[value])),
  );
  const size = numberInput({
    label: texts.fontSize,
    min: 1,
    max: 1000,
    onChange: fontSize => change({ fontSize }),
  });
  const toggle = (name: 'bold' | 'italic' | 'underline') =>
    iconButton(name, texts[name], () => change({ [name]: !common(selected(), style => style[name]) }));
  const bold = toggle('bold');
  const italic = toggle('italic');
  const underline = toggle('underline');

  const color = popoverButton('text', texts.textColor, () => {
    const field = colorField(texts.textColor, texts, (value, group) => change({ color: value! }, group));
    return {
      root: h('div', {}, section(texts.textColor, field.root)),
      update: () => field.show(common(selected(), style => style.color)),
    };
  });
  const colorBar = h('span', { className: 'color-bar' });
  color.button.append(colorBar);

  const alignment = popoverButton('alignLeft', texts.alignment, () => {
    const horizontal = choiceField<HorizontalAlign>(
      texts.alignment,
      [
        { value: 'left', icon: 'alignLeft', label: texts.alignLeft },
        { value: 'center', icon: 'alignCenter', label: texts.alignCenter },
        { value: 'right', icon: 'alignRight', label: texts.alignRight },
      ],
      align => change({ align }),
    );
    const vertical = choiceField<VerticalAlign>(
      texts.alignment,
      [
        { value: 'top', icon: 'top', label: texts.alignTop },
        { value: 'middle', icon: 'middle', label: texts.alignMiddle },
        { value: 'bottom', icon: 'bottom', label: texts.alignBottom },
      ],
      verticalAlign => change({ verticalAlign }),
    );
    const lineHeight = numberField({
      label: texts.lineHeight,
      min: 0.5,
      max: 5,
      step: 0.1,
      onChange: value => change({ lineHeight: value }),
    });
    const padding = numberField({
      label: texts.padding,
      min: 0,
      max: 500,
      step: 0.5,
      unit: 'mm',
      onChange: value => change({ padding: value }),
    });
    return {
      root: h(
        'div',
        {},
        section(texts.alignment, h('div', { className: 'row' }, horizontal.root, vertical.root)),
        section(undefined, lineHeight.root, padding.root),
      ),
      update() {
        const styles = selected();
        horizontal.show(common(styles, style => style.align));
        vertical.show(common(styles, style => style.verticalAlign));
        lineHeight.show(common(styles, style => style.lineHeight));
        padding.show(common(styles, style => style.padding));
      },
    };
  });

  return {
    root: h('div', { className: 'group' }, family, size.root, bold, italic, underline, color.button, alignment.button),
    update() {
      const styles = selected();
      family.value = common(styles, style => style.fontFamily) ?? '';
      size.show(common(styles, style => style.fontSize));
      setPressed(bold, common(styles, style => style.bold) === true);
      setPressed(italic, common(styles, style => style.italic) === true);
      setPressed(underline, common(styles, style => style.underline) === true);
      colorBar.style.backgroundColor = common(styles, style => style.color) ?? 'transparent';
      color.update();
      alignment.update();
    },
  };
}

/** Fill, outline and round corners of boxes and of texts. */
function createPaintProperties(editor: Editor): Part {
  const { texts } = editor;
  const selected = () =>
    editor.selected.flatMap(([, element]) => (element.kind === 'text' || element.kind === 'rect' ? [element] : []));
  const { button, update } = popoverButton('paint', texts.paint, () => {
    const change = (patch: object, group?: string) => editor.change(patch, group);
    const fill = colorField(texts.fill, texts, (value, group) => change({ fill: value }, group), { allowsNone: true });
    const stroke = colorField(
      texts.outline,
      texts,
      (value, group) => change({ stroke: value, ...(value === null && { strokeWidth: null }) }, group),
      { allowsNone: true },
    );
    const thickness = numberField({
      label: texts.thickness,
      min: 0,
      max: 100,
      step: 0.25,
      unit: 'mm',
      onChange: strokeWidth =>
        change({ strokeWidth, ...(selected().every(element => !element.stroke) && { stroke: DEFAULT_LINE_COLOR }) }),
    });
    const radius = numberField({
      label: texts.radius,
      min: 0,
      max: 1000,
      unit: 'mm',
      onChange: value => change({ radius: value }),
    });
    return {
      root: h(
        'div',
        {},
        section(texts.fill, fill.root),
        section(texts.outline, stroke.root, thickness.root),
        section(undefined, radius.root),
      ),
      update() {
        const elements = selected();
        fill.show(common(elements, element => element.fill ?? null));
        stroke.show(common(elements, element => element.stroke ?? null));
        thickness.show(common(elements, ({ strokeWidth = DEFAULT_STROKE_WIDTH }) => strokeWidth));
        radius.show(common(elements, element => element.radius ?? 0));
      },
    };
  });
  return { root: h('div', { className: 'group' }, button), update };
}

function createLineProperties(editor: Editor): Part {
  const { texts } = editor;
  const selected = () => editor.selected.flatMap(([, element]) => (element.kind === 'line' ? [element] : []));
  const { button, update } = popoverButton('paint', texts.line, () => {
    const color = colorField(texts.color, texts, (stroke, group) => editor.change({ stroke: stroke! }, group));
    const thickness = numberField({
      label: texts.thickness,
      min: 0.05,
      max: 100,
      step: 0.25,
      unit: 'mm',
      onChange: strokeWidth => editor.change({ strokeWidth }),
    });
    return {
      root: h('div', {}, section(texts.line, color.root, thickness.root)),
      update() {
        color.show(common(selected(), ({ stroke = DEFAULT_LINE_COLOR }) => stroke));
        thickness.show(common(selected(), ({ strokeWidth = DEFAULT_STROKE_WIDTH }) => strokeWidth));
      },
    };
  });
  return { root: h('div', { className: 'group' }, button), update };
}

function createImageProperties(editor: Editor): Part {
  const { texts } = editor;
  const selected = () => editor.selected.flatMap(([, element]) => (element.kind === 'image' ? [element] : []));
  const fit = choiceField<'contain' | 'cover'>(
    texts.fit,
    [
      { value: 'contain', icon: 'contain', label: texts.contain },
      { value: 'cover', icon: 'cover', label: texts.cover },
    ],
    value => editor.change({ fit: value }),
  );
  const picker = createImagePicker(([file]) => file && void editor.replaceImage(file));
  const replace = iconButton('replace', texts.replaceImage, () => picker.click());
  const radius = numberField({
    label: texts.radius,
    min: 0,
    max: 1000,
    unit: 'mm',
    onChange: value => editor.change({ radius: value }),
  });
  return {
    root: h('div', { className: 'group' }, fit.root, replace, radius.root, picker),
    update() {
      fit.show(common(selected(), element => element.fit ?? 'contain'));
      radius.show(common(selected(), element => element.radius ?? 0));
    },
  };
}

/** Everything that works with all kinds of elements. */
function createElementActions(editor: Editor): Part {
  const { texts } = editor;
  const { button, update } = popoverButton('arrange', texts.arrange, () => {
    const moves: [StackingMove, IconName][] = [
      ['front', 'front'],
      ['forward', 'forward'],
      ['backward', 'backward'],
      ['back', 'back'],
    ];
    const alignments: [Alignment, IconName, string][] = [
      ['left', 'boxLeft', texts.alignLeft],
      ['center', 'boxCenter', texts.alignCenter],
      ['right', 'boxRight', texts.alignRight],
      ['top', 'boxTop', texts.alignTop],
      ['middle', 'boxMiddle', texts.alignMiddle],
      ['bottom', 'boxBottom', texts.alignBottom],
    ];
    const number = (label: string, min: number, max: number, unit: string, onChange: (value: number) => void) =>
      numberField({ label, min, max, unit, onChange });
    const only = () => editor.selected[0][1];
    const turnable = () => {
      const element = only();
      return element.kind === 'line' ? undefined : element;
    };
    const fields: [Field<number>, () => number | undefined][] = [
      [number(texts.left, -5000, 5000, 'mm', x => editor.change({ x })), () => only().x],
      [number(texts.top, -5000, 5000, 'mm', y => editor.change({ y })), () => only().y],
      [number(texts.width, MIN_SIZE, 5000, 'mm', width => editor.change({ width })), () => turnable()?.width],
      [number(texts.height, MIN_SIZE, 5000, 'mm', height => editor.change({ height })), () => turnable()?.height],
      [
        number(texts.rotation, -360, 360, '°', rotation => editor.change({ rotation })),
        () => turnable() && (turnable()!.rotation ?? 0),
      ],
    ];
    const opacity = number(texts.opacity, 0, 100, '%', value => editor.change({ opacity: round(value / 100) }));
    const position = section(texts.position, ...fields.map(([field]) => field.root));
    return {
      root: h(
        'div',
        {},
        section(
          texts.order,
          h(
            'div',
            { className: 'row' },
            ...moves.map(([move, name]) => iconButton(name, texts[move], () => editor.reorder(move))),
          ),
        ),
        section(
          texts.alignment,
          h(
            'div',
            { className: 'row' },
            ...alignments.map(([alignment, name, label]) => iconButton(name, label, () => editor.align(alignment))),
          ),
        ),
        position,
        section(undefined, opacity.root),
      ),
      update() {
        const elements = editor.selected.map(([, element]) => element);
        opacity.show(common(elements, element => Math.round((element.opacity ?? 1) * 100)));
        position.hidden = elements.length !== 1;
        if (elements.length === 1) {
          for (const [field, read] of fields) {
            const value = read();
            field.root.hidden = value === undefined;
            field.show(value);
          }
        }
      },
    };
  });
  const duplicate = iconButton('duplicate', texts.duplicate, () => editor.duplicate());
  duplicate.classList.add('is-optional');
  const remove = iconButton('trash', texts.delete, () => editor.delete());
  return { root: h('div', { className: 'group is-last' }, button, duplicate, remove), update };
}

function createPageProperties(editor: Editor): Part {
  const { texts } = editor;
  const page = () => editor.data.pages[editor.currentPage];
  /** Outlines of labels only fit the sheet they were made for. */
  const resize = (width: number, height: number) =>
    editor.changePage({ width, height, ...(page().labels && { labels: null }) });
  const isLandscape = () => page().width > page().height;

  const size = h(
    'select',
    {
      className: 'page-size',
      title: texts.pageSize,
      'aria-label': texts.pageSize,
      onchange: () => {
        if (size.value === CUSTOM) {
          layout.button.click();
          return;
        }
        const { width, height } = PAGE_SIZES[size.value as PageSizeName];
        if (isLandscape()) {
          resize(height, width);
        } else {
          resize(width, height);
        }
      },
    },
    ...Object.entries(PAGE_SIZE_TITLES).map(([value, title]) => h('option', { value }, title)),
    h('option', { value: CUSTOM }, texts.custom),
  );
  const orientation = choiceField<'portrait' | 'landscape'>(
    texts.pageSize,
    [
      { value: 'portrait', icon: 'portrait', label: texts.portrait },
      { value: 'landscape', icon: 'landscape', label: texts.landscape },
    ],
    value => {
      if ((value === 'landscape') !== isLandscape()) {
        resize(page().height, page().width);
      }
    },
  );

  const layout = popoverButton('margins', `${texts.pageSize}, ${texts.margins}`, () => {
    const length = (label: string, min: number, onChange: (value: number) => void) =>
      numberField({ label, min, max: 2000, unit: 'mm', onChange });
    const width = length(texts.width, 1, value => resize(value, page().height));
    const height = length(texts.height, 1, value => resize(page().width, value));
    const margins = SIDES.map(side =>
      length(texts[side], 0, value =>
        editor.changePage({ margins: { ...evenMargins(0), ...page().margins, [side]: value } }),
      ),
    );
    const presets = [null, ...COMMON_MARGINS].map(size => {
      const button = h(
        'button',
        {
          type: 'button',
          className: 'text-button',
          onclick: () => editor.changePage({ margins: size === null ? null : evenMargins(size) }),
        },
        size === null ? texts.none : `${size} mm`,
      );
      return { size: size ?? undefined, button };
    });
    return {
      root: h(
        'div',
        {},
        section(texts.pageSize, width.root, height.root),
        section(
          texts.margins,
          h('div', { className: 'presets' }, ...presets.map(({ button }) => button)),
          ...margins.map(({ root }) => root),
        ),
      ),
      update() {
        width.show(page().width);
        height.show(page().height);
        const sizes = SIDES.map(side => page().margins?.[side]);
        sizes.forEach((size, index) => margins[index].show(size));
        presets.forEach(({ size, button }) =>
          setPressed(
            button,
            sizes.every(other => other === size),
          ),
        );
      },
    };
  });
  const background = popoverButton('paint', texts.background, () => {
    const change = (value: string | null, group: string) => editor.changePage({ background: value }, group);
    const field = colorField(texts.background, texts, change, { allowsNone: true });
    return {
      root: h('div', {}, section(texts.background, field.root)),
      update: () => field.show(page().background ?? null),
    };
  });

  return {
    root: h(
      'div',
      { className: 'group' },
      h('span', { className: 'bar-title' }, texts.page),
      size,
      orientation.root,
      layout.button,
      background.button,
    ),
    update() {
      size.value = findPageSize(page())?.name ?? CUSTOM;
      orientation.show(isLandscape() ? 'landscape' : 'portrait');
      layout.update();
      background.update();
    },
  };
}
