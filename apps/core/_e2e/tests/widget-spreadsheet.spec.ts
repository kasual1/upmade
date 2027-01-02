import { readFile } from 'node:fs/promises';
import { SPREADSHEET, expect, test } from '../fixtures/official-widgets.fixture';
import type { OfficialWidgetsPage } from '../fixtures/official-widgets.fixture';

const PLACE = { width: 760, height: 420 };
const PRICES = { A1: 'Flour', B1: 1.2, A2: 'Oil', B2: 9.8, A3: 'Total', B3: '=SUM(B1:B2)' };

const addSheet = async (widgets: OfficialWidgetsPage, cells?: object): Promise<string> => {
  const id = await widgets.addActiveWidget(SPREADSHEET, PLACE);
  if (cells) {
    await widgets.callWidget(id, 'set_cells', { cells });
  }
  return id;
};
const countCells = async (widgets: OfficialWidgetsPage, id: string) => Object.keys((await widgets.readData<{ cells: object }>(id)).cells).length;
const readValues = async (widgets: OfficialWidgetsPage, id: string) => (await widgets.callWidget<{ values: unknown[][] }>(id, 'get_range')).values;

test.describe('Spreadsheet widget', () => {
  test('computes what the person types, and undoes it cell by cell', async ({ widgets, page }) => {
    const id = await addSheet(widgets);

    await widgets.cell(id, 'A1').click();
    for (const key of ['2', 'Tab', '3', 'Enter']) {
      await page.keyboard.press(key);
    }
    await page.keyboard.type('=A1*B1');
    await page.keyboard.press('Enter');
    await expect(widgets.cell(id, 'A2')).toHaveText('6');
    await widgets.cell(id, 'A1').click();
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    await expect(widgets.cell(id, 'A2')).toHaveText('15');

    await page.keyboard.press('Control+z');
    await expect(widgets.cell(id, 'A2')).toHaveText('6');
    await page.keyboard.press('Control+z');
    await expect(widgets.cell(id, 'A2')).toHaveText('');
    expect(await countCells(widgets, id)).toBe(2);
  });

  test('keeps a row that one person inserts and a cell that another edits at the same time', async ({ widgets, page }) => {
    const id = await addSheet(widgets, PRICES);
    const other = await widgets.openSecondTab(id);
    await expect(other.cell(id, 'B3')).toHaveText('11');

    await other.cell(id, 'B2').click();
    await other.page.keyboard.type('20');
    await page.bringToFront();
    await widgets.frame(id).getByRole('rowheader', { name: 'Row 2', exact: true }).click({ button: 'right' });
    await widgets.frame(id).getByRole('menuitem', { name: 'Insert row above' }).click();
    await expect(other.cell(id, 'A3')).toHaveText('Oil');
    await other.page.keyboard.press('Enter');

    for (const board of [widgets, other]) {
      await expect(board.cell(id, 'B4')).toHaveText('21.2');
      expect(await readValues(board, id)).toEqual([['Flour', 1.2], [null, null], ['Oil', 20], ['Total', 21.2]]);
    }
  });

  test('pastes 5,000 cells as one undo step', async ({ widgets, page }) => {
    const id = await addSheet(widgets);
    const table = Array.from({ length: 1000 }, (_, row) => [row + 1, `Item ${row + 1}`, row * 2, '1.5', `=A${row + 1}+C${row + 1}`].join('\t')).join('\n');
    await page.evaluate(text => navigator.clipboard.writeText(text), table);

    await widgets.cell(id, 'A1').click();
    await page.keyboard.press('Control+v');
    await expect.poll(() => countCells(widgets, id)).toBe(5000);
    await expect(widgets.cell(id, 'E2')).toHaveText('4');

    await page.keyboard.press('Control+z');
    await expect.poll(() => countCells(widgets, id)).toBe(0);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(() => countCells(widgets, id)).toBe(5000);
  });

  test('takes input in a sheet with 10,000 cells without delay', async ({ widgets, page }) => {
    const id = await addSheet(widgets);
    const cells = Object.fromEntries(
      Array.from({ length: 10_000 }, (_, index) => [Math.floor(index / 10) + 1, (index % 10) + 1]).map(([row, column]) => [
        `${row}:${column}`,
        column === 10 ? `=SUM(A${row}:I${row})` : row * column,
      ]),
    );
    await page.evaluate(([objectId, patch]) => (document.querySelector('upmade-editor') as any).updateWidget(objectId, patch), [id, { cells }] as const);
    await expect(widgets.cell(id, 'J1')).toHaveText('45');

    await widgets.cell(id, 'A1').click();
    for (const value of ['101', '102', '103']) {
      await page.keyboard.type(value);
      const pressed = Date.now();
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowUp');
      await expect(widgets.cell(id, 'J1')).toHaveText(String(44 + Number(value)));
      // Far above what it takes, because the machines that run the tests are slow.
      expect(Date.now() - pressed).toBeLessThan(1000);
    }
  });

  test('exports CSV and XLSX files', async ({ widgets }) => {
    const id = await addSheet(widgets, PRICES);

    const csv = await widgets.exportWidget(id, 'csv');
    expect([csv.name, csv.type]).toEqual(['Spreadsheet.csv', 'text/csv']);
    // Excel reads the byte order mark as "this is UTF-8".
    expect(csv.content.toString()).toBe('\uFEFFFlour,1.2\r\nOil,9.8\r\nTotal,11\r\n');

    const xlsx = await widgets.exportWidget(id, 'xlsx');
    expect(xlsx.name).toBe('Spreadsheet.xlsx');
    // The start of every ZIP file.
    expect(xlsx.content.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');
  });

  test('opens and saves CSV files from its menu', async ({ widgets, page }) => {
    const id = await addSheet(widgets);
    const choose = async (name: string) => {
      await widgets.frame(id).getByRole('button', { name: 'Import and export' }).click();
      await widgets.frame(id).getByRole('menuitem', { name }).click();
    };

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose('Import CSV')]);
    await chooser.setFiles({ name: 'prices.csv', mimeType: 'text/csv', buffer: Buffer.from('name;price\nFlour;1,5\n') });
    await expect.poll(() => readValues(widgets, id)).toEqual([
      ['name', 'price'],
      ['Flour', 1.5],
    ]);

    const [download] = await Promise.all([page.waitForEvent('download'), choose('Export as CSV')]);
    expect(download.suggestedFilename()).toBe('Spreadsheet.csv');
    expect(await readFile(await download.path(), 'utf8')).toBe('\uFEFFname,price\r\nFlour,1.5\r\n');
  });
});
