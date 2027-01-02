import { explainError } from '../locales';
import type { SheetResults } from '../results';
import type { SpreadsheetRange, SpreadsheetResult } from '../types';
import { formatValue, numberFormatter } from '../values';
import { h } from './dom';
import { icon } from './icons';
import { isSingleCell } from './selection';
import type { Notice, SheetController } from './sheet-controller';

const NOTICE_TIME = 7_000;
/** Selecting many cells stays smooth this way. */
const DELAY = 80;

interface Statistics {
  /** All filled cells. */
  readonly count: number;
  readonly numbers: number;
  readonly sum: number;
}

/** The line below the cells: messages, and what the selected numbers come to. */
export class StatusBar {
  public readonly root: HTMLElement;
  private readonly message = h('div', { class: 'message', role: 'status' });
  private readonly statistics = h('div', { class: 'statistics' });
  private readonly controller: SheetController;
  private notice?: Notice;
  private noticeTimer?: ReturnType<typeof setTimeout>;
  private timer?: ReturnType<typeof setTimeout>;
  private shownMessage = '';

  constructor(controller: SheetController) {
    this.controller = controller;
    this.root = h('div', { class: 'status-bar', 'data-upmade-drag': true }, this.message, this.statistics);
  }

  public showNotice(notice: Notice | undefined): void {
    clearTimeout(this.noticeTimer);
    this.notice = notice;
    if (notice && !notice.isLasting) this.noticeTimer = setTimeout(() => this.showNotice(undefined), NOTICE_TIME);
    this.renderMessage();
  }

  public render(): void {
    this.renderMessage();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.renderStatistics(), DELAY);
  }

  private renderMessage(): void {
    const { texts, isReadOnly, isLoadingFormulas } = this.controller;
    const { notice } = this;
    const text = notice?.text ?? this.explainActive() ?? (isLoadingFormulas ? texts.loading : isReadOnly ? texts.readOnly : '');
    const key = `${text}:${notice !== undefined}`;
    if (key === this.shownMessage) return;
    this.shownMessage = key;
    this.message.classList.toggle('is-notice', notice !== undefined);
    this.message.replaceChildren(
      h('span', { class: 'message-text', title: text }, text),
      ...(notice?.action ? [h('button', { type: 'button', class: 'link-button', onclick: () => this.runAction(notice) }, notice.action.text)] : []),
      ...(notice ? [h('button', { type: 'button', class: 'close-button', 'aria-label': texts.close, onclick: () => this.showNotice(undefined) }, icon('close'))] : []),
    );
  }

  /** What is wrong with the formula of the active cell. */
  private explainActive(): string | undefined {
    const { active, results, widget, texts } = this.controller;
    const result = widget.context.active ? results.at(active.row, active.col) : undefined;
    return result !== null && typeof result === 'object' ? `${result.error}: ${explainError(result.error, texts)}` : undefined;
  }

  private runAction({ action }: Notice): void {
    this.showNotice(undefined);
    action?.run();
  }

  private renderStatistics(): void {
    const { texts, locale, range, results, data, widget, activeFormat } = this.controller;
    const isShown = widget.context.active && !isSingleCell(range);
    const used = isShown ? results.show(data).usedRange : undefined;
    const clipped = used && { ...range, bottom: Math.min(range.bottom, used.bottom), right: Math.min(range.right, used.right) };
    const { count, numbers, sum } = clipped ? getStatistics(results, clipped) : { count: 0, numbers: 0, sum: 0 };
    // Sums of prices are prices, other formats would mislead.
    const number = activeFormat.number && /^(?:currency|number|percent)/.test(activeFormat.number) ? activeFormat.number : undefined;
    const show = (value: number, format = number) => (format ? formatValue(value, format, locale) : numberFormatter(locale, getDigits(value)).format(value));
    const items =
      count === 0
        ? []
        : numbers > 0
          ? [
              [texts.sum, show(sum)],
              [texts.average, show(sum / numbers)],
              [texts.count, show(count, 'number:0')],
            ]
          : [[texts.count, show(count, 'number:0')]];
    this.statistics.replaceChildren(...items.map(([name, value]) => h('span', { class: 'statistic' }, h('span', { class: 'statistic-name' }, name), ` ${value}`)));
  }
}

/** Two decimal places, more for small numbers. */
function getDigits(value: number): Intl.NumberFormatOptions {
  return Math.abs(value) >= 1 || value === 0 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 };
}

function getStatistics(results: SheetResults, range: SpreadsheetRange): Statistics {
  let [count, numbers, sum] = [0, 0, 0];
  for (let row = range.top; row <= range.bottom; row++) {
    for (let col = range.left; col <= range.right; col++) {
      const result: SpreadsheetResult | undefined = results.at(row, col);
      if (result === undefined || result === null || result === '') continue;
      count++;
      if (typeof result !== 'number') continue;
      numbers++;
      sum += result;
    }
  }
  return { count, numbers, sum };
}
