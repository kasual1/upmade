import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { createDemoTransport, SUGGESTED_PROMPT } from './chat-script';

@Component({
  selector: 'app-ai-integration-agents',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="editor-wrap">
      <upmade-editor
        editorId="ai-integration-agents"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces"
        [user]="user"
        [isChatBoxVisible]="true"
        [isChatBoxAddAgentVisible]="true"
        [chatSession]="session"
        chatBoxAgentId="pink"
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
export class AiIntegrationAgentsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = [new UpmadeWorkspace()];

  readonly user = { id: 'demo-user', name: 'Demo User' };

  // One session for the whole chat box: a prompt addressed to an agent runs in that agent's own session
  // (`session.forAgent(agent)`), so several agents can work at once.
  readonly session = new UpmadeChatSession({ transport: createDemoTransport() });
}
