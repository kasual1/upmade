import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  BroadcastSyncProvider,
  createScriptedTransport,
  IUpmadeUser,
  UpmadeAgent,
  UpmadeChatSession,
  UpmadeEditor,
  UpmadeSyncConfig,
  UpmadeWorkspace,
} from '@upmade/angular-editor';
import { angularThemeDark } from '../../../const/angular-theme-dark';
import { angularThemeLight } from '../../../const/angular-theme-light';
import { answerFlowchartPrompt, SUGGESTED_PROMPT } from '../ai-integration/canvas-tools-script';

/** The colors the tabs' Assistants are picked from. */
const COLORS = ['#7C3AED', '#0EA5E9', '#F59E0B', '#10B981', '#EC4899'];

@Component({
  selector: 'app-agents-sharing',
  imports: [UpmadeEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="control-panel">
      <label class="checkbox-control">
        <input type="checkbox" [checked]="agent.broadcast" (change)="setBroadcast($event)" />
        <span>Share my agent</span>
      </label>
      <span class="hint">Open this page in a second tab</span>
    </div>
    <upmade-editor
      editorId="agents-sharing"
      [syncConfig]="syncConfig"
      [user]="user"
      [theme]="'light'"
      [themes]="themes"
      [workspaces]="workspaces()"
      [isMoreMenuVisible]="false"
      [isWorkspaceManagerVisible]="false"
      [isChatBoxVisible]="true"
      [chatSession]="session"
      [chatBoxValue]="suggestedPrompt"
    ></upmade-editor>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; font-family: Roboto, sans-serif; }
    .control-panel { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #fafaf8; border-bottom: 2px solid #0a0a0a; }
    .checkbox-control { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: #333; cursor: pointer; }
    .hint { margin-left: auto; font-size: 12px; color: #888; }
    upmade-editor { flex: 1; }
  `,
})
export class AgentsSharingComponent {
  readonly suggestedPrompt = SUGGESTED_PROMPT;

  readonly themes = [angularThemeLight, angularThemeDark];

  // Awareness shares presence between the tabs: each tab sees the other tab's agent at work.
  readonly syncConfig: UpmadeSyncConfig = { providers: [BroadcastSyncProvider.with({ awareness: true })] };

  private readonly tabId = Math.random().toString(36).slice(2, 6);

  // One user per tab, so the other tab counts as a collaborator.
  readonly user: IUpmadeUser = { id: `tab-${this.tabId}`, displayName: `Tab ${this.tabId}` };

  // A fixed ID, so both tabs open the same board. No seed objects, or each tab would add its own copies.
  readonly workspaces = signal([new UpmadeWorkspace({ id: 'agents-sharing-demo', name: 'Sharing' })]);

  // Each tab has its own Assistant, named after the tab, in a color picked from the tab ID.
  readonly agent = new UpmadeAgent({
    id: `assistant-${this.tabId}`,
    name: `Assistant ${this.tabId}`,
    color: COLORS[parseInt(this.tabId, 36) % COLORS.length],
  });

  // The model works through the Assistant's cursor.
  // Answers from a script instead of a model. In your app, use createHttpTransport('/api/chat').
  readonly session = new UpmadeChatSession({
    agent: this.agent,
    transport: createScriptedTransport(answerFlowchartPrompt, { delayMs: 400, stream: { chunkSize: 40, chunkDelayMs: 12 } }),
  });

  setBroadcast(event: Event): void {
    // Off: the other tab no longer sees the Assistant, at once. Its changes still sync.
    this.agent.broadcast = (event.target as HTMLInputElement).checked;
  }
}
