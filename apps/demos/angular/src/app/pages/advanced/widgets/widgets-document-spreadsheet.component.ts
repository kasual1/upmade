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

    await editor.addWidget(documentWidget, { x: -590, y: -230, width: 500, height: 460, data: INVITATION });
    const sheet = await editor.addWidget(spreadsheetWidget, { x: -50, y: -230, width: 640, height: 360 });
    if (!sheet) return;

    await editor.callWidget(sheet, 'set_cells', { cells: SHOPPING_LIST });
    await editor.callWidget(sheet, 'format_cells', { range: 'A1:D1', format: { bold: true, fill: '#e5e7eb' } });
    await editor.callWidget(sheet, 'format_cells', { range: 'C2:D5', format: { number: 'currency:EUR' } });
    await editor.centerAllObjects(false);
  }
}
