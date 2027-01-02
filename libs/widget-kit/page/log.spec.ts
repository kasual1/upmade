import { jest } from '@jest/globals';
import { explainError, explainRefusal, explainWarning, Log } from './log.js';

const send = (log: Log, direction: 'received' | 'sent', message: object, files = 0) =>
  log.addMessage('You', { kind: 'message', direction, text: JSON.stringify(message), files });
const titles = ({ entries }: Log) => entries.map(({ title }) => title.replace(/\d+ ms/, 'N ms'));

describe('Log', () => {
  it('counts what repeats and the problems nobody has seen', () => {
    const log = new Log();
    const onChange = jest.fn();
    log.onChange(onChange);
    log.add({ origin: 'You', level: 'error', title: 'Boom' });
    log.add({ origin: 'You', level: 'error', title: 'Boom' });
    log.add({ origin: 'Somebody else', level: 'error', title: 'Boom' });
    log.add({ origin: 'You', level: 'console', title: 'Hi' });
    expect(log.entries.map(({ count, origin }) => [origin, count])).toEqual([
      ['You', 2],
      ['Somebody else', 1],
      ['You', 1],
    ]);
    expect(log.unseen).toBe(3);
    expect(onChange).toHaveBeenCalledTimes(4);
    log.clear();
    expect(log).toMatchObject({ entries: [], unseen: 0 });
  });

  it('keeps a limited number of entries', () => {
    const log = new Log();
    for (let i = 0; i < 600; i++) {
      log.add({ origin: 'You', level: 'console', title: String(i) });
    }
    expect(log.entries).toHaveLength(500);
    expect(log.entries.at(-1)!.title).toBe('599');

    log.add({ origin: 'You', level: 'error', title: 'Boom' });
    for (let i = 0; i < 600; i++) {
      send(log, 'sent', { method: `a/${i}` });
    }
    expect(log.entries).toHaveLength(500);
    expect(titles(log)).toContain('Boom');
  });

  it('shows an answer with its request', () => {
    const log = new Log();
    send(log, 'sent', { id: 1, method: 'upmade/data/update', params: { patch: { a: 1 }, group: 'a' } });
    send(log, 'received', { id: 1, method: 'upmade/export', params: { name: 'pdf' } });
    send(log, 'received', { id: 1, result: {} });
    send(log, 'sent', { id: 1, result: { name: 'a.pdf' } }, 1);
    send(log, 'sent', { id: 2, method: 'tools/call', params: {} });
    send(log, 'received', { id: 2, result: { isError: true, message: 'No.' } });
    send(log, 'received', { id: 7, result: {} });
    expect(titles(log)).toEqual([
      'Widget → board: upmade/data/update (N ms)',
      'Board → widget: upmade/export (N ms with a file)',
      'Widget → board: tools/call (refused, N ms)',
    ]);
    expect(log.entries[1]!.detail).toBe('{\n  "name": "pdf"\n}\nAnswer: {\n  "name": "a.pdf"\n}');
    expect(log.entries[2]!.detail).toBe('Answer: No.');
  });

  it('shortens long messages', () => {
    const log = new Log();
    send(log, 'sent', { method: 'a', params: { text: 'x'.repeat(50_000) } });
    expect(log.entries[0]!.detail).toMatch(/^.{1,}\n.*\n… and 30\d+ characters more$/s);
  });

  it('warns once about many steps to undo', () => {
    const log = new Log();
    const update = (params: object) => send(log, 'sent', { method: 'upmade/data/update', params });
    for (let i = 0; i < 20; i++) {
      update({ group: 'drag' });
      update({ history: false });
    }
    expect(log.unseen).toBe(0);
    for (let i = 0; i < 20; i++) {
      update({});
    }
    expect(log.unseen).toBe(1);
  });
});

it.each([
  ['dialog', 'alert()', 'alert() does nothing in a widget.'],
  ['window', '', "A widget can't open windows."],
  ['connect-src', 'https://api.acme.com/a', 'because nothing approves it. Add it to "network" in widget.dev.ts.'],
  ['connect-src', 'https://acme.com/a', 'acme.com. Declare it in "permissions.network"'],
  ['script-src', 'eval', "eval() and new Function() don't work"],
  ['script-src-elem', 'https://acme.com/a.js', 'Everything a widget runs has to be in its package.'],
  ['img-src', 'https://acme.com/a.png', 'The image https://acme.com/a.png can\'t be loaded. Put the file'],
  ['base-uri', '', 'The browser refused something because of its rule "base-uri".'],
])('explains %s %s', (refusal, detail, text) => {
  expect(explainRefusal(refusal, detail, ['api.acme.com'])).toContain(text);
});

it('explains errors and warnings in the words of authors', () => {
  expect(explainError("Failed to read the 'localStorage' property")).toContain('widget.data');
  expect(explainError('Boom')).toBeUndefined();
  expect(
    explainWarning(
      '[Upmade] Widget "a.b" runs without these services:\n- a: B.\nTo provide them, register the widget as { widget,\n services: {} }.',
    ),
  ).toBe('Widget "a.b" runs without these services:\n- a: B.\nwidget.dev.ts can provide them.');
  expect(explainWarning('[Upmade] No remote asset storage provider was found.')).toBeNull();
});
