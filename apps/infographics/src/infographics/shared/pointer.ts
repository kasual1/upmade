import { wait } from './stage';

/**
 * A mouse pointer that a scene moves by itself, so one sees what is clicked. It looks like the pointer of the recorder
 * (tools/recorder), which draws the real mouse: the editor's default cursor, with a ripple on each click.
 */

const POINTER_SIZE = 24;
/** Where the tip is in the drawing. */
const HOTSPOT = 4;

const POINTER_SVG = `<svg width="${POINTER_SIZE}" height="${POINTER_SIZE}" viewBox="0 0 24 24" fill="#fff" stroke="#000" stroke-width="1.5"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/></svg>`;

/** Above everything, below the recorder's own pointer. */
const Z_INDEX = '2147483645';

const FADE = 160;
const PRESS = 110;

/** Marks the element under the pointer, see `withPointedStyles`. */
const POINTED = 'data-pointed';

interface Point {
  x: number;
  y: number;
}

/** Finds the element to click, or nothing when there is nothing to click anymore. Asked again until the click, since it may move. */
export type FindElement = () => Element | null | undefined;

export interface ScenePointer {
  /** Moves to the middle of the element, rests on it for `hover` milliseconds and clicks it. Stops once it is gone. */
  click(find: FindElement, hover: number): Promise<void>;
  /** Fades out and goes away. Without a fade when the scene was aborted. */
  remove(): Promise<void>;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));

const styledRoots = new WeakSet<ShadowRoot>();

/** Scripted events don't trigger `:hover`, so the hover styles of a component also apply to its `POINTED` elements. */
function withPointedStyles(root: ShadowRoot) {
  if (styledRoots.has(root)) {
    return;
  }
  styledRoots.add(root);
  const rules = [...root.adoptedStyleSheets, ...root.styleSheets]
    .flatMap(sheet => [...sheet.cssRules])
    .map(rule => rule.cssText)
    .filter(css => css.includes(':hover'));
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(rules.join('\n').replace(/:hover/g, `[${POINTED}]`));
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/** Shows a pointer whose tip is at `start`, in screen pixels of the page. */
export function showPointer(start: Point, signal: AbortSignal): ScenePointer {
  let position = start;
  let pointed: Element | null = null;

  const element = document.createElement('div');
  element.innerHTML = POINTER_SVG;
  Object.assign(element.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: `${POINTER_SIZE}px`,
    height: `${POINTER_SIZE}px`,
    transformOrigin: `${HOTSPOT}px ${HOTSPOT}px`,
    pointerEvents: 'none',
    zIndex: Z_INDEX,
  });
  const place = () => {
    element.style.translate = `${position.x - HOTSPOT}px ${position.y - HOTSPOT}px`;
  };
  place();
  document.body.append(element);
  element.animate({ opacity: [0, 1] }, FADE);

  const point = (next: Element | null) => {
    pointed?.removeAttribute(POINTED);
    pointed = next;
    next?.setAttribute(POINTED, '');
  };

  const middleOf = (find: FindElement): Point | null => {
    const box = find()?.getBoundingClientRect();
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
  };

  const moveTo = async (find: FindElement) => {
    const from = position;
    const first = middleOf(find);
    if (!first) {
      return;
    }
    const duration = Math.min(900, 350 + Math.hypot(first.x - from.x, first.y - from.y) * 1.5);
    const started = performance.now();
    for (let t = 0; t < 1; ) {
      const now = await nextFrame();
      signal.throwIfAborted();
      t = Math.min(1, Math.max(0, (now - started) / duration));
      const to = middleOf(find);
      if (!to) {
        return;
      }
      const k = easeInOut(t);
      position = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      place();
    }
  };

  const ripple = () => {
    const ring = document.createElement('div');
    Object.assign(ring.style, {
      position: 'fixed',
      left: `${position.x - 18}px`,
      top: `${position.y - 18}px`,
      boxSizing: 'border-box',
      width: '36px',
      height: '36px',
      borderRadius: '50%',
      background: 'rgba(59, 130, 246, 0.35)',
      border: '2px solid rgba(59, 130, 246, 0.8)',
      pointerEvents: 'none',
      zIndex: Z_INDEX,
    });
    element.before(ring);
    ring.animate({ transform: ['scale(0.3)', 'scale(1.4)'], opacity: [1, 0] }, { duration: 450, easing: 'ease-out' }).onfinish = () => ring.remove();
  };

  return {
    async click(find, hover) {
      await moveTo(find);
      const target = find();
      if (!target) {
        return;
      }
      const root = target.getRootNode();
      if (root instanceof ShadowRoot) {
        withPointedStyles(root);
      }
      point(target);
      await wait(hover, signal);
      if (!find()) {
        point(null);
        return;
      }

      element.style.scale = '0.85';
      ripple();
      await wait(PRESS, signal);
      element.style.scale = '1';
      point(null);
      // `detail` tells a mouse click from one of the keyboard.
      find()?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1 }));
    },
    async remove() {
      point(null);
      if (!signal.aborted) {
        await element.animate({ opacity: [1, 0] }, { duration: FADE, fill: 'forwards' }).finished;
      }
      element.remove();
    },
  };
}
