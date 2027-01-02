import type { TextKey } from './texts';

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const ICONS = {
  add: icon(
    '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/><circle cx="9" cy="9" r="2"/>',
  ),
  remove: icon(
    '<path d="m3.6 17.5 9.9-9.9a1.4 1.4 0 0 1 2 0l.9.9a1.4 1.4 0 0 1 0 2l-9.9 9.9a1.4 1.4 0 0 1-2 0l-.9-.9a1.4 1.4 0 0 1 0-2Z"/><path d="m11.5 9.6 2.9 2.9"/><path d="M7 3v4"/><path d="M5 5h4"/><path d="M19 13v4"/><path d="M17 15h4"/><path d="M18 3v2"/><path d="M17 4h2"/>',
  ),
  compare: icon(
    '<path d="M8 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3"/><path d="M16 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3"/><path d="M12 3v18"/>',
  ),
  undo: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  replace: icon(
    '<path d="M21 12a9 9 0 0 0-15-6.7L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15 6.7l3-2.7"/><path d="M16 16h5v5"/>',
  ),
  download: icon('<path d="M12 15V3"/><path d="m7 10 5 5 5-5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>'),
  handle: icon('<path d="m9 7-5 5 5 5"/><path d="m15 7 5 5-5 5"/>'),
  cancel: icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

const iconButton = (name: 'undo' | 'replace' | 'download') =>
  `<button type="button" class="${name}" data-label="${name}">${ICONS[name]}</button>`;

document.body.innerHTML = `
  <main>
    <button type="button" class="empty">
      ${ICONS.add}<strong data-text="add"></strong><span data-text="addHint"></span>
    </button>
    <div class="frame">
      <img class="after" alt="">
      <img class="before" alt="">
      <span class="tag" data-text="before"></span>
      <span class="tag" data-text="after"></span>
      <div class="divider">${ICONS.handle}</div>
      <input type="range" min="0" max="100" value="50" data-label="compareSlider">
    </div>
    <div class="toolbar">
      <button type="button" class="remove">${ICONS.remove}<span data-text="remove"></span></button>
      <button type="button" class="compare">${ICONS.compare}<span data-text="compare"></span></button>
      ${iconButton('undo')}${iconButton('replace')}${iconButton('download')}
    </div>
    <div class="busy" role="status">
      <i></i><span></span><button type="button" data-label="cancel">${ICONS.cancel}</button>
    </div>
    <p class="error" role="alert"></p>
  </main>
  <input type="file" accept="image/*" hidden>`;

const find = <E extends HTMLElement>(selector: string) => document.querySelector<E>(selector)!;

export const view = {
  main: find('main'),
  empty: find('.empty'),
  frame: find('.frame'),
  before: find<HTMLImageElement>('.before'),
  after: find<HTMLImageElement>('.after'),
  slider: find<HTMLInputElement>('[type=range]'),
  remove: find('.remove'),
  compare: find('.compare'),
  undo: find<HTMLButtonElement>('.undo'),
  replace: find('.replace'),
  download: find('.download'),
  busy: find('.busy'),
  busyText: find('.busy span'),
  cancel: find('.busy button'),
  error: find('.error'),
  file: find<HTMLInputElement>('[type=file]'),

  setTexts(texts: Record<TextKey, string>) {
    document.querySelectorAll<HTMLElement>('[data-text]').forEach(element => {
      element.textContent = texts[element.dataset.text as TextKey];
    });
    document.querySelectorAll<HTMLElement>('[data-label]').forEach(element => {
      element.title = texts[element.dataset.label as TextKey];
      element.ariaLabel = element.title;
    });
  },
};
