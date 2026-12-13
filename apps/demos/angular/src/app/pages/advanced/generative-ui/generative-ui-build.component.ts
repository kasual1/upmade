import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createWidgetTransport } from './widget-script';

@Component({
  selector: 'app-generative-ui-build',
  imports: [UpmadeEditor, ChatTranscriptComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="generative-ui-build"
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
export class GenerativeUiBuildComponent {
  readonly suggestedPrompt = BUILD_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace()]);

  // iframes: true gives the model create_iframe (with read_iframe and update_iframe): it builds widgets of its own
  // HTML, CSS and JavaScript on the board.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    canvasTools: { iframes: true },
    transport: createWidgetTransport(),
  });
}
