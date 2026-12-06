import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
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
        [workspaces]="workspaces"
        [user]="user"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="suggestedPrompt"
        [isMoreMenuVisible]="false"
        [isWorkspaceManagerVisible]="false"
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

  readonly workspaces = [new UpmadeWorkspace()];

  readonly user = { id: 'demo-user', name: 'Demo User' };

  // Created once: the session keeps the conversation and runs the model's tool calls on the canvas.
  readonly session = new UpmadeChatSession({ transport: createDemoTransport() });
}
