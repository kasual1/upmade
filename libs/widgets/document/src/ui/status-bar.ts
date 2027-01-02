import { fillIn } from '../locales';
import { iconButton, labelledButton, markAsMenu } from './controls';
import { h } from './dom';
import type { Editor } from './editor';
import type { PagesView, Zoom } from './pages-view';
import { openMenu } from './popover';

const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const MENU_STEPS = [0.5, 1, 2];
const MAX_LISTED = 50;
const MAX_QUOTE = 24;

/** The line at the bottom: which page is visible, messages, what to check before printing, and the zoom. */
export function createStatusBar(editor: Editor, pages: PagesView): { root: HTMLElement; update(): void } {
  const { texts, widget } = editor;
  const go = (step: number) => {
    const ids = editor.pages.map(([id]) => id);
    editor.showPage(ids[ids.indexOf(editor.currentPage) + step]);
  };
  const previous = iconButton('previous', texts.previousPage, () => go(-1));
  const next = iconButton('next', texts.nextPage, () => go(1));
  const position = h('span', { className: 'page-position' });
  const navigation = h('div', { className: 'group' }, previous, position, next);
  const notice = h('div', { className: 'notice', role: 'status' });

  const problems = markAsMenu(
    labelledButton('warning', '', () =>
      openMenu(
        problems,
        editor.problems.slice(0, MAX_LISTED).map(({ page, element, problem, characters = '' }) => {
          const item = editor.data.pages[page]?.elements[element];
          const quote = item?.kind === 'text' ? ` (${shorten(item.text)})` : '';
          return {
            text: fillIn(texts[problem], { characters }) + quote,
            run: () => {
              editor.select(page, [element]);
              editor.viewport.reveal(page, element);
              editor.viewport.focus();
            },
          };
        }),
      ),
    ),
  );
  problems.classList.add('problems');
  const problemCount = problems.querySelector('.label')!;

  const step = (direction: 1 | -1) => {
    const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
    const zoom = steps.find(value => (value - pages.zoom) * direction > 0.01);
    if (zoom) {
      pages.setZoom(zoom);
    }
  };
  const percent = (value: number) => value.toLocaleString(widget.context.locale, { style: 'percent' });
  const zoomButton = markAsMenu(
    h('button', {
      type: 'button',
      className: 'button zoom',
      title: texts.zoom,
      onclick: () => {
        const choice = (text: string, mode: Zoom) => ({
          text,
          isChecked: pages.mode === mode,
          run: () => pages.setZoom(mode),
        });
        openMenu(zoomButton, [
          choice(texts.fitWidth, 'width'),
          choice(texts.fitPage, 'page'),
          ...MENU_STEPS.map(value => choice(percent(value), value)),
        ]);
      },
    }),
  );
  const zoomOut = iconButton('minus', texts.zoomOut, () => step(-1));
  const zoomIn = iconButton('plus', texts.zoomIn, () => step(1));

  return {
    root: h(
      'footer',
      { className: 'bar status-bar' },
      navigation,
      problems,
      notice,
      h('div', { className: 'group is-last', role: 'group', 'aria-label': texts.zoom }, zoomOut, zoomButton, zoomIn),
    ),
    update() {
      const ids = editor.pages.map(([id]) => id);
      const index = ids.indexOf(editor.currentPage);
      navigation.hidden = ids.length < 2;
      position.textContent = `${index + 1} / ${ids.length}`;
      previous.disabled = index <= 0;
      next.disabled = index >= ids.length - 1;
      if (notice.textContent !== editor.notice) {
        notice.textContent = editor.notice;
      }
      const count = editor.problems.length;
      problems.hidden = !count || !editor.isEditable;
      problems.title = fillIn(texts.problems, { count });
      problems.setAttribute('aria-label', problems.title);
      problemCount.textContent = String(count);
      zoomButton.textContent = percent(pages.zoom);
      zoomButton.setAttribute('aria-label', `${texts.zoom}: ${zoomButton.textContent}`);
      zoomOut.disabled = pages.zoom <= ZOOM_STEPS[0];
      zoomIn.disabled = pages.zoom >= ZOOM_STEPS.at(-1)!;
    },
  };
}

function shorten(text: string): string {
  const [line] = text.trim().split('\n');
  return line.length > MAX_QUOTE ? `${line.slice(0, MAX_QUOTE)}…` : line;
}
