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
});
