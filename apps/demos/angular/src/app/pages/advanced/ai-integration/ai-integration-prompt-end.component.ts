import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { createScriptedTransport, UpmadeChatSession, UpmadeEditor, type UpmadeChatTransport } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerDemoPrompt, SUGGESTED_PROMPT } from './chat-script';

@Component({
  selector: 'app-ai-integration-prompt-end',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="ai-integration-prompt-end"
      [theme]="'light'"
      [themes]="themes"
      [isPanningEnabled]="false"
      [isZoomingEnabled]="false"
      [isChatBoxVisible]="true"
      [chatSession]="session"
      [chatBoxValue]="chatBoxValue()"
      (chatSubmit)="rememberPrompt($event)"
    ></upmade-editor>
  `,
  styles: `
    :host { display: block; height: 100%; }
  `,
})
export class AiIntegrationPromptEndComponent {
  private readonly editor = viewChild.required(UpmadeEditor);

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly chatBoxValue = signal(SUGGESTED_PROMPT);

  private lastPrompt = '';

  readonly session = new UpmadeChatSession({ transport: createBusyTransport() });

  constructor() {
    this.session.on('end', ({ status }) => {
      if (status === 'error') {
        void this.editor().triggerNotification({ type: 'error', message: 'The server is busy. Please send your prompt again.' });
        // Sending cleared the chat box: put the prompt back, so it can be sent again.
        this.chatBoxValue.set(this.lastPrompt);
      }
    });
  }

  rememberPrompt(event: CustomEvent<string>): void {
    this.lastPrompt = event.detail;
    this.chatBoxValue.set('');
  }
}

/**
 * Stands in for a server that is busy at first: the first request fails, the ones after it are answered from a script.
 * In your app, use createHttpTransport('/api/chat'), which throws when your server answers with an error.
 */
function createBusyTransport(): UpmadeChatTransport {
  const scripted = createScriptedTransport(answerDemoPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } });
  let isBusy = true;

  return async (request, options) => {
    if (isBusy) {
      isBusy = false;
      await new Promise(resolve => setTimeout(resolve, 1000));
      throw new Error('503 Service Unavailable');
    }
    return scripted(request, options);
  };
}
