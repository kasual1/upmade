import {
  ChangeDetectionStrategy,
  Component,
  viewChild,
} from '@angular/core';
import { UpmadeEditor } from '@upmade/angular-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { INVITATION, SHOPPING_LIST } from './widgets-content';

@Component({
  selector: 'app-widgets-document-spreadsheet',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="widgets-document-spreadsheet"
      [theme]="'light'"
      [themes]="themes"
      [widgets]="widgets"
      [isPanningEnabled]="false"
      [isZoomingEnabled]="false"
      [isMoreMenuVisible]="false"
      [isWorkspaceManagerVisible]="false"
      (isReady)="onReady()"
    ></upmade-editor>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      font-family: Roboto, sans-serif;
    }
    upmade-editor {
      flex: 1;
      min-height: 0;
    }
  `,
})
export class WidgetsDocumentSpreadsheetComponent {
  readonly editor = viewChild.required(UpmadeEditor);

  readonly themes = [angularThemeLight, angularThemeDark];
  readonly widgets = [documentWidget, spreadsheetWidget];

  async onReady(): Promise<void> {
    const editor = this.editor();

    // Next to each other, or below each other on phones.
    const isNarrow = (await editor.getViewport()).width < 600;
    const [documentPlace, sheetPlace] = isNarrow
      ? [{ x: 0, y: 0, width: 436, height: 300 }, { x: 0, y: 360, width: 436, height: 240 }]
      : [{ x: 0, y: 0, width: 370, height: 400 }, { x: 400, y: 0, width: 436, height: 280 }];

    await editor.addWidget(documentWidget, { ...documentPlace, data: INVITATION });
    const sheet = await editor.addWidget(spreadsheetWidget, sheetPlace);
    if (!sheet) return;

    await editor.callWidget(sheet, 'set_cells', { cells: SHOPPING_LIST });
    await editor.callWidget(sheet, 'format_cells', { range: 'A1:D1', format: { bold: true, border: 'bottom' } });
    await editor.callWidget(sheet, 'format_cells', { range: 'C2:D5', format: { number: 'currency:EUR' } });
    // On phones, the toolbar needs some room below.
    await (isNarrow ? editor.setViewport(218, 348, 0.69) : editor.centerAllObjects(false));
  }
}
