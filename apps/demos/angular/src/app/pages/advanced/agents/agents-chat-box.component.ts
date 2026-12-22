import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { createAgentsTransport, SUGGESTED_PROMPT } from './agents-script';

@Component({
  selector: 'app-agents-chat-box',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="agents-chat-box"
      chatBoxAgentId="pink"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [isChatBoxVisible]="true"
      [isChatBoxAddAgentVisible]="true"
      [chatSession]="session"
      [chatBoxValue]="suggestedPrompt"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    upmade-editor { flex: 1; min-height: 0; }
  `,
})
export class AgentsChatBoxComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // isChatBoxAddAgentVisible shows "Add agent" above the chat box, where users bring Pink, Green and Yellow onto the
  // board; chatBoxAgentId="pink" starts with Pink. Each prompt runs as the agent selected there, in that agent's own
  // session (session.forAgent()), so several agents can work at once.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({ transport: createAgentsTransport() });
}
