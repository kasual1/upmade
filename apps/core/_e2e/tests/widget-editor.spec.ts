import { readFile } from 'node:fs/promises';
import type { Download } from '@playwright/test';
import { CHECKLIST, WidgetsPage, checklistData, expect, test } from '../fixtures/widgets.fixture';

const TXT = { txt: { title: 'Text', extension: 'txt', mimeType: 'text/plain' } };

/** Answers every export with an error, after a while. */
const failAfter = (time: number) => `
  listeners.push(({ id, method }) => {
    if (method === 'upmade/exports/run') {
      setTimeout(() => post(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Out of paper' } })), ${time});
    }
  });`;

const toolbarItem = (widgets: WidgetsPage) => widgets.page.getByTestId('tool-widgets');
const menuItem = (widgets: WidgetsPage, title: string) => widgets.page.locator('upmade-widget-menu').getByRole('menuitem', { name: title, exact: true });
const contextMenuItem = (widgets: WidgetsPage, name: string) => widgets.page.locator('upmade-context-menu').getByRole('button', { name, exact: true });
const activeTool = (widgets: WidgetsPage) => widgets.page.evaluate(() => (document.querySelector('upmade-engine') as any).core.store.state.activeTool.toolType);
const placedWidgets = (widgets: WidgetsPage) =>
  widgets.page.evaluate(() =>
    (document.querySelector('upmade-engine') as any).core.store.allObjects
      .filter(({ widgetId }: any) => widgetId)
      .map(({ id, widgetId, translateX: x, translateY: y, width, height }: any) => ({ id, widgetId, x, y, width, height })),
  );
const selectedIds = async (widgets: WidgetsPage) => (await widgets.getSelectedObjects<{ id: string }>()).map(({ id }) => id);
/** Drags and then holds still. Chromium ignores a tap shortly after a finger that lifts while it still moves. */
const dragWithFinger = async (widgets: WidgetsPage, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await widgets.dispatchTouch('touchStart', [{ id: 1, ...from }]);
  for (let step = 1; step <= 10; step++) {
    await widgets.dispatchTouch('touchMove', [{ id: 1, x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 }]);
  }
  await widgets.page.waitForTimeout(200);
  await widgets.dispatchTouch('touchEnd', []);
};
const contentOf = async (download: Download) => readFile(await download.path(), 'utf8');

test.describe('Widgets in the editor', () => {
  test('places a widget around the pointer with a click, and selects it', async ({ widgets, page }) => {
    await expect(toolbarItem(widgets)).toHaveAttribute('aria-label', 'Checklist');
    await toolbarItem(widgets).click();
    expect(await activeTool(widgets)).toBe('widget');
    await page.mouse.click(500, 300);

    const [widget, ...others] = await placedWidgets(widgets);
    expect(others).toEqual([]);
    expect(widget).toMatchObject({ widgetId: CHECKLIST, x: 340, y: 100, width: 320, height: 400 });
    await expect(widgets.frame(widget.id).getByLabel('Title')).toBeVisible();
    expect(await activeTool(widgets)).toBe('selection');
    expect(await selectedIds(widgets)).toEqual([widget.id]);
  });

  test('gives a widget the size that is dragged, with a preview, but at least its minimum', async ({ widgets, page }) => {
    await toolbarItem(widgets).click();
    await page.mouse.move(200, 100);
    await page.mouse.down();
    await page.mouse.move(210, 110);
    await page.mouse.move(650, 450);
    const [{ id }] = await placedWidgets(widgets);
    await expect.poll(() => widgets.objectWrapper({ id }).locator('iframe').boundingBox()).toMatchObject({ width: 450, height: 350 });
    await page.mouse.move(600, 150);
    await page.mouse.up();

    expect(await placedWidgets(widgets)).toEqual([{ id, widgetId: CHECKLIST, x: 200, y: 100, width: 400, height: 200 }]);
    expect(await activeTool(widgets)).toBe('selection');
    expect(await selectedIds(widgets)).toEqual([id]);
  });

  test('offers several widgets in a menu that the keyboard can use', async ({ widgets, page }) => {
    await widgets.registerWidget({ id: 'test.note' });
    await expect(toolbarItem(widgets)).toHaveAttribute('aria-haspopup', 'menu');

    await toolbarItem(widgets).focus();
    await page.keyboard.press('Enter');
    await expect(menuItem(widgets, 'Checklist')).toBeFocused();
    await expect(menuItem(widgets, 'Checklist')).toHaveAccessibleDescription('A list of tasks to tick off.');
    await page.keyboard.press('Escape');
    await expect(menuItem(widgets, 'Checklist')).toBeHidden();
    await expect(toolbarItem(widgets)).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(menuItem(widgets, 'Checklist')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(widgets, 'test.note')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menuItem(widgets, 'test.note')).toBeHidden();
    await page.mouse.click(400, 250);
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: 'test.note', x: 250, y: 150 }]);
  });

  test('has a search field for many widgets', async ({ widgets, page }) => {
    for (const name of ['calendar', 'chart', 'map', 'note', 'poll', 'table', 'timer', 'vote']) {
      await widgets.registerWidget({ id: `test.${name}` });
    }
    await toolbarItem(widgets).click();
    await expect(page.getByTestId('widget-menu-search')).toBeFocused();
    await page.keyboard.type('zzz');
    await expect(page.locator('upmade-widget-menu').getByRole('status')).toHaveText('No widgets found');
    await page.getByTestId('widget-menu-search').fill('TIM');
    await expect(page.locator('upmade-widget-menu').getByRole('menuitem')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await page.mouse.click(400, 250);
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: 'test.timer' }]);
  });

  test('keeps the active tool when widgets and the language change', async ({ widgets, page }) => {
    await widgets.activateTool('brush');
    await widgets.registerWidget({ id: 'test.late' });
    await expect(toolbarItem(widgets)).toHaveAttribute('aria-label', 'Widgets');
    await widgets.setProps({ locale: 'pl' } as never);
    await expect(toolbarItem(widgets)).toHaveAttribute('aria-label', 'Widżety');
    await widgets.setProps({ locale: 'de' } as never);
    await toolbarItem(widgets).click();
    await expect(menuItem(widgets, 'Checkliste')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await activeTool(widgets)).toBe('brush');
    expect(await widgets.isToolActive('brush')).toBe(true);

    await widgets.setProps({ widgets: [] } as never);
    await expect(toolbarItem(widgets)).toBeHidden();
    expect(await activeTool(widgets)).toBe('brush');
  });

  test('adds a widget from the chat box to the middle of the board', async ({ widgets, page }) => {
    await widgets.setProps({ isChatBoxVisible: true } as never);
    await page.locator('upmade-chat-box').getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('upmade-drilldown-menu').getByText('Checklist').click();

    const { width, height } = page.viewportSize()!;
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: CHECKLIST, x: width / 2 - 160, y: height / 2 - 200 }]);
    await expect.poll(async () => (await selectedIds(widgets)).length).toBe(1);
  });

  test('downloads the export of a widget from its titlebar', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train', 'Pack'));
    const download = page.waitForEvent('download');
    await widgets.titlebar(id).getByRole('button', { name: 'Export' }).click();

    expect((await download).suggestedFilename()).toBe('Checklist.txt');
    expect(await contentOf(await download)).toBe('Trip\n[ ] Book train\n[ ] Pack');
  });

  test('offers several exports in a menu of the titlebar', async ({ widgets, page }) => {
    await widgets.registerWidget({ id: 'test.exports', exports: { ...TXT, csv: { title: 'Table', extension: 'csv', mimeType: 'text/csv' } } });
    const id = await widgets.addActiveWidget('test.exports');
    await widgets.titlebar(id).getByRole('button', { name: 'Export' }).click();
    await expect(page.getByTestId('object-titlebar-menu')).toContainText(/Text\s*Table/);
  });

  test('downloads the export of a widget from the context menu', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    await widgets.titlebar(id).click({ button: 'right' });
    // A click opens the submenu too, for touch and the keyboard.
    await contextMenuItem(widgets, 'Export').dispatchEvent('click');
    const download = page.waitForEvent('download');
    await contextMenuItem(widgets, 'Text').click();
    expect(await contentOf(await download)).toBe('Trip\n[ ] Book train');
  });

  test('reloads a widget from the context menu', async ({ widgets }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    await widgets.frame(id).getByLabel('New task').fill('Not added');
    await widgets.titlebar(id).click({ button: 'right' });
    await contextMenuItem(widgets, 'Reload').click();
    await expect(widgets.frame(id).getByLabel('New task')).toHaveValue('');
    await expect(widgets.frame(id).getByLabel('Task', { exact: true })).toHaveValue('Book train');
  });

  test('shows that an export runs, and tells when it fails', async ({ widgets, page }) => {
    await widgets.registerWidget({ id: 'test.fails', exports: TXT, script: failAfter(2500) });
    const id = await widgets.addActiveWidget('test.fails');
    const button = widgets.titlebar(id).getByRole('button', { name: 'Export' });
    await button.click();

    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('upmade-notification-card')).toContainText('Exporting “test.fails”...');
    await expect(page.locator('upmade-notification-card').first()).toContainText('“test.fails” could not be exported. Try again.');
    await expect(button).not.toHaveAttribute('aria-busy', 'true');
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

    test('places widgets with a finger from a menu that fits the screen', async ({ widgets, page }) => {
      await widgets.registerWidget({ id: 'test.note' });
      await toolbarItem(widgets).tap();
      await expect(menuItem(widgets, 'Checklist')).toBeVisible();
      await expect.poll(async () => {
        const { x, width } = (await page.locator('upmade-widget-menu').boundingBox())!;
        return x >= 12 && x + width <= 378;
      }).toBe(true);
      expect((await menuItem(widgets, 'Checklist').boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await menuItem(widgets, 'Checklist').tap();
      await dragWithFinger(widgets, { x: 40, y: 130 }, { x: 340, y: 450 });
      await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: CHECKLIST, width: 300, height: 320 }]);
      expect(await activeTool(widgets)).toBe('selection');

      const [{ id }] = await placedWidgets(widgets);
      await widgets.waitForWidget(id);
      const download = page.waitForEvent('download');
      await widgets.titlebar(id).getByRole('button', { name: 'Export' }).tap();
      expect(await contentOf(await download)).toBe('To do');
    });

    test('leaves nothing behind when a second finger starts to zoom', async ({ widgets }) => {
      await toolbarItem(widgets).tap();
      await widgets.pinch({ x: 200, y: 300 }, 100, 200);
      expect(await placedWidgets(widgets)).toEqual([]);
      expect(await activeTool(widgets)).toBe('widget');
      expect(await widgets.canUndo()).toBe(false);
    });
  });
});
