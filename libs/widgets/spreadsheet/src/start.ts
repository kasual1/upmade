import { connect, type UpmadeWidgetClient } from '@upmade/widget/client';
import { createActions } from './actions';
import { exportCsv, prepareXlsx } from './export';
import { SheetResults } from './results';
import type { SpreadsheetData, SpreadsheetTypes } from './types';
import { SpreadsheetApp } from './ui/app';

/** Connects to the board and shows the sheet in `root`. */
export async function start(root: HTMLElement): Promise<SpreadsheetApp> {
  const results = new SheetResults(async () => (await widget.resources.import('engine')).createEngine());
  const exports = {
    csv: ({ data }: { data: SpreadsheetData }) => exportCsv(data, results, widget.context.locale),
    xlsx: async ({ data }: { data: SpreadsheetData }) =>
      (await widget.resources.import('xlsx')).writeXlsx(await prepareXlsx(data, results, widget.context.locale)) as Promise<Blob>,
  };
  const widget: UpmadeWidgetClient<SpreadsheetTypes> = await connect<SpreadsheetTypes>({
    actions: createActions(results, () => widget.context.locale),
    exports,
  });
  return new SpreadsheetApp(root, widget, results, exports);
}
