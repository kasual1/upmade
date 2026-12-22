import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  createScriptedTransport,
  UpmadeChatSession,
  UpmadeEditor,
  type UpmadeChatMessage,
  type UpmadeChatRequest,
  type UpmadeChatTransport,
} from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerInstructionsPrompt, SUGGESTED_PROMPT } from './instructions-script';

/** The design systems to pick from, as the `instructions` the model gets. */
const DESIGN_SYSTEMS = {
  Pink: 'Build every widget with our design system: background #ffd5ea, text color #0a0a0a, accent color #ff6ab5, text on accent #0a0a0a, corners 28px, font system-ui.',
  Blue: 'Build every widget with our design system: background #d7eeff, text color #0a0a0a, accent color #6fc3ff, text on accent #0a0a0a, corners 12px, font system-ui.',
  Mono: 'Build every widget with our design system: background #f4f4f2, text color #0a0a0a, accent color #0a0a0a, text on accent #ffffff, corners 0px, font monospace.',
};

type DesignSystemName = keyof typeof DESIGN_SYSTEMS;

@Component({
  selector: 'app-ai-integration-instructions',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="select-control">
        <span>Design system</span>
        <select (change)="setDesignSystem($event)">
          @for (name of designSystems; track name) {
            <option [value]="name" [selected]="name === designSystem()">{{ name }}</option>
          }
        </select>
      </label>
    </div>
    <div class="content">
      <upmade-editor
        editorId="ai-integration-instructions"
        [theme]="'light'"
        [themes]="themes"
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
          <h3>instructions</h3>
          <pre>{{ request.instructions }}</pre>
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
    /* Like the framework picker in the docs' navbar. */
    select {
      appearance: none;
      padding: 5px 32px 5px 14px;
      border: 2px solid #0a0a0a;
      border-radius: 999px;
      background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5' fill='none' stroke='%230a0a0a' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") right 12px center / 12px no-repeat;
      color: #0a0a0a;
      font: inherit;
      font-weight: 600;
      line-height: 1.35;
      cursor: pointer;
    }
    select:hover { background-color: #ececee; }
    select:focus-visible { outline: 2.5px solid #c10564; outline-offset: 3px; }
    /* The open menu, in browsers that can style it. Others show their own. */
    @supports (appearance: base-select) {
      select, select::picker(select) { appearance: base-select; }
      select::picker-icon { display: none; }
      select::picker(select) {
        margin-top: 6px;
        padding: 6px;
        border: 2px solid #0a0a0a;
        border-radius: 16px;
        background: #fff;
        box-shadow: 0 1px 2px rgba(16, 16, 24, 0.04), 0 14px 36px rgba(16, 16, 24, 0.12);
      }
      option { padding: 6px 12px; border-radius: 10px; font-weight: 400; }
      option:hover, option:focus-visible { outline: none; background: #ececee; }
      option:checked { background: #ffd5ea; color: #c10564; font-weight: 600; }
      option::checkmark { display: none; }
    }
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

  // Widgets without a frame of their own: the design system decides on the corners.
  readonly themes = [angularThemeLight, angularThemeDark].map(theme => ({ ...theme, iframe: { borderRadius: '0px', boxShadow: 'none' } }));

  readonly designSystems = Object.keys(DESIGN_SYSTEMS) as DesignSystemName[];

  readonly designSystem = signal<DesignSystemName>('Pink');

  readonly lastRequest = signal<UpmadeChatRequest | null>(null);

  private readonly scripted = createScriptedTransport(answerInstructionsPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } });

  private readonly transport: UpmadeChatTransport = (request, options) => {
    this.lastRequest.set(request);
    return this.scripted(request, options);
  };

  readonly session = signal(this.createSession(this.designSystem()));

  setDesignSystem(event: Event): void {
    const name = (event.target as HTMLSelectElement).value as DesignSystemName;
    this.designSystem.set(name);

    const previousSession = this.session();
    const newSession = this.createSession(name, previousSession.messages);
    
    previousSession.stop();
    
    this.session.set(newSession);
  }

  private createSession(name: DesignSystemName, messages: readonly UpmadeChatMessage[] = []): UpmadeChatSession {
    return new UpmadeChatSession({
      transport: this.transport,
      canvasTools: { iframes: true },
      instructions: DESIGN_SYSTEMS[name],
      messages: [...messages],
    });
  }
}
