import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace, type UpmadeChatContextConfig } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerChipsPrompt, SUGGESTED_PROMPT } from './chips-script';

/** The seed shapes (a square, a circle and a triangle), named, so their chips read "Square" and not "Shape". */
function createNamedSeedObjects() {
  const names = ['Square', 'Circle', 'Triangle'];
  return createSeedObjects().map((object, index) => {
    object.name = names[index];
    return object;
  });
}

@Component({
  selector: 'app-ai-integration-chips',
  imports: [UpmadeEditor, ChatTranscriptComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="ai-integration-chips"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatContext]="chatContext"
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
export class AiIntegrationChipsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  // The shapes are named, so their chips read "Square", "Circle" and "Triangle" instead of "Shape".
  readonly workspaces = signal([new UpmadeWorkspace({ objects: createNamedSeedObjects() })]);

  // Selected objects become chips from the start. Users turn this off and on with "Objects" in the "+" menu.
  readonly chatContext: UpmadeChatContextConfig = { fromSelection: true };

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerChipsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });
}
