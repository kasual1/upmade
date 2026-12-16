import { ChangeDetectionStrategy, Component, computed, effect, signal, viewChild } from '@angular/core';
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeChatMessage,
  type UpmadeChatSendResult,
  type UpmadeChatTransport,
} from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerNotesPrompt, SUGGESTED_PROMPT } from './prompt-end-script';

@Component({
  selector: 'app-ai-integration-prompt-end',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="select-control">
        <span>Steps</span>
        <select [disabled]="running()" (change)="setMaxSteps($event)">
          @for (steps of stepOptions; track steps) {
            <option [value]="steps" [selected]="steps === maxSteps()">{{ steps }}</option>
          }
        </select>
      </label>
      <label class="checkbox-control">
        <input type="checkbox" [checked]="failNext()" (change)="setFailNext($event)" />
        <span>Fail the next request</span>
      </label>
      <output class="status" [attr.data-status]="status()">{{ status() }}</output>
    </div>
    <div class="content">
      <upmade-editor
        editorId="ai-integration-prompt-end"
        [theme]="'light'"
        [themes]="themes"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session()"
        [chatBoxValue]="suggestedPrompt"
      ></upmade-editor>
      <app-info-panel class="info-panel-content-column">
        <app-chat-transcript [session]="session()" />
      </app-info-panel>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .control-panel { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #fafaf8; border-bottom: 2px solid #0a0a0a; }
    .select-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; }
    .checkbox-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
    select { font: inherit; }
    .status { margin-left: auto; padding: 2px 10px; border-radius: 999px; font-size: 12px; background: #eeeeea; color: #333; }
    .status[data-status^='running'] { background: #dbeafe; color: #1e40af; }
    .status[data-status='completed'] { background: #dcfce7; color: #166534; }
    .status[data-status='step-limit'] { background: #fef3c7; color: #92400e; }
    .status[data-status='error'] { background: #fee2e2; color: #991b1b; }
    .content { display: flex; flex: 1; min-height: 0; position: relative; }
    upmade-editor { flex: 1; min-width: 0; }
    app-info-panel { --demo-info-panel-width: 260px; --demo-info-panel-body-padding: 0; }
  `,
})
export class AiIntegrationPromptEndComponent {
  private readonly editor = viewChild(UpmadeEditor);

  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly stepOptions = [3, 10, 25];

  readonly maxSteps = signal(25);

  readonly failNext = signal(false);

  readonly running = signal(false);

  readonly lastStatus = signal<UpmadeChatSendResult['status'] | null>(null);

  readonly status = computed(() => (this.running() ? 'running…' : (this.lastStatus() ?? 'no prompt yet')));

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  private readonly scripted = createScriptedTransport(answerNotesPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } });

  // Throws once when "Fail the next request" is checked, like a busy server.
  private readonly transport: UpmadeChatTransport = async (request, options) => {
    if (this.failNext()) {
      this.failNext.set(false);
      throw new Error('The server is busy. Try again later.');
    }
    return this.scripted(request, options);
  };

  readonly session = signal(this.createSession(this.maxSteps()));

  constructor() {
    // Follows the bound session. The chat box shows the progress of a prompt, but not why it ended.
    effect(onCleanup => {
      const session = this.session();
      this.running.set(session.running);
      const offChange = session.on('change', () => this.running.set(session.running));
      const offEnd = session.on('end', result => this.showEnd(result));
      onCleanup(() => {
        offChange();
        offEnd();
      });
    });
  }

  setMaxSteps(event: Event): void {
    const maxSteps = Number((event.target as HTMLSelectElement).value);
    this.maxSteps.set(maxSteps);
    // The step limit is an option of the session, so a new limit takes a new session. It goes on with the conversation.
    this.session.set(this.createSession(maxSteps, this.session().messages));
  }

  setFailNext(event: Event): void {
    this.failNext.set((event.target as HTMLInputElement).checked);
  }

  private createSession(maxSteps: number, messages: readonly UpmadeChatMessage[] = []): UpmadeChatSession {
    return new UpmadeChatSession({ transport: this.transport, maxSteps, messages: [...messages] });
  }

  /** Shows how a prompt ended. The editor never says why a prompt failed or was cut off, so the app does. */
  private showEnd({ status, error }: UpmadeChatSendResult): void {
    this.lastStatus.set(status);
    if (status === 'error') {
      void this.editor()?.triggerNotification({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } else if (status === 'step-limit') {
      void this.editor()?.triggerNotification({ type: 'warning', message: `The prompt used all its ${this.maxSteps()} steps. Send "continue" to go on.` });
    }
  }
}
