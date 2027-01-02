// @vitest-environment jsdom
import { createTestHost } from '@upmade/widget/testing';
import { expect, test } from 'vitest';
import { {{exportName}} } from '../widget.config';

// The test host plays the part of the board. It has to be there before the widget starts.
const host = createTestHost({{exportName}}, {
  data: { items: { a: { text: 'Water the plants', done: false, order: 1 } } },
});
await import('./main');
await host.ready();

const getTasks = () => [...document.querySelectorAll('li span')].map(element => element.textContent);

test('shows what an agent adds', async () => {
  expect(await host.callAction('add_items', { texts: ['Buy milk', 'Call Anna'] })).toEqual({ added: 2 });
  await expect.poll(getTasks).toEqual(['Water the plants', 'Buy milk', 'Call Anna']);
});

test('shows what somebody else changes', async () => {
  host.update({ title: 'Shopping', items: { a: { text: 'Buy bread' } } });
  await expect.poll(getTasks).toContain('Buy bread');
  expect(document.querySelector<HTMLInputElement>('.title')!.value).toBe('Shopping');
});

test('shares a task that is ticked off', async () => {
  document.querySelector<HTMLInputElement>('li input')!.click();
  await host.settled();
  expect(host.data.items.a?.done).toBe(true);
});

test('can be exported as text', async () => {
  const file = await host.runExport('txt');
  expect(await file.text()).toMatch(/^Shopping\n\[x\] Buy bread\n/);
});
