import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createWidgetTransport } from './widget-script';

@Component({
  selector: 'app-generative-ui-build',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="generative-ui-build"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [chatBoxValue]="suggestedPrompt"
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
export class GenerativeUiBuildComponent {
  readonly suggestedPrompt = BUILD_PROMPT;

  // The timer draws its own outline, so the editor adds no shadow and only rounds the corners to match.
  readonly themes = [angularThemeLight, angularThemeDark].map(theme => ({
    ...theme,
    iframe: { borderRadius: '22px', boxShadow: 'none' },
    loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
  }));

  readonly workspaces = signal([new UpmadeWorkspace()]);

  // iframes: true gives the model create_iframe (with read_iframe and update_iframe): it builds widgets of its own
  // HTML, CSS and JavaScript on the board.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    canvasTools: { iframes: true },
    transport: createWidgetTransport(),
  });
}
