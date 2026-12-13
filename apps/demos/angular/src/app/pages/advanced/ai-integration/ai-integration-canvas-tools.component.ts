import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from './canvas-tools-script';

@Component({
  selector: 'app-ai-integration-canvas-tools',
  imports: [UpmadeEditor, ChatTranscriptComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="ai-integration-canvas-tools"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="suggestedPrompt"
      ></upmade-editor>
      <app-chat-transcript [session]="session" />
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .content { display: flex; flex: 1; min-height: 0; }
    upmade-editor { flex: 1; min-width: 0; }
  `,
})
export class AiIntegrationCanvasToolsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // No agent, so the model works as the user with the canvas tools: one prompt is one step of the undo history.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerFlowchartPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });
}
