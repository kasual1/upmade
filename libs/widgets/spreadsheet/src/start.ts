import { connect, type UpmadeWidgetClient } from '@upmade/widget/client';
import { createActions } from './actions';
import { exportCsv, prepareXlsx } from './export';
import { SheetResults } from './results';
import { SheetSummary } from './sheet-summary';
import type { SpreadsheetData, SpreadsheetTypes } from './types';
import { SpreadsheetApp } from './ui/app';

/** Connects to the board and shows the sheet in `root`. */
export async function start(root: HTMLElement): Promise<SpreadsheetApp> {
  const results = new SheetResults(async () => {
    const { resources } = widget;
    const [{ createEngine }, wasm] = await Promise.all([resources.import('engine'), resources.load('engine.wasm')]);
    return createEngine(wasm);
  });
  const exports = {
    csv: ({ data }: { data: SpreadsheetData }) => exportCsv(data, results, widget.context.locale),
    xlsx: async ({ data }: { data: SpreadsheetData }) =>
      (await widget.resources.import('xlsx')).writeXlsx(await prepareXlsx(data, results, widget.context.locale)) as Promise<Blob>,
  };
  const summary = new SheetSummary(() => widget);
  const widget: UpmadeWidgetClient<SpreadsheetTypes> = await connect<SpreadsheetTypes>({
    actions: summary.follow(createActions(results, () => widget.context.locale)),
    exports,
  });
  summary.connect();
  return new SpreadsheetApp(root, widget, results, exports);
}
