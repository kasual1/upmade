import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/editor.fixture';

/** The page of the n-th widget on the board, in the order in which the demo adds them. */
function widget(page: Page, index: number) {
  return page.frameLocator('iframe >> nth=' + index);
}

test.describe('Widgets', () => {
  test('should show a document and a spreadsheet on one board', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/document-spreadsheet');
    await editorPage.waitForReady();

    await expect(widget(page, 0).getByText('Summer party')).toBeVisible();
    await expect(widget(page, 1).getByText('€64.00')).toBeVisible();
  });

  test('should change and export a checklist from outside', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/control');
    await editorPage.waitForReady();

    const checkboxes = widget(page, 0).getByRole('checkbox');
    await expect(page.getByText('1 of 2 done')).toBeVisible();
    await expect(checkboxes).toHaveCount(2);

    await page.getByRole('button', { name: 'Add Task' }).click();
    await expect(page.getByText('1 of 3 done')).toBeVisible();
    await expect(checkboxes).toHaveCount(3);

    await page.getByRole('button', { name: 'Complete All' }).click();
    await expect(page.getByText('3 of 3 done')).toBeVisible();
    await expect(checkboxes.nth(2)).toBeChecked();

    await page.getByRole('button', { name: 'Export Text' }).click();
    await expect(page.getByText('[x] Water the plants')).toBeVisible();
  });

  test('should show outside what people change in the checklist', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/control');
    await editorPage.waitForReady();
    await expect(page.getByText('1 of 2 done')).toBeVisible();

    const cake = widget(page, 0).getByRole('checkbox').nth(1);
    await cake.click({ force: true });
    await expect(cake, 'the first click only selects the widget').not.toBeChecked();

    await cake.click();
    await expect(cake).toBeChecked();
    await expect(page.getByText('2 of 2 done')).toBeVisible();
  });

  test('should let the model fill a label sheet, as one undo step of the person', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/agents');
    await editorPage.waitForReady();
    const frames = page.locator('iframe');
    await expect(widget(page, 0).getByText('€310')).toBeVisible();

    await editorPage.chatSubmitButton.click();
    await expect(page.getByText('Your 21 labels are ready, and every address fits.')).toBeVisible();
    await expect(widget(page, 1).getByText('Anna Berg')).toBeVisible();
    await expect(widget(page, 1).getByText('Uma Patel')).toBeVisible();

    const editor = (await page.locator('upmade-editor').boundingBox())!;
    await page.mouse.click(editor.x + 10, editor.y + 10);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(frames).toHaveCount(1);
    await expect(widget(page, 0).getByText('€310')).toBeInViewport();

    await page.getByRole('button', { name: 'Address Labels' }).click();
    await editorPage.chatSubmitButton.click();
    await expect(page.getByText('Your 21 labels are ready, and every address fits.')).toHaveCount(2);
    await expect(frames).toHaveCount(2);
  });

  test('should let the model add a total row, take it back and add it again', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/agents');
    await editorPage.waitForReady();
    const total = widget(page, 0).getByText('€809');
    await expect(widget(page, 0).getByText('€310')).toBeVisible();

    await page.getByRole('button', { name: 'Total Row' }).click();
    await editorPage.chatSubmitButton.click();
    await expect(page.getByText('The totals are: Planned €809, Spent €497.')).toBeVisible();
    await expect(total).toBeVisible();

    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect(total).toBeHidden();
    await expect(widget(page, 0).getByText('€310')).toBeVisible();

    await page.getByRole('button', { name: 'Total Row' }).click();
    await editorPage.chatSubmitButton.click();
    await expect(total).toBeVisible();
  });

  test('should remove the background of a photo with a service of the app', async ({ editorPage }) => {
    const { page } = editorPage;
    await editorPage.goto('/advanced/widgets/services');
    await editorPage.waitForReady();
    const photo = widget(page, 0);
    const mug = photo.getByRole('img', { name: 'Mug' });
    await expect(mug).toBeVisible();

    await mug.click({ force: true });
    await photo.getByRole('button', { name: 'Remove background' }).click();
    await expect(page.getByText(/remove-background \(user\)\s+← image\/webp, \d+ KB\s+→ image\/png, \d+ KB/)).toBeVisible();
    await expect(photo.getByRole('button', { name: 'Compare' })).toBeVisible();

    await page.getByRole('button', { name: 'Remove Background', exact: true }).click();
    await expect(page.getByText(/remove-background \(app\)\s+← image\/webp, \d+ KB\s+→ image\/png, \d+ KB/)).toBeVisible();
  });

  test('should open the info panel on phones', async ({ editorPage }) => {
    const { page } = editorPage;
    await page.setViewportSize({ width: 390, height: 700 });
    await editorPage.goto('/advanced/widgets/control');
    await editorPage.waitForReady();
    await expect(widget(page, 0).getByRole('checkbox')).toHaveCount(2);
    await expect(page.getByText('1 of 2 done')).not.toBeInViewport();

    await page.getByRole('button', { name: 'Toggle info panel' }).click();
    await expect(page.getByText('1 of 2 done')).toBeInViewport();
  });
});
