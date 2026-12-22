import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace, type UpmadeChatMessage } from '@upmade/angular-editor';
import { ChatTranscriptComponent } from '../../../components/chat-transcript.component';
import { InfoPanelComponent } from '../../../components/info-panel.component';
import { ToolbarComponent } from '../../../components/toolbar.component';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerConversationPrompt, SUGGESTED_PROMPT } from './conversation-script';

const STORAGE_KEY = 'upmade-demo-ai-chat-conversation';

/** The saved conversation, or an empty one. */
function loadMessages(): UpmadeChatMessage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

@Component({
  selector: 'app-ai-integration-conversation',
  imports: [UpmadeEditor, ChatTranscriptComponent, InfoPanelComponent, ToolbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-toolbar>
      <button type="button" (click)="reloadChat()">Reload chat</button>
      <button type="button" (click)="clearChat()">Clear chat</button>
    </app-toolbar>
    <div class="content">
      <upmade-editor
        editorId="ai-integration-conversation"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces()"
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
    .content { display: flex; flex: 1; min-height: 0; position: relative; }
    upmade-editor { flex: 1; min-width: 0; }
    app-info-panel { --demo-info-panel-width: 260px; --demo-info-panel-body-padding: 0; }
  `,
})
export class AiIntegrationConversationComponent implements OnDestroy {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace()]);

  /** Stops saving the current session's conversation. Declared before `session`, which sets it. */
  private stopSaving = () => {};

  readonly session = signal(this.createSession());

  /** Like reloading the page: a new session continues the saved conversation. */
  reloadChat(): void {
    // Only the chat reloads: the notes stay on the canvas. To keep the canvas over a real reload too, give the
    // workspace a fixed `id` and the editor a sync provider such as IndexedDBSyncProvider.
    this.endSession();
    this.session.set(this.createSession());
  }

  /** Forgets the saved conversation and starts a new one on an empty canvas. */
  clearChat(): void {
    this.endSession();
    localStorage.removeItem(STORAGE_KEY);
    this.workspaces.set([new UpmadeWorkspace()]);
    this.session.set(this.createSession());
  }

  ngOnDestroy(): void {
    this.stopSaving();
  }

  /** A session that continues the saved conversation and saves it whenever it changes. */
  private createSession(): UpmadeChatSession {
    const session = new UpmadeChatSession({
      // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
      transport: createScriptedTransport(answerConversationPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
      messages: loadMessages(),
    });
    this.stopSaving = session.on('change', () => localStorage.setItem(STORAGE_KEY, JSON.stringify(session.messages)));
    return session;
  }

  /** Like closing the page: stops saving and ends a running prompt. */
  private endSession(): void {
    this.stopSaving();
    this.session().stop();
  }
}
