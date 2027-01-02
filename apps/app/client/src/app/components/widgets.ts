import type { UpmadeWidgetRegistration } from '@upmade/angular-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';

/** The app's widgets. Imported on demand (see `widgetsResolver`), to keep them out of the first bundle. */
export const WIDGETS: readonly UpmadeWidgetRegistration[] = [documentWidget, spreadsheetWidget];
