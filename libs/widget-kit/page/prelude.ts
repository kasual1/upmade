/*
 * Runs in the widget's page, after the start script of the board and before the code of the widget. Reports what the
 * widget does and what the browser refuses to it. It must not change how the widget behaves.
 */
import { READ_ONLY_MESSAGE, REPORT_MESSAGE, type Refusal, type Report } from './reports.js';

/** In characters. */
const MAX_TEXT = 10_000;

const report = (content: Report) => parent.postMessage({ type: REPORT_MESSAGE, report: content }, '*');
const refuse = (refusal: Refusal, detail: unknown) => report({ kind: 'refused', refusal, detail: toText(detail) });

function toText(value: unknown): string {
  if (typeof value === 'string') {
    return value.slice(0, MAX_TEXT);
  }
  if (value instanceof Error) {
    const { message, name, stack = '' } = value;
    // Firefox and Safari leave the message out of the stack.
    return (stack.includes(message) ? stack : `${name}: ${message}\n${stack}`).slice(0, MAX_TEXT);
  }
  try {
    return (JSON.stringify(value) ?? String(value)).slice(0, MAX_TEXT);
  } catch {
    return String(value);
  }
}

for (const level of ['debug', 'error', 'info', 'log', 'warn'] as const) {
  const write = console[level].bind(console);
  console[level] = (...values: unknown[]) => {
    write(...values);
    const text = values.map(toText).join(' ');
    // The listener below reports these links too, with those that the board leaves to the browser.
    if (!text.startsWith('[Upmade widget] The link to ')) {
      report({ kind: 'console', level, text });
    }
  };
}

const reportError = (error: unknown, fallback: string) => {
  const { message = fallback, stack = '' } = error instanceof Error ? error : { message: toText(error ?? fallback) };
  report({ kind: 'error', message, stack });
};
addEventListener('error', event => reportError(event.error, event.message));
addEventListener('unhandledrejection', event => reportError(event.reason, 'A promise was rejected.'));
addEventListener('securitypolicyviolation', event =>
  refuse(event.effectiveDirective, event.blockedURI === 'inline' ? event.sample : event.blockedURI),
);

// The sandbox ignores these calls.
for (const [name, result] of Object.entries({ alert: undefined, confirm: false, print: undefined, prompt: null })) {
  Object.assign(globalThis, {
    [name]: () => {
      refuse('dialog', `${name}()`);
      return result;
    },
  });
}
globalThis.open = address => {
  refuse('window', address ?? '');
  return null;
};

// After the listeners of the widget, which may handle the click themselves.
addEventListener('click', event => {
  const elements = event.composedPath().filter(target => target instanceof Element);
  const link = elements.find(element => element instanceof HTMLAnchorElement || element instanceof SVGAElement);
  const button = elements.find(element => element.matches('button, input[type=submit], input[type=image]')) as
    | HTMLButtonElement
    | HTMLInputElement
    | undefined;
  if (event.defaultPrevented) {
    return;
  }
  const address = link?.getAttribute('href') ?? '';
  if (address && !address.startsWith('#')) {
    refuse('link', address);
  } else if (button?.form && button.type !== 'button' && button.type !== 'reset') {
    refuse('form', '');
  }
});

const port = (globalThis as { [key: symbol]: MessagePort | undefined })[Symbol.for('upmade.widget.port')]!;
const reportMessage = (direction: 'received' | 'sent', message: unknown) => {
  const [text, ...files] = Array.isArray(message) ? (message as [string, ...Blob[]]) : [message as string];
  report({ kind: 'message', direction, text, files: files.length });
};
const post = port.postMessage.bind(port);
port.postMessage = (message: unknown, ...others: unknown[]) => {
  reportMessage('sent', message);
  post(message, ...(others as []));
};
port.addEventListener('message', event => reportMessage('received', event.data));

addEventListener('message', event => {
  if (event.source === parent && event.data?.type === READ_ONLY_MESSAGE) {
    event.stopImmediatePropagation();
    const params = { readOnly: event.data.readOnly === true };
    const data = JSON.stringify({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params });
    port.dispatchEvent(new MessageEvent('message', { data }));
  }
});
