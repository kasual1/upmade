import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UpmadeAgent, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace, type UpmadeChatBoxAgentItem } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { createAgentsTransport, SUGGESTED_PROMPT } from './agents-script';

/** The agents "Add agent" offers, in place of Pink, Green and Yellow. `shape` is the face each one shows. */
const AGENT_ITEMS: UpmadeChatBoxAgentItem[] = [
  { id: 'designer', label: 'Designer', color: '#7C3AED', shape: 'circle' },
  { id: 'writer', label: 'Writer', color: '#0EA5E9', shape: 'pill' },
];

@Component({
  selector: 'app-agents-custom',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="agents-custom"
      chatBoxAgentId="helper"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [agents]="agents"
      [isChatBoxVisible]="true"
      [isChatBoxAddAgentVisible]="true"
      [chatBoxAgentItems]="agentItems"
      [chatSession]="session"
      [chatBoxValue]="suggestedPrompt"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    upmade-editor { flex: 1; min-height: 0; }
  `,
})
export class AgentsCustomComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace({ objects: createSeedObjects() })]);

  readonly agentItems = AGENT_ITEMS;

  // On the board from the start, and selected above the chat box with chatBoxAgentId="helper". Its color matches no
  // item, so it shows a dot instead of a face.
  readonly agents = [new UpmadeAgent({ id: 'helper', name: 'Helper', color: '#F59E0B' })];

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({ transport: createAgentsTransport() });
}
