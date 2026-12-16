import { ChangeDetectionStrategy, Component } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerReportPrompt, SUGGESTED_PROMPT } from './custom-tool-script';
import { addSalesReportTool } from './sales-report-tool';

@Component({
  selector: 'app-ai-integration-custom-tool',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="ai-integration-custom-tool"
        [theme]="'light'"
        [themes]="themes"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="suggestedPrompt"
      ></upmade-editor>
      <app-info-panel class="info-panel-content-column">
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
export class AiIntegrationCustomToolComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  // The app's own tools go in `tools`, next to the canvas tools. A script answers instead of a model; in your app,
  // use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerReportPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
    tools: [addSalesReportTool],
  });
}
