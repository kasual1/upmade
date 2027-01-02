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

const toolbarItem = (widgets: WidgetsPage) => widgets.page.getByTestId('tool-upmade.widgets');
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
const titleInput = (widgets: WidgetsPage, id: string) => widgets.titlebar(id).locator('input.object-titlebar-title-input');
/** Larger than most screens. */
const LARGE = { id: 'test.large', size: { width: 1600, height: 1400, minWidth: 300, minHeight: 200 } };
/** Where a widget and its titlebar are on the screen, as one box. */
const boxOf = async (widgets: WidgetsPage, id: string) => {
  const [titlebar, widget] = await Promise.all([widgets.titlebar(id).boundingBox(), widgets.objectWrapper({ id }).locator('iframe').boundingBox()]);
  return { left: widget!.x, top: titlebar!.y, right: widget!.x + widget!.width, bottom: widget!.y + widget!.height };
};
/** Checks that a widget lies between the controls in the corners above and the given control below. */
const expectInView = async (widgets: WidgetsPage, id: string, below: string) => {
  const { page } = widgets;
  const { width } = page.viewportSize()!;
  const above = (await page.locator('.top-right-buttons').boundingBox())!;
  const { y: bottom } = (await page.locator(below).boundingBox())!;
  await expect.poll(async () => {
    const box = await boxOf(widgets, id);
    return box.left >= 0 && box.right <= width && box.top >= above.y + above.height && box.bottom <= bottom;
  }).toBe(true);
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

    const { width, height } = page.viewportSize()!;
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: 'test.note', x: width / 2 - 150, y: height / 2 - 100 }]);
    const [{ id }] = await placedWidgets(widgets);
    await expect.poll(() => selectedIds(widgets)).toEqual([id]);
    expect(await activeTool(widgets)).toBe('selection');
    await expect(toolbarItem(widgets)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ x: width / 2 - 140 }]);
    await page.keyboard.press('Delete');
    await expect.poll(() => placedWidgets(widgets)).toEqual([]);
  });

  test('places the only widget with the keyboard, without a click on the board', async ({ widgets, page }) => {
    await toolbarItem(widgets).focus();
    await page.keyboard.press('Space');
    await expect.poll(() => placedWidgets(widgets)).toMatchObject([{ widgetId: CHECKLIST, width: 320, height: 400 }]);
    await expect.poll(async () => (await selectedIds(widgets)).length).toBe(1);
    await expect(toolbarItem(widgets)).toBeFocused();
  });

  test('makes a large widget fit into the view', async ({ widgets, page }) => {
    await widgets.registerWidget(LARGE);
    await widgets.setViewportRaw(-300, 200, 0.5);
    await toolbarItem(widgets).click();
    await menuItem(widgets, LARGE.id).click();
    await page.mouse.click(30, 300);

    const [{ id }] = await placedWidgets(widgets);
    await widgets.waitForWidget(id);
    await expectInView(widgets, id, 'upmade-toolbar');
  });

  test('keeps the number keys of the other tools', async ({ widgets, page }) => {
    await page.evaluate(async () => {
      const engine = document.querySelector('upmade-engine') as any;
      const { constructor } = await engine.getTool('brush');
      await engine.registerTool('sticky', class extends constructor {});
    });
    const press = async (number: number) => {
      await page.keyboard.press(`Control+${number}`);
      return page.evaluate(() => (document.querySelector('upmade-engine') as any).core.store.state.activeTool.name);
    };
    expect(await press(8)).toBe('sticky');
    expect(await press(9)).toBe('upmade.widgets');

    await widgets.setProps({ widgets: [] } as never);
    expect(await press(1)).toBe('selection');
    expect(await press(9)).toBe('selection');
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

  test('is renamed with a double click on its title, also the exported file', async ({ widgets, page }) => {
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    await widgets.titlebar(id).getByText('Checklist').dblclick();
    await expect(titleInput(widgets, id)).toBeFocused();
    await page.keyboard.type('Packing list');
    await page.keyboard.press('Enter');
    await expect(widgets.titlebar(id)).toContainText('Packing list');

    const download = page.waitForEvent('download');
    await widgets.titlebar(id).getByRole('button', { name: 'Export' }).click();
    expect((await download).suggestedFilename()).toBe('Packing list.txt');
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

  test('closes the menus of the board and the toolbar when the person goes on in the widget', async ({ widgets, page }) => {
    await widgets.registerWidget({ id: 'test.other' });
    const id = await widgets.addChecklist(checklistData('Trip', 'Book train'));
    const newTask = widgets.frame(id).getByLabel('New task');
    await widgets.frame(id).locator('ul').click({ button: 'right' });
    await expect(contextMenuItem(widgets, 'Reload')).toBeVisible();
    await newTask.click();
    await expect(page.locator('upmade-context-menu')).toHaveCount(0);

    await toolbarItem(widgets).click();
    await expect(menuItem(widgets, 'Checklist')).toBeVisible();
    await newTask.click();
    await expect(menuItem(widgets, 'Checklist')).toBeHidden();

    await page.keyboard.type('Pack');
    await page.keyboard.press('Enter');
    await expect(widgets.frame(id).getByLabel('Task', { exact: true })).toHaveCount(2);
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

    test('makes a large widget fit between the controls', async ({ widgets, page }) => {
      await widgets.registerWidget(LARGE);
      await toolbarItem(widgets).tap();
      await menuItem(widgets, LARGE.id).tap();
      await page.touchscreen.tap(300, 120);
      const [first] = await placedWidgets(widgets);
      await widgets.waitForWidget(first.id);
      await expectInView(widgets, first.id, 'upmade-toolbar');

      await widgets.setProps({ isChatBoxVisible: true } as never);
      await page.locator('upmade-chat-box').getByRole('button', { name: 'Add', exact: true }).tap();
      await page.locator('upmade-drilldown-menu').getByRole('menuitem', { name: 'Widgets' }).tap();
      await page.locator('upmade-drilldown-menu').getByRole('menuitem', { name: LARGE.id }).tap();
      await expect.poll(async () => (await placedWidgets(widgets)).length).toBe(2);
      const [, second] = await placedWidgets(widgets);
      await widgets.waitForWidget(second.id);
      await expectInView(widgets, second.id, 'upmade-chat-box');
    });

    test('renames a widget with a double tap on its title', async ({ widgets, page }) => {
      const id = await widgets.addChecklist(checklistData('Trip'), { x: 20, y: 120 });
      const { x, y } = (await widgets.titlebar(id).getByText('Checklist').boundingBox())!;
      await page.touchscreen.tap(x + 10, y + 8);
      await page.touchscreen.tap(x + 10, y + 8);
      await expect(titleInput(widgets, id)).toBeFocused();
      await page.keyboard.type('Packing list');
      await page.keyboard.press('Enter');
      await expect.poll(() => widgets.readWidget(id, 'name')).toBe('Packing list');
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
