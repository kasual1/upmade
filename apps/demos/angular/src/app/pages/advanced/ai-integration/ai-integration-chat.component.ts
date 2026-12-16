import { ChangeDetectionStrategy, Component } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor } from '@upmade/angular-editor';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script';

@Component({
  selector: 'app-ai-integration-chat',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="editor-wrap">
      <upmade-editor
        editorId="ai-integration-chat"
        [theme]="'light'"
        [themes]="themes"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="suggestedPrompt"
      ></upmade-editor>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        font-family: Roboto, sans-serif;
      }
      .editor-wrap {
        flex: 1;
        position: relative;
      }
    `,
  ],
})
export class AiIntegrationChatComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });
}
