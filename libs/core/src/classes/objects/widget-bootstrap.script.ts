import { UPMADE_WIDGET_PORT, UPMADE_WIDGET_PORT_MESSAGE, UPMADE_WIDGET_PROTOCOL_VERSION } from '../../interfaces/widget-protocol.interface';

/** Marks the elements of a widget that move it on the board. */
export const UPMADE_WIDGET_DRAG_ATTRIBUTE = 'data-upmade-drag';

/** The `type` of the window message that tells the start script whether the whole page moves the widget. */
export const UPMADE_WIDGET_DRAG_MESSAGE = 'upmade-widget-drag';

/**
 * The `type` of the window message that asks the start script whether its page is still there. It answers with
 * `upmade/loaded`.
 */
export const UPMADE_WIDGET_CHECK_MESSAGE = 'upmade-widget-check';

/** Wheel events further apart than this, in milliseconds, belong to different gestures. */
const WHEEL_GESTURE_GAP = 200;

/** The board zooms by the factor e for a wheel distance of this many pixels. */
const WHEEL_DISTANCE_PER_ZOOM = 50;

/**
 * The start script of a widget. It runs before any code of the widget, connects the page to the board and sends the
 * input that browsers don't pass on from an iframe (`UpmadeWidgetInput`).
 *
 * `token` proves that the port comes from the document the board has built, not from another page in the same iframe.
 *
 * Kept as text, because bundlers of apps may rewrite functions in a way that only works inside their bundle.
 */
export function createWidgetBootstrapScript(token: string): string {
  return `(() => {
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) {
    delete globalThis[name];
  }

  const { port1, port2 } = new MessageChannel();
  const post = port1.postMessage.bind(port1);
  const send = (method, params) => post(JSON.stringify({ jsonrpc: '2.0', method, params }));
  const sendInput = input => send('upmade/input', input);
  parent.postMessage({ type: '${UPMADE_WIDGET_PORT_MESSAGE}', protocolVersion: ${UPMADE_WIDGET_PROTOCOL_VERSION}, token: '${token}' }, '*', [port2]);
  Object.defineProperty(globalThis, Symbol.for('${UPMADE_WIDGET_PORT}'), { value: port1, configurable: true });
  const sendLoaded = () => send('upmade/loaded', {});
  addEventListener('load', sendLoaded);

  const textField = 'textarea, select, input:not([type=button], [type=checkbox], [type=color], [type=file], [type=image], [type=radio], [type=range], [type=reset], [type=submit])';
  const control = 'a[href], button, input, label, select, summary, textarea, [draggable=true]';
  const dragHandle = '[${UPMADE_WIDGET_DRAG_ATTRIBUTE}]';
  const elementsOf = event => event.composedPath().filter(target => target instanceof Element);
  const isTextField = element => element?.isContentEditable || element?.matches(textField);

  // Calls a listener after those of the widget, so it knows whether one of them called preventDefault().
  const listenLast = (type, listener) => {
    addEventListener(type, () => {
      removeEventListener(type, listener);
      addEventListener(type, listener, { passive: false });
    }, { capture: true, passive: true });
  };

  listenLast('keydown', event => {
    // Safari marks the last key of an input method only with the key code 229.
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'escape') {
      sendInput({ type: 'leave' });
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || (key === 'y' && !event.shiftKey)) && !isTextField(elementsOf(event)[0])) {
      event.preventDefault();
      sendInput({ type: key === 'y' || event.shiftKey ? 'redo' : 'undo' });
    }
  });

  const canScroll = (element, isHorizontal, delta) => {
    const axis = isHorizontal ? 'overflowX' : 'overflowY';
    const root = document.documentElement;
    const rootOverflow = getComputedStyle(root)[axis];
    let overflow = getComputedStyle(element)[axis];
    if (rootOverflow === 'visible') {
      // The page scrolls with the overflow of its body, unless it has its own.
      if (element === document.body) {
        return false;
      }
      if (element === root) {
        overflow = document.body ? getComputedStyle(document.body)[axis] : overflow;
        overflow = overflow === 'visible' ? 'auto' : overflow;
      }
    }
    if (delta === 0 || (overflow !== 'auto' && overflow !== 'scroll')) {
      return false;
    }
    const position = isHorizontal ? element.scrollLeft : element.scrollTop;
    const range = isHorizontal ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
    const start = isHorizontal && getComputedStyle(element).direction === 'rtl' ? -range : 0;
    return delta < 0 ? position > start : position < start + range - 1;
  };

  addEventListener('wheel', event => {
    if (event.ctrlKey) {
      event.preventDefault();
      sendInput({ type: 'zoom', x: event.clientX, y: event.clientY, deltaY: event.deltaY * (event.deltaMode === 1 ? 16 : 1) });
    }
  }, { capture: true, passive: false });

  // Decided once per gesture, so that scrolling past the end of a list doesn't move the board.
  let isPanning = false;
  let lastWheel = -Infinity;
  listenLast('wheel', event => {
    if (event.ctrlKey) {
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const deltaX = event.deltaX * unit;
    const deltaY = event.deltaY * unit;
    if (event.timeStamp - lastWheel > ${WHEEL_GESTURE_GAP}) {
      isPanning = !event.defaultPrevented && !elementsOf(event).some(element => canScroll(element, true, deltaX) || canScroll(element, false, deltaY));
    }
    lastWheel = event.timeStamp;
    if (isPanning && !event.defaultPrevented) {
      event.preventDefault();
      sendInput({ type: 'pan', deltaX, deltaY });
    }
  });

  // A text field keeps the menu of the browser, which can paste and check the spelling.
  listenLast('contextmenu', event => {
    if (!event.defaultPrevented && !isTextField(elementsOf(event)[0])) {
      event.preventDefault();
      sendInput({ type: 'menu', x: event.clientX, y: event.clientY });
    }
  });

  let isDraggable = false;
  addEventListener('message', event => {
    if (event.source !== parent) {
      return;
    }
    if (event.data?.type === '${UPMADE_WIDGET_DRAG_MESSAGE}') {
      event.stopImmediatePropagation();
      isDraggable = event.data.isDraggable === true;
    } else if (event.data?.type === '${UPMADE_WIDGET_CHECK_MESSAGE}') {
      event.stopImmediatePropagation();
      sendLoaded();
    }
  });

  let dragPointer = null;
  const sendMove = (phase, event) => sendInput({ type: 'move', phase, screenX: event.screenX, screenY: event.screenY });
  listenLast('pointerdown', event => {
    if (event.defaultPrevented || event.button !== 0 || !event.isPrimary) {
      return;
    }
    const elements = elementsOf(event);
    const handle = elements.findIndex(element => element.matches(dragHandle));
    if (handle === -1 && (!isDraggable || document.querySelector(dragHandle))) {
      return;
    }
    const inside = handle === -1 ? elements : elements.slice(0, handle);
    if (!inside.some(element => element.isContentEditable || element.matches(control))) {
      dragPointer = event.pointerId;
      sendMove('start', event);
    }
  });
  addEventListener('pointermove', event => {
    if (event.pointerId === dragPointer) {
      sendMove('move', event);
    }
  }, true);
  const endDrag = event => {
    dragPointer = null;
    sendMove('end', event);
  };
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, event => {
      if (event.pointerId === dragPointer) {
        endDrag(event);
      }
    }, true);
  }
  addEventListener('selectstart', event => {
    if (dragPointer !== null) {
      event.preventDefault();
    }
  }, true);

  // Measured on the screen, because the pixels of the page grow with the board.
  const distanceOf = ([first, second]) => Math.hypot(first.screenX - second.screenX, first.screenY - second.screenY);
  let pinchDistance = 0;
  addEventListener('touchstart', ({ touches }) => {
    if (touches.length === 2) {
      pinchDistance = distanceOf(touches);
      if (dragPointer !== null) {
        endDrag(touches[0]);
      }
    }
  }, { capture: true, passive: true });
  addEventListener('touchmove', ({ touches, defaultPrevented }) => {
    if (touches.length !== 2 || defaultPrevented) {
      return;
    }
    const distance = distanceOf(touches);
    if (distance > 0 && pinchDistance > 0 && distance !== pinchDistance) {
      const [first, second] = touches;
      sendInput({ type: 'zoom', x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2, deltaY: ${WHEEL_DISTANCE_PER_ZOOM} * Math.log(pinchDistance / distance) });
    }
    pinchDistance = distance;
  }, { passive: true });

  // A file or link that nothing takes would be opened by the browser.
  const guardDrop = event => {
    const [element] = elementsOf(event);
    const isTaken = event.dataTransfer?.types.includes('Files') ? element?.matches('input[type=file]') : isTextField(element);
    if (!event.defaultPrevented && !isTaken) {
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'none';
      }
    }
  };
  listenLast('dragover', guardDrop);
  listenLast('drop', guardDrop);
})();`;
}
