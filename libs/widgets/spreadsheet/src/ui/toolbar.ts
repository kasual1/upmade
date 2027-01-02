import { newId } from '@upmade/widget/client';
import { setBorders } from '../sheet';
import type { SpreadsheetBorders, SpreadsheetFormat } from '../types';
import { formatValue, parseNumberFormat, type NumberFormat } from '../values';
import { PALETTE } from './colors';
import { h, keepFocus, setAttribute } from './dom';
import { icon, type IconName } from './icons';
import { closePopover, openMenu, openPopover, type MenuItem } from './popover';
import type { SheetController } from './sheet-controller';

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'PLN'];
/** Examples in the menu of number formats. */
const SAMPLE = 1234.5;
const SAMPLE_DATE = 46_082.604_166_7;
const MAX_DIGITS = 9;

export interface ToolbarMenus {
  readonly getLineItems: () => MenuItem[][];
  readonly getFileItems: () => MenuItem[][];
}

interface ToolOptions {
  readonly isDisabled?: () => boolean;
  /** Updates the button for the active cell. */
  readonly render?: () => void;
}

/** The tools above the cells. What doesn't fit goes into a popover. */
export class Toolbar {
  public readonly root: HTMLElement;
  private readonly controller: SheetController;
  private readonly renderers: (() => void)[] = [];
  private readonly groups: HTMLElement[];
  /** The groups that go first when there is little room. */
  private readonly dispensable: readonly HTMLElement[];
  private readonly more: HTMLButtonElement;
  private readonly panel = h('div', { class: 'more-panel' });
  private numberLabel!: HTMLElement;
  private width = 0;

  constructor(controller: SheetController, menus: ToolbarMenus) {
    this.controller = controller;
    const { texts } = controller;
    this.more = this.createButton('more', texts.more, () => this.openMore());
    setAttribute(this.more, 'aria-haspopup', 'true');
    const history = this.createGroup(
      this.addTool('undo', texts.undo, () => controller.undo(), { isDisabled: () => !controller.widget.context.canUndo }),
      this.addTool('redo', texts.redo, () => controller.redo(), { isDisabled: () => !controller.widget.context.canRedo }),
    );
    const number = this.createGroup(this.createNumberButton());
    const digits = this.createGroup(this.createDigitsButton(-1), this.createDigitsButton(1));
    const text = this.createGroup(this.createToggle('bold', texts.bold, 'B'), this.createToggle('italic', texts.italic, 'I'), this.createToggle('strike', texts.strike));
    const paint = this.createGroup(this.createColorButton('color'), this.createColorButton('fill'), this.createBordersButton());
    const align = this.createGroup(this.createAlignButton(), this.createToggle('wrap', texts.wrap));
    const lines = this.createGroup(this.createMenuButton('lines', texts.lines, () => menus.getLineItems()));
    const sort = this.createGroup(this.createMenuButton('sort', texts.sort, () => this.getSortItems()));
    const file = this.createGroup(this.createMenuButton('file', texts.file, () => menus.getFileItems()));
    file.classList.add('is-last');
    this.groups = [history, number, digits, text, paint, align, lines, sort, file];
    this.dispensable = [align, sort, digits, history, file, paint, lines, number];
    this.root = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': texts.toolbar, 'data-upmade-drag': true }, ...this.groups, this.more);
  }

  public render(): void {
    for (const render of this.renderers) render();
  }

  /** Moves groups into the popover until the rest fits. */
  public fit(): void {
    const width = this.root.clientWidth;
    if (width === 0 || width === this.width) return;
    this.width = width;
    this.more.hidden = true;
    for (const group of this.groups) this.more.before(group);
    const isTooWide = () => this.root.scrollWidth > this.root.clientWidth;
    if (!isTooWide()) return;
    this.more.hidden = false;
    for (const group of this.dispensable) {
      if (!isTooWide()) break;
      this.panel.append(group);
    }
    // In the popover they stand in their usual order.
    this.panel.append(...this.groups.filter(group => group.parentElement === this.panel));
  }

  private openMore(): void {
    openPopover(this.more, this.panel);
  }

  // ── Building ──

  private createGroup(...buttons: HTMLElement[]): HTMLElement {
    return h('div', { class: 'tool-group' }, ...buttons);
  }

  private createButton(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
    return h('button', { type: 'button', class: 'tool', title: label, 'aria-label': label, onclick, onmousedown: keepFocus }, icon(name));
  }

  private addTool(name: IconName, label: string, run: () => void, { isDisabled, render }: ToolOptions = {}): HTMLButtonElement {
    const button = this.createButton(name, label, run);
    this.renderers.push(() => {
      button.disabled = isDisabled?.() ?? false;
      render?.();
    });
    return button;
  }

  private createMenuButton(name: IconName, label: string, getItems: () => MenuItem[][]): HTMLButtonElement {
    const button = this.addTool(name, label, () => openMenu(button, label, getItems()));
    button.append(icon('down'));
    button.classList.add('has-menu');
    setAttribute(button, 'aria-haspopup', 'menu');
    return button;
  }

  private createToggle(property: 'bold' | 'italic' | 'strike' | 'wrap', label: string, key?: string): HTMLButtonElement {
    const { controller } = this;
    const title = key ? `${label} (${getShortcut(key)})` : label;
    const button: HTMLButtonElement = this.addTool(property, title, () => controller.toggleFormat(property), {
      render: () => setAttribute(button, 'aria-pressed', String(controller.activeFormat[property] === true)),
    });
    setAttribute(button, 'aria-label', label);
    return button;
  }

  // ── Numbers ──

  private createNumberButton(): HTMLButtonElement {
    const { controller } = this;
    const { texts } = controller;
    this.numberLabel = h('span', { class: 'tool-label' });
    const button = this.addTool('down', texts.numberFormat, () => openMenu(button, texts.numberFormat, this.getNumberItems()), {
      render: () => {
        const { kind, currency } = this.getNumberFormat() ?? {};
        const name = kind === 'currency' ? currency! : kind ? texts[kind] : texts.general;
        if (this.numberLabel.textContent !== name) this.numberLabel.textContent = name;
      },
    });
    button.classList.add('number-button');
    button.prepend(this.numberLabel);
    setAttribute(button, 'aria-haspopup', 'menu');
    return button;
  }

  private getNumberFormat(): NumberFormat | undefined {
    const { number } = this.controller.activeFormat;
    return number ? parseNumberFormat(number) : undefined;
  }

  private getNumberItems(): MenuItem[][] {
    const { texts, locale } = this.controller;
    const current = this.controller.activeFormat.number ?? '';
    const names = new Intl.DisplayNames([locale], { type: 'currency' });
    const item = (text: string, number: string | null, sample: number): MenuItem => ({
      text,
      hint: number === null ? undefined : formatValue(sample, number, locale),
      isChecked: number === null ? current === '' : current.replace(/:\d$/, '') === number.replace(/:\d$/, ''),
      run: () => this.controller.format({ number }),
    });
    return [
      [item(texts.general, null, 0), item(texts.number, 'number:2', SAMPLE), item(texts.percent, 'percent:0', 0.12)],
      getCurrencies(locale).map(currency => item(names.of(currency) ?? currency, `currency:${currency}`, SAMPLE)),
      [item(texts.date, 'date', SAMPLE_DATE), item(texts.datetime, 'datetime', SAMPLE_DATE), item(texts.time, 'time', SAMPLE_DATE)],
    ];
  }

  private createDigitsButton(change: 1 | -1): HTMLButtonElement {
    const { texts } = this.controller;
    const label = change === 1 ? texts.moreDigits : texts.fewerDigits;
    const button = this.addTool('down', label, () => this.changeDigits(change), { isDisabled: () => /^(?:date|datetime|time)$/.test(this.controller.activeFormat.number ?? '') });
    button.replaceChildren(h('span', { class: 'digits' }, change === 1 ? '.00' : '.0', h('i', {}, change === 1 ? '+' : '−')));
    return button;
  }

  private changeDigits(change: 1 | -1): void {
    const format = this.getNumberFormat();
    const digits = Math.max(0, Math.min(MAX_DIGITS, this.getDigits(format) + change));
    const kind = format?.kind === 'currency' ? `currency:${format.currency}` : (format?.kind ?? 'number');
    this.controller.format({ number: `${kind}:${digits}` });
  }

  /** How many decimal places the active cell shows. */
  private getDigits(format: NumberFormat | undefined): number {
    const { active, results, locale } = this.controller;
    if (format?.digits !== undefined) return format.digits;
    if (format?.kind === 'currency') return new Intl.NumberFormat(locale, { style: 'currency', currency: format.currency }).resolvedOptions().maximumFractionDigits!;
    if (format) return format.kind === 'percent' ? 0 : 2;
    const result = results.at(active.row, active.col);
    return typeof result === 'number' ? (/\.(\d+)$/.exec(String(result))?.[1].length ?? 0) : 0;
  }

  // ── Colours, lines and alignment ──

  private createColorButton(property: 'color' | 'fill'): HTMLButtonElement {
    const { controller } = this;
    const label = property === 'color' ? controller.texts.textColor : controller.texts.fillColor;
    const button = this.addTool(property === 'color' ? 'textColor' : 'fillColor', label, () => openPopover(button, this.createPalette(property, label)), {
      render: () => button.style.setProperty('--chosen', controller.activeFormat[property] || 'transparent'),
    });
    button.classList.add('color-button');
    setAttribute(button, 'aria-haspopup', 'true');
    return button;
  }

  private createPalette(property: 'color' | 'fill', label: string): HTMLElement {
    const { controller } = this;
    const { texts } = controller;
    const current = controller.activeFormat[property];
    const choose = (color: string | null) => {
      closePopover(true);
      controller.format({ [property]: color });
    };
    const swatches = PALETTE.map(color => {
      const button = h('button', {
        type: 'button',
        class: 'swatch',
        title: color,
        'aria-label': color,
        'aria-pressed': String(color === current),
        onclick: () => choose(color),
        onmousedown: keepFocus,
      });
      button.style.backgroundColor = color;
      return button;
    });
    const group = newId();
    const input = h('input', { type: 'color', value: current || '#18181b', oninput: () => controller.format({ [property]: input.value }, group) });
    return h(
      'div',
      { class: 'palette', role: 'group', 'aria-label': label },
      h('div', { class: 'swatches' }, ...swatches),
      h(
        'div',
        { class: 'palette-row' },
        h('button', { type: 'button', class: 'text-button', onclick: () => choose(null), onmousedown: keepFocus }, texts.noColor),
        h('label', { class: 'text-button' }, input, texts.otherColor),
      ),
    );
  }

  private createBordersButton(): HTMLButtonElement {
    const { controller } = this;
    const { texts } = controller;
    const item = (name: 'bordersAll' | 'bordersOutline' | 'bordersTop' | 'bordersBottom' | 'bordersNone', lines: SpreadsheetBorders): MenuItem => ({
      text: texts[name],
      icon: name,
      run: () => controller.update(data => setBorders(data, controller.range, lines)),
    });
    return this.createMenuButton('bordersAll', texts.borders, () => [
      [item('bordersAll', 'all'), item('bordersOutline', 'outline'), item('bordersTop', 'top'), item('bordersBottom', 'bottom')],
      [item('bordersNone', 'none')],
    ]);
  }

  private createAlignButton(): HTMLButtonElement {
    const { controller } = this;
    const { texts } = controller;
    const item = (text: string, align: SpreadsheetFormat['align']): MenuItem => ({
      text,
      isChecked: (controller.activeFormat.align ?? '') === align,
      run: () => controller.format({ align: align || null }),
    });
    return this.createMenuButton('alignLeft', texts.align, () => [
      [item(texts.alignAuto, ''), item(texts.alignLeft, 'left'), item(texts.alignCenter, 'center'), item(texts.alignRight, 'right')],
    ]);
  }

  private getSortItems(): MenuItem[][] {
    const { controller } = this;
    const { texts } = controller;
    return [
      [
        { text: texts.sortAscending, icon: 'sort', run: () => void controller.sort(false) },
        { text: texts.sortDescending, icon: 'sortDescending', run: () => void controller.sort(true) },
      ],
    ];
  }
}

/** The currency of the region or language first. */
function getCurrencies(locale: string): string[] {
  const { language, region } = new Intl.Locale(locale);
  const own = { GB: 'GBP', CH: 'CHF', LI: 'CHF', PL: 'PLN', US: 'USD', IE: 'EUR' }[region ?? ''] ?? { en: 'USD', pl: 'PLN' }[language] ?? 'EUR';
  return [own, ...CURRENCIES.filter(currency => currency !== own)];
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** A shortcut as the person's keyboard names it. */
export function getShortcut(key: string): string {
  return IS_MAC ? `⌘${key}` : `Ctrl+${key}`;
}
