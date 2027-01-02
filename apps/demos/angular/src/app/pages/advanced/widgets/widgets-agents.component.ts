import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from '@upmade/angular-editor';
import { documentWidget } from '@upmade/widget-document';
import { spreadsheetWidget } from '@upmade/widget-spreadsheet';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent, InfoPanelToggleComponent } from '../../../components/info-panel.component';
import { ToolbarComponent } from '../../../components/toolbar.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerWidgetsPrompt, LABELS_PROMPT, TOTAL_PROMPT } from './agents-script';
import { listCustomersTool } from './customers-tool';
import { BUDGET } from './widgets-content';

@Component({
  selector: 'app-widgets-agents',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent, InfoPanelToggleComponent, ToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-toolbar>
      <button (click)="chatBoxValue.set(labelsPrompt)">Address Labels</button>
      <button (click)="chatBoxValue.set(totalPrompt)">Total Row</button>
      <button [disabled]="!canUndo()" (click)="undoPrompt()">Undo</button>
      <app-info-panel-toggle [panel]="infoPanel"></app-info-panel-toggle>
    </app-toolbar>
    <div class="content">
      <upmade-editor
        editorId="widgets-agents"
        [theme]="'light'"
        [themes]="themes"
        [widgets]="widgets"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isMoreMenuVisible]="false"
        [isWorkspaceManagerVisible]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="chatBoxValue()"
        (chatSubmit)="chatBoxValue.set('')"
        (isReady)="onReady()"
        (objectsRemoved)="editor().centerAllObjects()"
      ></upmade-editor>
      <app-info-panel #infoPanel class="info-panel-content-column" [hasToolbarToggle]="true" [showOnMobile]="true">
        <app-chat-transcript [session]="session" />
      </app-info-panel>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .content { display: flex; flex: 1; min-height: 0; position: relative; }
    upmade-editor { flex: 1; min-width: 0; }
    app-info-panel { --demo-info-panel-width: 260px; --demo-info-panel-body-padding: 0; }
  `,
})
export class WidgetsAgentsComponent {
  readonly editor = viewChild.required(UpmadeEditor);

  readonly labelsPrompt = LABELS_PROMPT;
  readonly totalPrompt = TOTAL_PROMPT;
  readonly themes = [angularThemeLight, angularThemeDark];
  readonly widgets = [documentWidget, spreadsheetWidget];

  readonly chatBoxValue = signal(LABELS_PROMPT);
  readonly canUndo = signal(false);

  /** The model gets the tools for widgets because widgets are registered. */
  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerWidgetsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
    tools: [listCustomersTool],
  });

  constructor() {
    this.session.on('change', () => this.canUndo.set(!this.session.running));
  }

  async onReady(): Promise<void> {
    const editor = this.editor();
    const sheet = await editor.addWidget(spreadsheetWidget, { name: 'Budget', x: -170, y: -180, width: 340, height: 300 });
    if (!sheet) return;

    await editor.callWidget(sheet, 'set_cells', { cells: BUDGET });
    await editor.callWidget(sheet, 'format_cells', { range: 'A1:C1', format: { bold: true, border: 'bottom' } });
    await editor.callWidget(sheet, 'format_cells', { range: 'B:C', format: { number: 'currency:EUR:0', align: 'right' } });
  }

  /** The model works as the user, so everything a prompt changed is one step for undo. */
  async undoPrompt(): Promise<void> {
    await this.editor().undo();
    this.canUndo.set(false);
  }
}
