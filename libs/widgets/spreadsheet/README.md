# @upmade/widget-spreadsheet

A spreadsheet widget for the [Upmade](https://upmade.io/) infinite canvas: cells with formulas and formats, and export as CSV and for Excel. People edit it on the board, several at a time, and agents can read and fill it too.

## Use it in an app

```sh
npm install @upmade/widget-spreadsheet
```

```tsx
import { UpmadeEditor } from '@upmade/react-editor';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

const widgets = [spreadsheetWidget];

<UpmadeEditor widgets={widgets} />;
```

The package has only the definition at first, about 30 kB. The widget's code is loaded when a board shows a spreadsheet, and the formula engine (1.1 MB compressed) with the first formula. Until then, everything but the results of formulas works.

## What people can do

- Type values, dates and formulas, in the cell or in the formula bar. While typing a formula, click or drag to pick cells.
- Copy and paste with formats, also from and to Excel, Google Sheets and other programs.
- Fill cells by dragging the corner of the selection, sort, and insert, delete or move rows and columns.
- Format numbers, text, colors, borders and alignment, wrap long texts, and freeze the first row and column.
- Import a CSV file from the menu, by pasting or by dropping it. It is written from the selected cell on, or from where you drop it, and a message says how many cells it has replaced. Save the sheet as CSV or XLSX.

The interface is in English, German, French, Spanish, Italian, Dutch, Polish and Portuguese, and follows the theme of the board. Numbers and dates are typed and shown as usual in the language. Formulas show the English names of functions, but people can also type the common ones in their own language, such as `=SUMME(A1;A2)`.

| Keys                             | What they do                                                            |
| -------------------------------- | ----------------------------------------------------------------------- |
| Arrow keys, Tab, Page Up or Down | Move. Shift+arrow keys extend the selection                             |
| Ctrl+arrow keys                  | Go to the end of the filled cells                                       |
| Home, End, Ctrl+Home, Ctrl+End   | Go to the start or end of the row, or of the sheet                      |
| Enter or F2                      | Edit the cell. Alt+Enter adds a line                                    |
| F4                               | While typing a formula, switch between `A1`, `$A$1`, `A$1` and `$A1`    |
| Shift+Space, Ctrl+Space, Ctrl+A  | Select rows, columns or everything                                      |
| Ctrl+C, Ctrl+X, Ctrl+V           | Copy, cut, paste                                                        |
| Ctrl+D, Ctrl+R                   | Fill down or to the right                                               |
| Ctrl+B, Ctrl+I, Ctrl+U           | Bold, italic, underlined                                                |
| F6                               | Go to the tools, the name of the cell, the formula bar and back         |
| Escape                           | End the editing, then leave the widget                                  |

## Data

```ts
import type { SpreadsheetData } from '@upmade/widget-spreadsheet';
```

Rows and columns have ids that never change, so that two people can insert rows and edit cells at the same time. Cells belong to these ids: `cells['2:1']` is the cell in the row `2` and the column `1`. In a new sheet, the ids are the numbers of the rows and columns. Later they can differ, and formulas are stored with ids too. So apps and agents use the actions, which work with names such as `B4`:

```ts
const sheet = await editor.addWidget(spreadsheetWidget);
if (sheet) {
  const { results } = await editor.callWidget(sheet, 'set_cells', {
    cells: { A1: 'Flour', B1: 1.2, A2: 'Oil', B2: 9.8, A3: 'Total', B3: '=SUM(B1:B2)' },
  });
}
```

`editor` is the editor's element, once it is ready. The [documentation](https://upmade.io/docs/react/advanced/widgets/) shows how to get it, also for Vue and Angular.

## Agents

Agents don't see the data. They call these actions, and apps can call them too.

| Action                             | What it does                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `get_range`                        | Returns values, formulas and the layout, for at most 2,000 cells at once                    |
| `set_cells`                        | Writes up to 5,000 values and formulas, and returns the results and what is wrong with them |
| `insert_rows`, `insert_columns`    | Inserts rows or columns                                                                     |
| `delete_rows`, `delete_columns`    | Deletes rows or columns, and names the formulas that lost a cell                            |
| `format_cells`                     | Sets number formats, text styles, colors, borders and widths                                |
| `sort_range`                       | Sorts rows by a column                                                                      |

Names such as `B4` mean another cell once somebody has inserted a row. `get_range` therefore returns a `layout`. Pass it on to the next action, and the action refuses to work if rows or columns have moved since.

## Export

- `csv`: the results. Where the decimal separator is a comma, a semicolon separates the columns, as Excel expects it. Dates are written as `2026-03-01`.
- `xlsx`: values, formulas with their results, formats, widths and heights. Formulas that Excel stores differently, such as those with `LET` or with results in several cells, are written as values.

## Limits

- One sheet per widget, with at most 20,000 rows, 512 columns and 50,000 filled cells.
- No merged cells, charts, macros or links to other files.
- No search, no filters, and no series of weekdays or months when you fill cells.
- About 450 functions of Excel work. Their names in formulas that agents and apps write are English.
- Browsers give a widget access to what other programs have copied only with the keyboard, not from a menu.

## License

MIT. Formulas are computed by [IronCalc](https://www.ironcalc.com/) (MIT or Apache-2.0), files for Excel are written by [write-excel-file](https://gitlab.com/catamphetamine/write-excel-file) (MIT). The licenses of everything in the package are in `dist/THIRD_PARTY_LICENSES.txt`.
