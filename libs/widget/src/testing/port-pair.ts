import type { WidgetPort } from '../shared/connection';

/**
 * Two connected ports in memory. Unlike a `MessageChannel`, they exist in jsdom, pass on jsdom's `Blob`s, work with
 * fake timers and don't keep Node running. Messages arrive later, one by one and in order.
 */
export function createPortPair(): [WidgetPort, WidgetPort] {
  let isOpen = true;
  const create = (getOther: () => WidgetPort): WidgetPort => ({
    onmessage: null,
    postMessage(message) {
      // Not `queueMicrotask`: fake timers replace it.
      void Promise.resolve().then(() => {
        if (isOpen) {
          getOther().onmessage?.({ data: message } as MessageEvent);
        }
      });
    },
    close() {
      isOpen = false;
    },
  });
  const first: WidgetPort = create(() => second);
  const second: WidgetPort = create(() => first);
  return [first, second];
}
