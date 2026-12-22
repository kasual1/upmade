import { JsonPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeWorkspace,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatTransport,
} from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerInstructionsPrompt, SUGGESTED_PROMPT } from './instructions-script';

/** The house styles to pick from, as the `system` text the model gets. */
const HOUSE_STYLES = {
  Pink: 'House style: fill #ffd5ea, stroke #ff6ab5. Use it for every shape you create.',
  Blue: 'House style: fill #d7eeff, stroke #6fc3ff. Use it for every shape you create.',
  Mono: 'House style: fill #f4f4f2, stroke #0a0a0a. Use it for every shape you create.',
};

type HouseStyle = keyof typeof HOUSE_STYLES;

const BOARDS = ['Marketing', 'Engineering'];

@Component({
  selector: 'app-ai-integration-instructions',
  imports: [UpmadeEditor, JsonPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="select-control">
        <span>House style</span>
        <select (change)="setHouseStyle($event)">
          @for (style of houseStyles; track style) {
            <option [value]="style" [selected]="style === houseStyle()">{{ style }}</option>
          }
        </select>
      </label>
      <label class="select-control">
        <span>Board</span>
        <select (change)="setBoard($event)">
          @for (name of boards; track name) {
            <option [value]="name" [selected]="name === board()">{{ name }}</option>
          }
        </select>
      </label>
    </div>
    <div class="content">
      <upmade-editor
        editorId="ai-integration-instructions"
        [theme]="'light'"
        [themes]="themes"
        [workspaces]="workspaces"
        [isPanningEnabled]="false"
        [isZoomingEnabled]="false"
        [isChatBoxVisible]="true"
        [chatSession]="session()"
        [chatBoxValue]="suggestedPrompt"
      ></upmade-editor>
      <aside aria-label="What your server gets">
        <h2>What your server gets</h2>
        <p class="hint">With every request, next to the messages and tools.</p>
        @if (lastRequest(); as request) {
          <h3>system</h3>
          <pre>{{ request.system }}</pre>
          <h3>context</h3>
          <pre>{{ request.context | json }}</pre>
        } @else {
          <p class="hint">Send a prompt to see the newest request.</p>
        }
      </aside>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .control-panel { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #fafaf8; border-bottom: 2px solid #0a0a0a; }
    .select-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; }
    select { font: inherit; }
    .content { display: flex; flex: 1; min-height: 0; }
    upmade-editor { flex: 1; min-width: 0; }
    aside { width: 260px; overflow: auto; padding: 8px 12px; border-left: 2px solid #0a0a0a; background: #fafaf8; font-size: 12px; color: #333; }
    h2 { margin: 0 0 4px; font-size: 13px; }
    h3 { margin: 10px 0 4px; font-size: 12px; font-family: monospace; color: #666; }
    pre { margin: 0; padding: 6px 8px; white-space: pre-wrap; overflow-wrap: anywhere; background: #fff; border: 1px solid #e5e5e0; border-radius: 6px; }
    .hint { margin: 0 0 8px; color: #888; }
  `,
})
export class AiIntegrationInstructionsComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = [new UpmadeWorkspace({ objects: createSeedObjects() })];

  readonly houseStyles = Object.keys(HOUSE_STYLES) as HouseStyle[];

  readonly boards = BOARDS;

  readonly houseStyle = signal<HouseStyle>('Pink');

  readonly board = signal(BOARDS[0]);

  /** The newest request, as your server gets it. */
  readonly lastRequest = signal<UpmadeChatRequest | null>(null);

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  private readonly scripted = createScriptedTransport(answerInstructionsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } });

  /** Shows each request in the panel, then answers it. */
  private readonly transport: UpmadeChatTransport = (request, options) => {
    this.lastRequest.set(request);
    return this.scripted(request, options);
  };

  readonly session = signal(this.createSession(this.houseStyle()));

  setHouseStyle(event: Event): void {
    const style = (event.target as HTMLSelectElement).value as HouseStyle;
    this.houseStyle.set(style);
    // `system` is fixed for the session's lifetime, so another house style takes a new session. It goes on with the
    // conversation.
    const previous = this.session();
    previous.stop();
    this.session.set(this.createSession(style, previous.messages));
  }

  setBoard(event: Event): void {
    this.board.set((event.target as HTMLSelectElement).value);
  }

  private createSession(style: HouseStyle, messages: readonly UpmadeChatMessage[] = []): UpmadeChatSession {
    return new UpmadeChatSession({
      transport: this.transport,
      system: HOUSE_STYLES[style],
      // Called again for each request, so it always names the open board.
      context: () => ({ board: this.board() }),
      messages: [...messages],
    });
  }
}
