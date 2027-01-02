import { CHECKLIST, WidgetsPage, checklistData, expect, test } from '../fixtures/widgets.fixture';
import type { ChecklistData } from '../fixtures/widgets.fixture';

test.describe('Widgets', () => {
  test('shows a widget in its size, with its title in a titlebar', async ({ widgets }) => {
    const id = await widgets.addWidget(CHECKLIST);

    await expect(widgets.frame(id).getByLabel('Title')).toHaveValue('To do');
    await expect(widgets.titlebar(id).locator('.object-titlebar-title')).toHaveText('Checklist');
    expect(await widgets.objectWrapper({ id }).locator('iframe').boundingBox()).toEqual({ x: 100, y: 100, width: 320, height: 400 });
  });

  test('adds a widget in the same size at every zoom', async ({ widgets }) => {
    await widgets.setViewportRaw(0, 0, 0.5);
    const id = await widgets.addWidget(CHECKLIST);

    expect(await widgets.objectWrapper({ id }).locator('iframe').boundingBox()).toEqual({ x: 50, y: 50, width: 160, height: 200 });
  });

  test('shows the icon of a widget as an image', async ({ widgets }) => {
    const icon = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/%3E';
    await widgets.registerWidget({ id: 'test.icon', icon });
    const id = await widgets.addWidget('test.icon');

    await expect(widgets.titlebar(id).locator('img')).toHaveAttribute('src', icon);
  });

  test('stores what the person types and ticks, and undoes it from inside the widget', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const frame = widgets.frame(id);

    await frame.getByLabel('New task').fill('Pack');
    await page.keyboard.press('Enter');
    await frame.getByLabel('Done').first().click();
    await expect.poll(async () => Object.values((await widgets.readData(id)).items).map(({ text, done }) => [text, done])).toEqual([
      ['Book train', true],
      ['Pack', false],
    ]);

    await page.keyboard.press('Control+z');
    await expect(frame.getByLabel('Done').first()).not.toBeChecked();
    await expect(frame.getByLabel('Task', { exact: true })).toHaveCount(2);
    await page.keyboard.press('Control+z');
    await expect(frame.getByLabel('Task', { exact: true })).toHaveCount(1);
    await page.keyboard.press('Control+Shift+z');
    await expect(frame.getByLabel('Task', { exact: true })).toHaveCount(2);
  });

  test('undoes text in a text field as one step', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const task = widgets.frame(id).getByLabel('Task', { exact: true });

    await task.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' to Rome');
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].text).toBe('Book train to Rome');

    await page.keyboard.press('Control+z');
    await expect(task).toHaveValue('Book train');
    expect((await widgets.readData(id)).items['item-0'].text).toBe('Book train');
  });

  test('takes input only after it was selected', async ({ widgets, page }) => {
    const id = await widgets.addWidget(CHECKLIST, { data: checklistData('Trip', 'Book train') });
    await widgets.waitForWidget(id);
    await widgets.clearSelection();
    const box = (await widgets.objectWrapper({ id }).boundingBox())!;
    const checkbox = (await widgets.frame(id).getByLabel('Done').boundingBox())!;
    const click = () => page.mouse.click(checkbox.x + checkbox.width / 2, checkbox.y + checkbox.height / 2);

    await click();
    expect((await widgets.getSelectedObjects<{ id: string }>()).map(object => object.id)).toEqual([id]);
    expect((await widgets.readData(id)).items['item-0'].done).toBe(false);
    expect(await widgets.objectWrapper({ id }).boundingBox()).toEqual(box);

    await click();
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].done).toBe(true);
  });

  test('is reached with the keyboard only while it is selected', async ({ widgets, page }) => {
    await page.evaluate(() => {
      for (const position of ['afterbegin', 'beforeend'] as const) {
        document.body.insertAdjacentHTML(position, `<input id="${position}" style="position: fixed; top: 0; left: 600px; z-index: 9999">`);
      }
    });
    const id = await widgets.addWidget(CHECKLIST, { data: checklistData('Trip', 'Book train') });
    await widgets.waitForWidget(id);
    await widgets.clearSelection();
    const iframe = widgets.objectWrapper({ id }).locator('iframe');
    /** Whether the widget gets the keyboard on the way from one end of the page to the other. */
    const isPassed = async (key: string, from: string, to: string): Promise<boolean> => {
      await page.locator(from).focus();
      for (let step = 0; step < 100; step++) {
        await page.keyboard.press(key);
        if (await iframe.evaluate(element => (element.getRootNode() as ShadowRoot).activeElement === element)) {
          return true;
        }
        if (await page.locator(to).evaluate(element => element === document.activeElement)) {
          return false;
        }
      }
      throw new Error(`${to} was not reached.`);
    };

    expect(await isPassed('Tab', '#afterbegin', '#beforeend')).toBe(false);
    expect(await isPassed('Shift+Tab', '#beforeend', '#afterbegin')).toBe(false);

    await widgets.selectWidget(id);
    await expect(iframe).not.toHaveAttribute('tabindex');
    expect(await isPassed('Tab', '#afterbegin', '#beforeend')).toBe(true);
    await expect(widgets.frame(id).getByLabel('Title')).toBeFocused();
    await page.keyboard.type('Holiday');
    await expect.poll(async () => (await widgets.readData(id)).title).toBe('Holiday');
  });

  test('leaves the history of the browser alone when it is loaded again', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip'));
    const readLength = (): Promise<number> => page.evaluate(() => history.length);
    const length = await readLength();
    const reload = async () => {
      await page.evaluate(objectId => (document.querySelector('upmade-engine') as any).core.store.objects.findById(objectId).session.reload(), id);
      await widgets.waitForWidget(id);
      await expect(widgets.frame(id).getByLabel('Title')).toHaveValue('Trip');
    };

    await reload();
    await reload();
    expect(await readLength()).toBe(length);
  });

  test('scrolls to a place of its page, and opens no other page', async ({ widgets, page }) => {
    const warnings: string[] = [];
    page.on('console', message => message.type() === 'warning' && warnings.push(message.text()));
    await widgets.registerWidget({
      id: 'test.links',
      html: `<a href="#end">To the end</a> <a href="https://example.com/">Away</a> <a href="/handled" onclick="event.preventDefault(); this.textContent = 'Handled'">Handle</a>
        <div style="height: 1000px"></div><h2 id="end">End</h2>`,
    });
    const id = await widgets.addActiveWidget('test.links', { y: 500 });
    const frame = widgets.frame(id);
    const token = await frame.locator('script').first().textContent();

    await frame.getByText('Handle').click();
    await expect(frame.getByText('Handled')).toBeVisible();
    await frame.getByText('Away').click();
    await expect.poll(() => warnings).toEqual([expect.stringContaining('"https://example.com/"')]);
    await frame.getByText('To the end').click();
    await expect(frame.locator('h2')).toBeInViewport();

    expect(await frame.locator('script').first().textContent()).toBe(token);
    expect(await widgets.getViewport()).toMatchObject({ translateX: 0, translateY: 0 });
    expect(await page.evaluate(() => [document.scrollingElement!.scrollTop, document.querySelector('upmade-engine')!.scrollTop])).toEqual([0, 0]);
  });

  test('moves with its titlebar', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip'));
    const box = (await widgets.titlebar(id).boundingBox())!;

    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6 + 80, box.y + box.height / 2 + 40, { steps: 8 });
    await page.mouse.up();

    await expect.poll(() => widgets.readWidget(id, 'translateX')).toBeCloseTo(180, 0);
    expect(await widgets.readWidget(id, 'translateY')).toBeCloseTo(140, 0);
  });

  test('moves with an element the widget marks for it', async ({ widgets, page }) => {
    await widgets.registerWidget({ id: 'test.handle', html: '<div data-upmade-drag style="height: 60px"><button>Save</button></div><p>Text</p>' });
    const id = await widgets.addActiveWidget('test.handle');
    await widgets.setViewportRaw(0, 0, 2);
    const drag = async (x: number, y: number) => {
      // The board is drawn a little later than it changes.
      const drawnAt = async () => (await widgets.objectWrapper({ id }).boundingBox())!.x;
      await expect.poll(drawnAt).toBeCloseTo(2 * (await widgets.readWidget<number>(id, 'translateX')), 0);
      const box = (await widgets.frame(id).locator('body').boundingBox())!;
      await page.mouse.move(box.x + x, box.y + y);
      await page.mouse.down();
      await page.mouse.move(box.x + x + 80, box.y + y + 40, { steps: 8 });
      await page.mouse.up();
    };

    await drag(200, 60);
    await expect.poll(() => widgets.readWidget(id, 'translateX')).toBeCloseTo(140, 0);
    expect(await widgets.readWidget(id, 'translateY')).toBeCloseTo(120, 0);

    await drag(20, 15);
    await drag(20, 160);
    expect(await widgets.readWidget(id, 'translateX')).toBeCloseTo(140, 0);

    await widgets.undo();
    expect(await widgets.readWidget(id, 'translateX')).toBe(100);
  });

  test('zooms and pans the board from inside', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip'));
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 60);
    await expect.poll(async () => (await widgets.getViewport()).translateY).toBeLessThan(0);
    const { translateY } = await widgets.getViewport();

    const box = (await widgets.frame(id).getByLabel('Title').boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.wheel(0, 60);
    await expect.poll(async () => (await widgets.getViewport()).translateY).toBeCloseTo(2 * translateY, 1);

    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await expect.poll(async () => (await widgets.getViewport()).scale).toBeGreaterThan(1);
  });

  test('scrolls its own list without moving the board', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', ...Array.from({ length: 30 }, (_, i) => `Task ${i}`)));
    const list = widgets.frame(id).locator('ul');
    await list.hover();

    await page.mouse.wheel(0, 200);
    await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect((await widgets.getViewport()).translateY).toBe(0);
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('zooms the board with two fingers and scrolls its own list with one', async ({ widgets, page }) => {
      const id = await widgets.addChecklist(checklistData('Trip', ...Array.from({ length: 30 }, (_, index) => `Task ${index}`)), { x: 200, y: 50 });
      const box = (await widgets.frame(id).locator('body').boundingBox())!;
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const scrollTops = () =>
        widgets.frame(id).locator('body').evaluate(() => Math.max(...[...document.querySelectorAll('*')].map(element => element.scrollTop)));

      await widgets.drawStrokeTouch([center, { x: center.x, y: center.y - 30 }, { x: center.x, y: center.y - 60 }, { x: center.x, y: center.y - 90 }]);
      await expect.poll(scrollTops).toBeGreaterThan(40);
      expect(await widgets.getViewport()).toMatchObject({ scale: 1, translateX: 0, translateY: 0 });

      const pointed = await widgets.screenToWorld(center.x, center.y);
      await widgets.pinch(center, 80, 160);
      await expect.poll(async () => (await widgets.getViewport()).scale).toBeCloseTo(2, 1);
      const { x, y } = await widgets.screenToWorld(center.x, center.y);
      expect(Math.hypot(x - pointed.x, y - pointed.y)).toBeLessThan(5);

      await widgets.pinch(center, 160, 80);
      await expect.poll(async () => (await widgets.getViewport()).scale).toBeCloseTo(1, 1);
    });
  });

  test('is left with Escape, after which shortcuts belong to the board again', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    await widgets.frame(id).getByLabel('Done').click();
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].done).toBe(true);
    await widgets.frame(id).getByLabel('Task', { exact: true }).click();

    await page.keyboard.press('Escape');

    await expect.poll(() => widgets.getSelectedObjects()).toEqual([]);
    await page.keyboard.type('xyz');
    // Leaving the widget is a step of its own.
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await widgets.readData(id)).items['item-0']).toEqual({ text: 'Book train', done: false, order: 0 });
  });

  test('is deleted with the keyboard only while the person is not working in it', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const task = (await widgets.frame(id).getByLabel('Task', { exact: true }).boundingBox())!;
    const click = () => page.mouse.click(task.x + task.width - 5, task.y + task.height / 2);

    await click();
    await page.keyboard.press('Backspace');
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].text).toBe('Book trai');

    await widgets.clearSelection();
    await click();
    await page.keyboard.press('Delete');
    await expect(widgets.objectWrapper({ id })).toHaveCount(0);
  });

  test('opens the context menu of the board where the person clicked', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const list = (await widgets.frame(id).locator('ul').boundingBox())!;

    await page.mouse.click(list.x + 100, list.y + 120, { button: 'right' });

    const menu = page.locator('upmade-editor upmade-context-menu .menu-container').first();
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(Math.abs(box.x - list.x - 100)).toBeLessThan(20);
    expect(Math.abs(box.y - list.y - 120)).toBeLessThan(20);
  });

  test('shows a placeholder while the widget is not registered, and keeps its data', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const setWidgets = (isRegistered: boolean) =>
      page.evaluate(registered => {
        const editor = document.querySelector('upmade-editor') as any;
        const w = window as any;
        w.__widgets ??= editor.widgets;
        editor.widgets = registered ? w.__widgets : [];
      }, isRegistered);

    await setWidgets(false);
    await expect(widgets.placeholder(id)).toContainText('This widget is not installed');
    await expect(widgets.objectWrapper({ id }).locator('iframe')).toHaveCount(0);

    await setWidgets(true);
    await expect(widgets.frame(id).getByLabel('Task', { exact: true })).toHaveValue('Book train');
    await expect(widgets.placeholder(id)).toHaveCount(0);
  });

  test('keeps running when the app registers the same widgets again', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const task = widgets.frame(id).getByLabel('Task', { exact: true });
    await task.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' to');
    await task.evaluate(() => Object.assign(window, { isSamePage: true }));

    await page.evaluate(async () => {
      const editor = document.querySelector('upmade-editor') as any;
      const { widgets: before } = editor;
      dispatchEvent(new Event('render-app'));
      while (editor.widgets === before) await new Promise(requestAnimationFrame);
    });
    await page.keyboard.type(' Rome');
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].text).toBe('Book train to Rome');
    expect(await task.evaluate(() => (window as any).isSamePage)).toBe(true);
    await widgets.waitForWidget(await widgets.addWidget(CHECKLIST, { x: 500 }));
  });

  test('copies, pastes, deletes and restores a widget with its data', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'), { x: 40, y: 100 });
    const checkbox = widgets.frame(id).getByLabel('Done');

    await widgets.copy();
    await widgets.paste(700, 300);
    const copyId = (await widgets.getSelectedObjects<{ id: string }>())[0].id;
    expect(copyId).not.toBe(id);
    await expect(widgets.frame(copyId).getByLabel('Task', { exact: true })).toHaveValue('Book train');

    await widgets.selectWidget(id);
    await checkbox.click();
    await expect.poll(async () => (await widgets.readData(id)).items['item-0'].done).toBe(true);
    expect((await widgets.readData(copyId)).items['item-0'].done).toBe(false);

    await widgets.removeObject({ id });
    await expect(widgets.objectWrapper({ id })).toHaveCount(0);
    await widgets.undo();
    await expect(widgets.frame(id).getByLabel('Done')).toBeChecked();
    await expect(page.locator('upmade-engine iframe')).toHaveCount(2);
  });

  test('keeps its data when the page is loaded again', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    await widgets.frame(id).getByLabel('Title').fill('Rome');
    await expect.poll(async () => (await widgets.readData(id)).title).toBe('Rome');
    // IndexedDB writes in the background.
    await page.waitForTimeout(500);

    await page.reload();
    await widgets.open();

    await expect(widgets.frame(id).getByLabel('Title')).toHaveValue('Rome');
    await expect(widgets.frame(id).getByLabel('Task', { exact: true })).toHaveValue('Book train');
  });

  test('syncs between two tabs and keeps the caret while someone else types', async ({ widgets, page, context }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const other = new WidgetsPage(await context.newPage());
    await other.open();
    const theirs = other.frame(id);
    await expect(theirs.getByLabel('Task', { exact: true })).toHaveValue('Book train');
    await other.waitForWidget(id);
    await other.selectWidget(id);

    const mine = widgets.frame(id).getByLabel('Task', { exact: true });
    await mine.click();
    await mine.evaluate((input: HTMLInputElement) => input.setSelectionRange(5, 5));
    const task = theirs.getByLabel('Task', { exact: true });
    await task.click();
    await other.page.keyboard.press('End');
    await other.page.keyboard.type(' today');
    await expect(mine).toHaveValue('Book train today');
    await theirs.getByLabel('Done').click();
    await expect(widgets.frame(id).getByLabel('Done')).toBeChecked();

    expect(await mine.evaluate((input: HTMLInputElement) => [input.selectionStart, document.activeElement === input])).toEqual([5, true]);
    await page.bringToFront();
    await page.keyboard.type('the ');
    await expect(task).toHaveValue('Book the train today');
    expect((await widgets.readData(id)).items['item-0']).toEqual({ text: 'Book the train today', done: true, order: 0 });
  });

  test('runs actions and exports from code, also outside the viewport', async ({ widgets, page }) => {
    const id = await widgets.addWidget(CHECKLIST, { x: 20_000, y: 0, data: checklistData('Trip: 1', 'Book train') });
    const result = await page.evaluate(async objectId => {
      const editor = document.querySelector('upmade-editor') as any;
      const output = await editor.callWidget(objectId, 'add_items', { texts: ['Pack', 'Water plants'] });
      await editor.updateWidget(objectId, { items: { 'item-0': { done: true } } });
      const file: File = await editor.exportWidget(objectId, 'txt');
      const error = await editor.callWidget(objectId, 'add_items', { texts: 1 }).catch((reason: any) => ({ code: reason.code, path: reason.path }));
      return { output, error, name: file.name, type: file.type, text: await file.text() };
    }, id);

    expect(result).toEqual({
      output: { added: 2 },
      error: { code: 'invalid', path: '/texts' },
      name: 'Checklist.txt',
      type: 'text/plain',
      text: 'Trip: 1\n[x] Book train\n[ ] Pack\n[ ] Water plants',
    });

    await widgets.undo();
    await widgets.undo();
    expect(Object.keys((await widgets.readData<ChecklistData>(id)).items)).toEqual(['item-0']);
  });
});
