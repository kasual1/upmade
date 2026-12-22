import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  createScriptedTransport,
  UpmadeChatBoxAgentItem,
  UpmadeChatSession,
  UpmadeEditor,
} from '@upmade/angular-editor';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script';

/** The agents "Add agent" offers, in place of Pink, Green and Yellow. */
const AGENT_ITEMS: UpmadeChatBoxAgentItem[] = [
  { id: 'designer', label: 'Designer', color: '#7C3AED', shape: 'circle' },
  { id: 'writer', label: 'Writer', color: '#0EA5E9', shape: 'pill' },
];

@Component({
  selector: 'app-ai-integration-custom-agents',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="editor-wrap">
      <upmade-editor
        editorId="ai-integration-custom-agents"
        chatBoxAgentId="designer"
        [theme]="'light'"
        [themes]="themes"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [isChatBoxAddAgentVisible]="true"
        [chatBoxAgentItems]="agentItems"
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
export class AiIntegrationCustomAgentsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly agentItems = AGENT_ITEMS;

  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });
}
