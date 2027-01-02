import { call, expect, test } from '../fixtures/widget-agents.fixture';
import { CHECKLIST, checklistData } from '../fixtures/widgets.fixture';

const ADDRESSES = Array.from({ length: 24 }, (_, index) => `Person ${index + 1}\n${index + 1} Main Street\nSpringfield`);
/** A table with amounts in D2:D12 and a sum of 660. */
const TABLE = Object.fromEntries([
  ...['Month', 'Country', 'Seller', 'Revenue'].map((title, index) => [`${'ABCD'[index]}1`, title]),
  ...Array.from({ length: 11 }, (_, index) => [
    [`A${index + 2}`, `2026-0${(index % 9) + 1}-01`],
    [`B${index + 2}`, 'Austria'],
    [`C${index + 2}`, `Seller ${index + 1}`],
    [`D${index + 2}`, (index + 1) * 10],
  ]).flat(),
]);

test.describe('Widgets and agents', () => {
  test('fills a label sheet with four requests, as one undo step of the person', async ({ board }) => {
    const { status, outputs, requests } = await board.prompt([
      call('observe_canvas'),
      call('create_widget', { widget: 'upmade.document', x: 120, y: 80, name: 'Address labels' }),
      call('call_widget', { objectId: '{created}', action: 'fill_labels', input: JSON.stringify({ preset: 'avery-l7160', texts: ADDRESSES }) }),
      { text: 'Your labels are ready.' },
    ]);
    expect({ status, requests }).toEqual({ status: 'completed', requests: 4 });

    const [, created, filled] = outputs;
    expect(created).toMatchObject({ completed: true, objects: [{ type: 'widget', name: 'Address labels' }], guide: { widget: 'upmade.document', exports: { pdf: 'PDF' } } });
    expect(Object.keys(created.guide.actions)).toContain('fill_labels');
    expect(filled).toMatchObject({ completed: true, result: { labels: 24, overflowing: [] } });

    const [id] = created.objectIds;
    await expect(board.frame(id).getByText('Person 24')).toBeVisible();
    await board.undo();
    await expect(board.objectWrapper({ id })).toHaveCount(0);
  });

  test('adds a total row to the selected spreadsheet, which the agent and the person undo on their own', async ({ board }) => {
    const id = await board.addWidget('upmade.spreadsheet');
    await board.callWidget(id, 'set_cells', { cells: TABLE });
    await board.selectWidget(id);
    await board.addAgent('Ada');
    const readSummary = async () => (await board.prompt([call('observe_canvas')], 'Ada')).outputs[0].objects[0].widget.summary;
    await expect.poll(readSummary).toContain('D12');

    const { status, outputs } = await board.prompt(
      [
        call('observe_canvas'),
        call('read_widget', { objectId: id }),
        call('call_widget', { objectId: id, action: 'get_range', input: '{"range":"A1:D12"}' }),
        call('call_widget', { objectId: id, action: 'set_cells', input: '{"cells":{"A13":"Total","D13":"=SUM(D2:D12)"}}' }),
      ],
      'Ada',
    );
    expect(status).toBe('completed');
    const [observed, read, range, written] = outputs;
    expect(observed.userSelection).toEqual([id]);
    expect(observed.objects[0]).toMatchObject({ type: 'widget', widget: { id: 'upmade.spreadsheet', title: 'Spreadsheet', availability: 'ready', summary: expect.any(String) } });
    expect(observed.objects[0]).not.toHaveProperty('busy');
    expect(read.guide).not.toHaveProperty('dataFormat');
    expect(read.summary).toBe(observed.objects[0].widget.summary);
    expect(range.result.values[1]).toEqual(['2026-01-01', 'Austria', 'Seller 1', 10]);
    expect(written).toMatchObject({ completed: true, objectIds: [id] });

    const readCells = async () => (await board.callWidget<{ values: unknown[][] }>(id, 'get_range', { range: 'A13:D14' })).values.map(row => [row[0], row[3]]);
    expect(await readCells()).toEqual([['Total', 660], [null, null]]);

    await board.callWidget(id, 'set_cells', { cells: { A14: 'Checked' } });
    const undone = await board.prompt([call('undo')], 'Ada');
    expect(undone.outputs).toMatchObject([{ completed: true }]);
    expect((await readCells()).map(([first, last]) => [first, last ?? null])).toEqual([[null, null], ['Checked', null]]);

    const redone = await board.prompt([call('redo')], 'Ada');
    expect(redone.outputs).toMatchObject([{ completed: true }]);
    await board.undo();
    expect(await readCells()).toEqual([['Total', 660], [null, null]]);
  });

  test('lets two agents and a person change a widget at once', async ({ board }) => {
    const id = await board.addChecklist(checklistData('Trip', 'Book train'));
    await board.addAgent('Ada');
    await board.addAgent('Bob');
    const add = (text: string) => [call('call_widget', { objectId: id, action: 'add_items', input: { texts: [text] } })];

    const results = await Promise.all([
      board.prompt(add('Pack'), 'Ada'),
      board.prompt(add('Buy snacks'), 'Bob'),
      board.frame(id).getByLabel('Done').first().click(),
    ]);
    expect(results.slice(0, 2)).toMatchObject([{ outputs: [{ completed: true }] }, { outputs: [{ completed: true }] }]);
    const texts = async () => Object.values((await board.readData(id)).items).map(({ text, done }) => `${text} ${done}`).sort();
    expect(await texts()).toEqual(['Book train true', 'Buy snacks false', 'Pack false']);

    await board.prompt([call('undo')], 'Ada');
    expect(await texts()).toEqual(['Book train true', 'Buy snacks false']);
  });

  test('places a filled widget, and keeps the board as it was if the input is wrong', async ({ board }) => {
    const { outputs } = await board.prompt([
      call('create_widget', { widget: CHECKLIST, x: 50, y: 50, data: JSON.stringify(checklistData('Trip', 'Pack')) }),
      call('update_widget', { objectId: '{created}', data: '{"items":{"item-0":{"done":"yes"}}}' }),
      call('update_widget', { objectId: '{created}', data: '{"items":{"item-0":{"done":true}}}' }),
    ]);
    expect(outputs[0]).not.toHaveProperty('guide');
    expect(outputs[1]).toMatchObject({ completed: false, reason: 'invalid-input', message: expect.stringContaining('items.item-0.done') });
    expect(outputs[2]).toMatchObject({ completed: true });
    await expect(board.frame(outputs[0].objectIds[0]).getByLabel('Done')).toBeChecked();
  });

  test('translates a document that is too long for one answer', async ({ board }) => {
    const pages = Object.fromEntries(
      Array.from({ length: 60 }, (_, index) => [
        `page-${index}`,
        { order: index + 2, width: 210, height: 297, elements: { a: { kind: 'text', order: 1, x: 20, y: 20, width: 170, height: 250, text: `Hello ${index}. `.repeat(100) } } },
      ]),
    );
    const id = await board.addWidget('upmade.document', { data: { pages } });
    const read = async (input: Record<string, string>) => (await board.prompt([call('read_widget', { objectId: id, ...input })])).outputs[0];

    const whole = await read({});
    expect(whole.guide.dataAccess).toBe('write');
    expect(whole.message).toContain('read them with path: "/pages" (');
    const answers = [await read({ path: '/pages' })];
    for (let next; (next = / and from "([^"]+)"\.$/.exec(answers.at(-1).message)); ) {
      answers.push(await read({ path: '/pages', from: next[1] }));
    }
    expect(answers.length).toBeGreaterThan(1);

    const texts = answers.flatMap(({ data }) => Object.entries<any>(data)).filter(([, { elements }]) => elements.a);
    expect(texts).toHaveLength(60);
    const translated = Object.fromEntries(texts.map(([key, { elements }]) => [key, { elements: { a: { text: elements.a.text.replaceAll('Hello', 'Hallo') } } }]));
    expect((await board.prompt([call('update_widget', { objectId: id, data: JSON.stringify({ pages: translated }) })])).outputs).toEqual([{ completed: true, objectIds: [id] }]);
    const { pages: result } = await board.readData<{ pages: Record<string, any> }>(id);
    expect(Object.keys(pages).every(key => result[key].elements.a.text.startsWith('Hallo'))).toBe(true);
  });

  test('stops an action with the stop button of the chat', async ({ board, page }) => {
    await board.registerWidget({
      id: 'test.slow',
      actions: { wait: { description: 'Never ends.', inputSchema: { type: 'object' } } },
      script: `
        listeners.push(({ method }) => {
          if (method === 'tools/call') void report({ isRunning: true });
          if (method === 'notifications/cancelled') void report({ isRunning: null, isCancelled: true });
        });`,
    });
    const id = await board.addWidget('test.slow');
    const prompt = board.prompt([call('create_shape', { x: 500, y: 100, width: 80, height: 40 }), call('call_widget', { objectId: id, action: 'wait' })]);
    await expect.poll(() => board.readData<object>(id)).toEqual({ isRunning: true });

    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    expect(await prompt).toMatchObject({ status: 'stopped', outputs: [{ completed: true }, { completed: false, reason: 'aborted' }] });
    await expect.poll(() => board.readData<object>(id)).toEqual({ isCancelled: true });
  });
});
