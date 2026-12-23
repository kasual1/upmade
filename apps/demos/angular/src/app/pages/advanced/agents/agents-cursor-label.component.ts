import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { createScriptedTransport, UpmadeAgent, UpmadeChatSession, UpmadeEditor, UpmadeWorkspace } from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { createSeedObjects } from '../../../const/seed-objects';
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from '../ai-integration/canvas-tools-script';

/** Your logo, as SVG markup or an image URL. */
const LOGO =
  '<svg viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#7C3AED"/>' +
  '<path d="M12 5l1.8 5.2L19 12l-5.2 1.8L12 19l-1.8-5.2L5 12l5.2-1.8z" fill="#fff"/></svg>';

@Component({
  selector: 'app-agents-cursor-label',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <upmade-editor
      editorId="agents-cursor-label"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [isChatBoxVisible]="true"
      [chatSession]="boundSession()"
      [chatBoxValue]="suggestedPrompt"
      (isReady)="boundSession.set(session)"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    upmade-editor { flex: 1; min-height: 0; }
  `,
})
export class AgentsCursorLabelComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  readonly workspaces = signal([new UpmadeWorkspace({ objects: createSeedObjects() })]);

  // `cursorIcon` shows your logo on the cursor label in place of the dot.
  private readonly agent = new UpmadeAgent({ id: 'assistant', name: 'Assistant', color: '#7C3AED', cursorIcon: LOGO });

  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    agent: this.agent,
    transport: createScriptedTransport(answerFlowchartPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });

  // Bound once the editor is ready, so that the Assistant starts behind the chat box.
  readonly boundSession = signal<UpmadeChatSession | null>(null);

  constructor() {
    // The buttons that show while the label is hovered: Undo, then the agent's default X, which sends it back behind
    // the chat box.
    this.agent.cursorActions = [{ id: 'undo', icon: 'undo', label: 'Undo', onClick: () => void this.agent.undo() }, ...this.agent.cursorActions];
  }
}
