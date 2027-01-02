import { connect, type UpmadeWidgetClient } from '@upmade/widget/client';
import { createTestHost, type UpmadeWidgetTestHost, type UpmadeWidgetTestHostOptions } from '@upmade/widget/testing';
import { spreadsheetWidget } from '../widget.config';
import { createActions } from './actions';
import type { FormulaEngine } from './engine/formula-engine';
import { exportCsv, prepareXlsx } from './export';
import { writeXlsx } from './resources/xlsx';
import { SheetResults } from './results';
import { SheetSummary } from './sheet-summary';
import { createEngine, createSheet } from './test-utils';
import type { SpreadsheetInput, SpreadsheetTypes } from './types';
import type { Exporters } from './ui/app';

export interface TestWidgetOptions extends Omit<UpmadeWidgetTestHostOptions<SpreadsheetTypes>, 'data'> {
  cells?: { [name: string]: SpreadsheetInput };
  loadEngine?: () => Promise<FormulaEngine>;
}

export interface TestWidget {
  readonly host: UpmadeWidgetTestHost<SpreadsheetTypes>;
  readonly widget: UpmadeWidgetClient<SpreadsheetTypes>;
  readonly results: SheetResults;
  readonly exporters: Exporters;
}

/** Connects the widget to a test host without its interface. Jest can't load its resources as modules, so they are passed in. */
export async function connectWidget({ cells = {}, loadEngine = createEngine, ...options }: TestWidgetOptions = {}): Promise<TestWidget> {
  const host = createTestHost<SpreadsheetTypes>(spreadsheetWidget, { data: createSheet(cells), ...options });
  const results = new SheetResults(loadEngine);
  const getLocale = () => widget.context.locale;
  const exporters: Exporters = {
    csv: ({ data }) => exportCsv(data, results, getLocale()),
    xlsx: async ({ data }) => writeXlsx(await prepareXlsx(data, results, getLocale())),
  };
  const summary = new SheetSummary(() => widget);
  const actions = summary.follow(createActions(results, getLocale));
  const widget: UpmadeWidgetClient<SpreadsheetTypes> = await connect<SpreadsheetTypes>({ actions, exports: exporters });
  summary.connect();
  return { host, widget, results, exporters };
}
