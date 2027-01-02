import { UPMADE_WIDGET_FOCUS_MESSAGE } from '../objects/widget-bootstrap.script';
import type { UpmadeWidgetObject } from '../objects/widget-object.class';
import type { UpmadeWidgetSession } from '../objects/widget-session.class';
import { UpmadeBaseHandler } from './base.handler';

/** How often the focus is checked. Browsers don't report that it has moved from one iframe to another. */
const CHECK_INTERVAL = 100;

/** A widget that takes the focus more often than this within the time, in milliseconds, is stopped. */
const MAX_THEFTS = 10;
const THEFT_TIME = 600_000;

/**
 * What a widget does this soon after the person has left it isn't counted, in milliseconds. For example, it may close a
 * dialog then, and the browser gives the focus back to the button that has opened it.
 */
const LEAVE_TIME = 1_000;

/**
 * Makes sure that only the widget the person uses has the keyboard. Any other could read what they type into the page,
 * into another widget or into an iframe of the app. What has lost the focus to such a widget gets it back.
 *
 * Widgets report when they get or lose the focus. One with another page in it could hide that, so the element that the
 * browser names is checked all the time as well.
 */
export class UpmadeWidgetFocusHandler extends UpmadeBaseHandler {
  /** The element that has the focus by right. */
  private _owner: Element | null = null;
  /** The element that has just lost the focus, until the current event has been handled. */
  private _lastFocused: Element | null = null;
  private _timer: ReturnType<typeof setInterval> | undefined;
  private readonly _thefts = new WeakMap<UpmadeWidgetSession, number[]>();

  start(): void {
    if (this._timer === undefined) {
      window.addEventListener('focusin', this.handleFocusIn, true);
      window.addEventListener('focusout', this.handleFocusOut, true);
      window.addEventListener('blur', this.handleWindowBlur);
      this._timer = setInterval(() => this.check(), CHECK_INTERVAL);
    }
  }

  stop(): void {
    window.removeEventListener('focusin', this.handleFocusIn, true);
    window.removeEventListener('focusout', this.handleFocusOut, true);
    window.removeEventListener('blur', this.handleWindowBlur);
    clearInterval(this._timer);
    this._timer = undefined;
    this._owner = null;
  }

  /** Whether a widget that is active has the keyboard, also while the browser still names another iframe. */
  hasFocus(widget: UpmadeWidgetObject): boolean {
    return widget.hasFocusedInputElement() || this._owner === widget.elementRef;
  }

  /** A widget has reported that its page got or lost the focus. */
  handleReport(widget: UpmadeWidgetObject, hasFocus: boolean): void {
    if (!hasFocus) {
      this.check();
    } else if (this._core.widgetManager.mayHaveFocus(widget)) {
      this._owner = widget.elementRef;
    } else {
      const focused = findFocused();
      if (focused === widget.elementRef || isPinned(focused)) {
        this.takeBack(widget);
      }
    }
  }

  private readonly handleFocusIn = (event: FocusEvent): void => {
    const [element] = event.composedPath();
    const widget = this.findWidget(element);
    if (element instanceof Element && (!widget || this._core.widgetManager.mayHaveFocus(widget))) {
      this._owner = element;
    }
  };

  private readonly handleFocusOut = (event: FocusEvent): void => {
    const [element] = event.composedPath();
    this._lastFocused = element instanceof Element ? element : null;
    // The next element is the active one only once the event has been handled.
    setTimeout(() => {
      this.check();
      this._lastFocused = null;
    });
  };

  /** The window loses the focus to an iframe, or to another window. */
  private readonly handleWindowBlur = (): void => {
    setTimeout(() => this.check());
  };

  private check(): void {
    const focused = findFocused();
    const widget = this.findWidget(focused);
    if (widget && !this._core.widgetManager.mayHaveFocus(widget)) {
      this.takeBack(widget);
      return;
    }
    const isCertain = !isPinned(focused);
    if (!isCertain) {
      this._core.widgetManager.running.forEach(({ elementRef }) => elementRef?.contentWindow?.postMessage({ type: UPMADE_WIDGET_FOCUS_MESSAGE }, '*'));
    }
    // What a widget has reported is better than a guess.
    if (isCertain || !this.findWidget(this._owner)) {
      this._owner = focused;
    }
  }

  /** The widget whose page is in an iframe. */
  private findWidget(iframe: unknown): UpmadeWidgetObject | undefined {
    return this._core.widgetManager.running.find(({ elementRef }) => elementRef && elementRef === iframe);
  }

  /** Takes the focus from a widget the person doesn't use, and gives it to the element that had it. */
  private takeBack(thief: UpmadeWidgetObject): void {
    const owner = this._lastFocused ?? this._owner;
    thief.elementRef.blur();
    if (owner === thief.elementRef) {
      // The person has just stopped using it.
      this._owner = null;
      return;
    }
    const widget = this.findWidget(owner);
    if (widget) {
      if (this._core.widgetManager.mayHaveFocus(widget)) {
        returnFocus(widget);
      }
    } else if (isIframe(owner)) {
      focusIframe(owner);
    } else {
      (owner as HTMLElement | null)?.focus({ preventScroll: true });
    }
    this.count(thief);
  }

  private count({ session }: UpmadeWidgetObject): void {
    if (!session.isRunning || session.unusedFor < LEAVE_TIME) {
      return;
    }
    const now = performance.now();
    const thefts = [...(this._thefts.get(session) ?? []), now].filter(time => now - time < THEFT_TIME);
    this._thefts.set(session, thefts);
    if (thefts.length > MAX_THEFTS) {
      this._thefts.delete(session);
      session.stop('it kept taking the keyboard focus');
    }
  }
}

const isIframe = (element: Element | null): element is HTMLIFrameElement => element?.tagName === 'IFRAME';

/**
 * Whether `focus()` was called on the iframe. The browser then names it as the active element until something outside of
 * iframes gets the focus, also when the focus has moved on to another iframe. Only then does it match `:focus-within`.
 */
const isPinned = (element: Element | null): element is HTMLIFrameElement => isIframe(element) && element.matches(':focus-within');

/** Gives the focus to the page of an iframe, without pinning the iframe. */
function focusIframe(iframe: HTMLIFrameElement): void {
  if (isPinned(iframe)) {
    iframe.blur();
  }
  iframe.contentWindow?.focus();
}

/** Gives the focus back to a widget, and to the element of its page that had it. */
function returnFocus({ elementRef }: UpmadeWidgetObject): void {
  focusIframe(elementRef);
  elementRef.contentWindow?.postMessage({ type: UPMADE_WIDGET_FOCUS_MESSAGE, isReturned: true }, '*');
}

/** The element with the focus, also inside of shadow roots. For a page in an iframe, this is the iframe. */
function findFocused(): Element | null {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element;
}
