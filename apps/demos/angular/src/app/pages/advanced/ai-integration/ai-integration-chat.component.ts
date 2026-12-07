import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor } from '@upmade/angular-editor';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { createDemoTransport, SUGGESTED_PROMPT } from './chat-script';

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
        [user]="user"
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

  readonly user = { id: 'demo-user', name: 'Demo User' };

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly session = new UpmadeChatSession({ transport: createDemoTransport() });
}
