import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { createScriptedTransport, UpmadeAgent, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from '../ai-integration/canvas-tools-script';

@Component({
  selector: 'app-agents-assistant',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="agents-assistant"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
        [isChatBoxVisible]="true"
        [chatSession]="boundSession()"
        [chatBoxValue]="suggestedPrompt"
        (isReady)="boundSession.set(session)"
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
export class AgentsAssistantComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  // An empty board, so the user's own undo history starts empty: Ctrl+Z won't touch the Assistant's work.
  readonly workspaces = signal([new UpmadeWorkspace()]);

  // With an agent, the model works through the agent's cursor: each change is animated and goes into the agent's own
  // undo history, not the user's.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    agent: new UpmadeAgent({ id: 'assistant', name: 'Assistant', color: '#7C3AED' }),
    transport: createScriptedTransport(answerFlowchartPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });

  // Bound once the editor is ready, so that the Assistant starts behind the chat box.
  readonly boundSession = signal<UpmadeChatSession | null>(null);
}
