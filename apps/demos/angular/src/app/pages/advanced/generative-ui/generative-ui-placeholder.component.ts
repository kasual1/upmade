import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { BUILD_PROMPT, createWidgetTransport } from './widget-script';

@Component({
  selector: 'app-generative-ui-placeholder',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="checkbox-control">
        <input type="checkbox" [checked]="isStreamed()" (change)="setStreamed($event)" />
        <span>Stream the answer</span>
      </label>
    </div>
    <upmade-editor
      editorId="generative-ui-placeholder"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [isChatBoxVisible]="true"
      [chatSession]="session"
      [chatBoxValue]="isStreamed() ? suggestedPrompt : 'Build another pomodoro timer'"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .control-panel { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #fafaf8; border-bottom: 2px solid #0a0a0a; }
    .checkbox-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
    upmade-editor { flex: 1; min-height: 0; }
  `,
})
export class GenerativeUiPlaceholderComponent {
  // Switching the checkbox puts a prompt in the chat box again (each prompt the box sends clears it).
  readonly suggestedPrompt = BUILD_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace()]);

  readonly isStreamed = signal(true);

  // One session, the same script and the same timings: only streaming differs. The checkbox picks the transport for
  // each request. Streamed, the placeholder shows as soon as the widget's name, position and size are written, and the
  // timer replaces it once its code is (about 2.5 seconds). Whole, the answer arrives only once it is all written: no
  // placeholder shows, and the timer appears only once it is complete.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat'): it reads a streamed
  // answer (NDJSON or server-sent events) as it arrives, and a JSON answer whole.
  private readonly streamed = createWidgetTransport();
  private readonly whole = createWidgetTransport({ stream: false });
  readonly session = new UpmadeChatSession({
    canvasTools: { iframes: true },
    transport: (request, options) => (this.isStreamed() ? this.streamed : this.whole)(request, options),
  });

  setStreamed(event: Event): void {
    this.isStreamed.set((event.target as HTMLInputElement).checked);
  }
}
