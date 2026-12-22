import {
  ChangeDetectionStrategy,
  Component,
  signal,
  viewChild,
} from '@angular/core';
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
} from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerChipsPrompt, SUGGESTED_PROMPT } from './chips-script';

@Component({
  selector: 'app-ai-integration-chips',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content">
      <upmade-editor
        editorId="ai-integration-chips"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session"
        [isSelectionReferenced]="isSelectionReferenced()"
        (isSelectionReferencedChange)="isSelectionReferenced.set($event.detail)"
        [chatBoxValue]="suggestedPrompt"
        (isReady)="selectCircle()"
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
export class AiIntegrationChipsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([
    new UpmadeWorkspace({ objects: createSeedObjects() }),
  ]);

  readonly isSelectionReferenced = signal(true);

  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerChipsPrompt, {
      delayMs: 400,
      stream: { chunkSize: 40, chunkDelayMs: 12 },
    }),
  });

  private readonly editor = viewChild.required(UpmadeEditor);

  async selectCircle() {
    const editor = this.editor();
    const circle = (await editor.getAllObjects()).find(
      (object) => object.name === 'Circle',
    );
    if (circle) {
      await editor.selectObjects([circle]);
    }
  }
}
