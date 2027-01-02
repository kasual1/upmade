import { readFile } from 'node:fs/promises';
import { DOCUMENT, expect, test } from '../fixtures/official-widgets.fixture';
import type { OfficialWidgetsPage } from '../fixtures/official-widgets.fixture';

const text = (order: number, y: number, value: string) => ({ kind: 'text', order, x: 20, y, width: 100, height: 10, text: value });
const onePage = (elements: object) => ({ pages: { p1: { order: 1, width: 210, height: 297, elements } } });

/** Small enough for the window of the test. */
const size = { width: 700, height: 500 };

interface Page {
  elements: Record<string, { text?: string; x: number; y: number; height: number }>;
  labels?: object;
}

const readPages = async (widgets: OfficialWidgetsPage, id: string) => Object.values((await widgets.readData<{ pages: Record<string, Page> }>(id)).pages);
const readTexts = async (widgets: OfficialWidgetsPage, id: string) =>
  (await readPages(widgets, id)).flatMap(({ elements }) => Object.values(elements).map(element => element.text));

test.describe('Document widget', () => {
  test('writes a text, moves it and undoes both', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, size);
    const element = widgets.frame(id).locator('.element');

    await widgets.frame(id).getByRole('button', { name: 'Text', exact: true }).click();
    await page.keyboard.type('Summer party');
    await expect.poll(() => readTexts(widgets, id)).toEqual(['Summer party']);
    await page.keyboard.press('Escape');

    const [{ elements }] = await readPages(widgets, id);
    const [{ x, y }] = Object.values(elements);
    const box = (await element.boundingBox())!;
    const [left, top] = [box.x + box.width * 0.3, box.y + box.height / 2];
    await page.mouse.move(left, top);
    await page.mouse.down();
    await page.mouse.move(left + 60, top + 120, { steps: 8 });
    await page.mouse.up();
    const readPlace = async () => {
      const [moved] = Object.values((await readPages(widgets, id))[0].elements);
      return moved && [moved.x, moved.y];
    };
    await expect.poll(async () => (await readPlace())?.[1]).toBeGreaterThan(y + 20);

    await page.keyboard.press('Control+z');
    await expect.poll(readPlace).toEqual([x, y]);
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await readTexts(widgets, id))[0]).not.toBe('Summer party');
  });

  test('starts a text on an empty page, with tabs, and below it a pasted one', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, size);
    const hint = widgets.frame(id).getByText('Start typing');
    await expect(hint).toBeVisible();

    await widgets.frame(id).locator('.page-frame').click();
    await page.keyboard.type('Name:');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Anna');
    await page.keyboard.press('Enter');
    await page.keyboard.type('City:');
    await expect.poll(() => readTexts(widgets, id)).toEqual(['Name:\tAnna\nCity:']);
    await expect(hint).toBeHidden();
    await page.keyboard.press('Escape');

    await page.evaluate(() => navigator.clipboard.writeText('We are celebrating a party. '.repeat(200)));
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await readTexts(widgets, id)).length).toBe(2);
    const readBoxes = async () => Object.values((await readPages(widgets, id))[0].elements);
    await expect.poll(async () => (await readBoxes())[1].height).toBeGreaterThan(257);
    const [first, second] = await readBoxes();
    expect(first).toMatchObject({ x: 20, y: 20, width: 170 });
    expect(second).toMatchObject({ x: 20, y: 20 + first.height, width: 170 });

    await Promise.all([page.waitForEvent('download'), widgets.frame(id).getByRole('button', { name: 'Save as PDF' }).click()]);
    await expect(widgets.frame(id).getByText('The PDF is saved. Please check: Lies outside the page')).toBeVisible();

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await readTexts(widgets, id)).length).toBe(1);
  });

  test('makes the box high enough for what is typed', async ({ widgets, page }) => {
    const sizes = [8, 11, 12, 15, 24];
    const pages = sizes.map(fontSize => {
      const elements = { [`size-${fontSize}`]: { ...text(1, 20, 'x'), height: fontSize * 0.46, fontSize } };
      return [`p${fontSize}`, { order: fontSize, width: 210, height: 297, elements }];
    });
    const id = await widgets.addActiveWidget(DOCUMENT, { ...size, data: { pages: Object.fromEntries(pages) } });
    for (const fontSize of sizes) {
      await widgets.frame(id).locator(`[data-id="size-${fontSize}"]`).click();
      await page.keyboard.press('Enter');
      for (let line = 1; line <= 12; line++) {
        await page.keyboard.type(`${line}`);
        expect(await widgets.callWidget(id, 'check_layout'), `${line} lines in ${fontSize} pt`).toEqual({ problems: [] });
        await page.keyboard.press('Enter');
      }
      await page.keyboard.press('Escape');
    }
  });

  test('has a menu for elements and pages, and leaves the rest to the board', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, { ...size, data: onePage({ a: text(1, 20, 'Hello'), b: text(2, 50, 'World') }) });
    const frame = widgets.frame(id);
    const menu = frame.getByRole('menu');
    const sheet = (await frame.locator('.page-frame').boundingBox())!;
    const boardMenu = page.locator('upmade-context-menu').getByRole('button', { name: 'Delete', exact: true });

    await frame.locator('[data-id="a"]').click({ button: 'right' });
    await expect(boardMenu).toBeHidden();
    await menu.getByRole('menuitem', { name: 'Cut' }).click();
    await expect.poll(() => readTexts(widgets, id)).toEqual(['World']);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Hello');
    await page.mouse.click(sheet.x + 300, sheet.y + 300, { button: 'right' });
    await menu.getByRole('menuitem', { name: 'Paste' }).click();
    await expect.poll(() => readTexts(widgets, id)).toEqual(['World', 'Hello']);

    await page.keyboard.press('ContextMenu');
    await expect(menu.getByRole('menuitem', { name: 'Cut' })).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect.poll(() => readTexts(widgets, id)).toEqual(['World']);

    const box = (await frame.locator('[data-id="b"]').boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 20, y: box.y + 10 }] });
    await expect(menu).toBeVisible();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await menu.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect.poll(() => readTexts(widgets, id)).toEqual(['World', 'World']);

    await page.mouse.click(sheet.x - 10, sheet.y + 100, { button: 'right' });
    await expect(boardMenu).toBeVisible();
    await expect(menu).toBeHidden();
  });

  test('turns pasted addresses into label sheets and a PDF', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, size);
    const frame = widgets.frame(id);

    await frame.getByRole('button', { name: 'Labels', exact: true }).click();
    const dialog = frame.getByRole('dialog', { name: 'Label sheet' });
    const addresses = Array.from({ length: 25 }, (_, index) => `Person ${index + 1}\n${index + 1} Main Street`);
    await dialog.getByLabel('Texts for the labels').fill(addresses.join('\n\n'));
    await expect(dialog.getByText('Labels: 25, pages: 2')).toBeVisible();
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toBeHidden();

    // A4 sheets of Avery L7160 have 21 labels.
    await expect.poll(async () => (await readPages(widgets, id)).map(({ elements }) => Object.keys(elements).length)).toEqual([21, 4]);
    await expect(frame.getByText('25 Main Street')).toBeAttached();
    expect(await widgets.callWidget(id, 'check_layout')).toEqual({ problems: [] });

    const { name, type, content } = await widgets.exportWidget(id, 'pdf');
    expect([name, type]).toEqual(['Document.pdf', 'application/pdf']);
    expect(content.subarray(0, 5).toString()).toBe('%PDF-');
    expect(content.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await readPages(widgets, id)).map(({ elements }) => Object.keys(elements).length)).toEqual([0]);
  });

  test('says what can not be printed', async ({ widgets }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, {
      ...size,
      data: onePage({
        emoji: text(1, 20, 'Party 🎉'),
        long: text(2, 40, 'Much too long for its box. '.repeat(20)),
        photo: { kind: 'image', order: 3, x: 20, y: 100, width: 40, height: 30, image: { $asset: 'missing' } },
      }),
    });

    expect((await widgets.callWidget(id, 'check_layout')).problems).toEqual([
      { page: 'p1', element: 'emoji', problem: 'missing-characters', characters: '🎉' },
      { page: 'p1', element: 'long', problem: 'text-overflow' },
      { page: 'p1', element: 'photo', problem: 'missing-image' },
    ]);
    await widgets.frame(id).getByRole('button', { name: 'Check before printing: 3' }).click();
    await widgets.frame(id).getByRole('menuitem', { name: 'Can’t be printed: 🎉' }).click();
    await expect(widgets.frame(id).locator('[data-id="emoji"]')).toHaveAttribute('aria-selected', 'true');
  });

  test('takes an image, keeps it after a reload and saves it in a PDF', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, size);
    const image = widgets.frame(id).locator('.element img');

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      widgets.frame(id).getByRole('button', { name: 'Image', exact: true }).click(),
    ]);
    await chooser.setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await expect(image).toBeVisible();
    // IndexedDB writes in the background.
    await page.waitForTimeout(500);

    await page.reload();
    await widgets.open();
    await widgets.waitForWidget(id);
    await expect(image).toBeVisible();

    await widgets.selectWidget(id);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      widgets.frame(id).getByRole('button', { name: 'Save as PDF' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('Document.pdf');
    const pdf = await readFile(await download.path(), 'latin1');
    expect(pdf).toMatch(/^%PDF-/);
    expect(pdf).toContain('/Image');
  });

  test('is written by two people at the same time', async ({ widgets, page }) => {
    const id = await widgets.addActiveWidget(DOCUMENT, { ...size, data: onePage({ mine: text(1, 20, 'Hello'), theirs: text(2, 60, 'World') }) });
    const other = await widgets.openSecondTab(id);
    const open = async (board: OfficialWidgetsPage, element: string) => {
      const target = board.frame(id).locator(`[data-id="${element}"]`);
      await board.page.bringToFront();
      const box = (await target.boundingBox())!;
      for (let click = 0; click < 2; click++) {
        await board.page.mouse.click(box.x + 3, box.y + 5);
      }
      await expect(target).toHaveClass(/is-editing/);
      await board.page.keyboard.press('End');
    };

    await open(other, 'theirs');
    await open(widgets, 'mine');
    await Promise.all([page.keyboard.type(' from me', { delay: 20 }), other.page.keyboard.type(' from them', { delay: 20 })]);

    for (const board of [widgets, other]) {
      await expect.poll(() => readTexts(board, id)).toEqual(['Hello from me', 'World from them']);
      await expect(board.frame(id).locator('[data-id="mine"]')).toHaveText('Hello from me');
      await expect(board.frame(id).locator('[data-id="theirs"]')).toHaveText('World from them');
    }

    await other.deleteSelected();
    await expect(widgets.objectWrapper({ id })).toHaveCount(0);
    await other.undo();
    await expect.poll(() => readTexts(widgets, id)).toEqual(['Hello from me', 'World from them']);
  });
});
