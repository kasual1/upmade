import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerDemoPrompt, SUGGESTED_PROMPT } from '../../advanced/ai-integration/chat-script';

@Component({
  selector: 'app-chat-box',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="checkbox-control">
        <input type="checkbox" [checked]="isChatBoxVisible()" (change)="setChatBoxVisible($event)" />
        <span>Chat box</span>
      </label>
    </div>
    <upmade-editor
      editorId="chat-box"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [isChatBoxVisible]="isChatBoxVisible()"
      [chatSession]="session"
      [chatBoxValue]="suggestedPrompt"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .control-panel { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #fafaf8; border-bottom: 2px solid #0a0a0a; }
    .checkbox-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
    upmade-editor { flex: 1; }
  `,
})
export class ChatBoxComponent {
  isChatBoxVisible = signal(true);

  readonly suggestedPrompt = SUGGESTED_PROMPT;

  themes = [angularThemeLight, angularThemeDark];

  workspaces = signal([new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    transport: createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });

  setChatBoxVisible(event: Event): void {
    this.isChatBoxVisible.set((event.target as HTMLInputElement).checked);
  }
}
