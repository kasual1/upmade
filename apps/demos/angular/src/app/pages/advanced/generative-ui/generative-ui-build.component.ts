import { ChangeDetectionStrategy, Component } from '@angular/core';
import {
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeIframeObject,
  UpmadeObjectConfig,
} from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createGenerativeUiTransport } from './widget-script';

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
        [objectConfig]="objectConfig"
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
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      font-family: Roboto, sans-serif;
    }
    .content {
      display: flex;
      flex: 1;
      min-height: 0;
      position: relative;
    }
    upmade-editor {
      flex: 1;
      min-width: 0;
    }
    app-info-panel {
      --demo-info-panel-width: 260px;
      --demo-info-panel-body-padding: 0;
    }
  `,
})
export class GenerativeUiBuildComponent {
  readonly suggestedPrompt = BUILD_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark].map((theme) => ({
    ...theme,
    iframe: { borderRadius: '22px', boxShadow: 'none' },
    loadingPlaceholder: { ...theme.loadingPlaceholder, boxShadow: 'none' },
  }));

  readonly objectConfig: UpmadeObjectConfig = {
    isRotatable: (object) => !(object instanceof UpmadeIframeObject),
  };

  readonly session = new UpmadeChatSession({
    transport: createGenerativeUiTransport(),
  });
}
