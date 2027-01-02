import { afterRenderEffect, ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, signal } from '@angular/core';
import type { UpmadeChatMessage, UpmadeChatSession } from '@upmade/angular-editor';

const ROLE_LABELS: Record<UpmadeChatMessage['role'], string> = { user: 'You', assistant: 'Model', tool: 'Tools' };

/** A message as one line: its texts, and its tool calls (→) and tool results (←) by name. */
function describeMessage(message: UpmadeChatMessage): string {
  return message.parts
    .map(part => {
      if (part.type === 'text') return part.text;
      if (part.type === 'tool-call') return part.name === 'call_widget' ? `→ ${part.name}: ${(part.input as { action: string }).action}` : `→ ${part.name}`;
      if (part.type === 'tool-result') return `← ${part.name}${part.isError ? ' (failed)' : ''}`;
      return `[${part.type}]`;
    })
    .join('\n');
}

/**
 * Lists the messages of a chat session in an info panel next to the editor. The chat box only takes prompts, so an app shows the
 * conversation itself: `session.messages`, read again on each `change` event.
 */
@Component({
  selector: 'app-chat-transcript',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol aria-label="Conversation">
      @for (message of messages(); track $index) {
        <li [attr.data-role]="message.role">
          <span class="role">{{ roleLabels[message.role] }}</span>
          <span class="text">{{ describe(message) }}</span>
        </li>
      } @empty {
        <li class="empty">The conversation shows up here.</li>
      }
    </ol>
  `,
  styles: `
    /* Shown inside an app-info-panel, which draws the frame and scrolls. */
    :host { display: block; font-size: 12px; }
    ol { list-style: none; margin: 0; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
    li { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border-radius: 6px; background: #fff; border: 1px solid #e5e5e0; }
    li[data-role='user'] { background: #ffeaf4; border-color: #ffc2e0; }
    .role { font-weight: 600; color: #333; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; color: #333; }
    li[data-role='tool'] .text { color: #666; }
    .empty { color: #888; background: none; border: none; }
  `,
})
export class ChatTranscriptComponent {
  readonly session = input.required<UpmadeChatSession>();

  readonly messages = signal<readonly UpmadeChatMessage[]>([]);

  readonly roleLabels = ROLE_LABELS;

  readonly describe = describeMessage;

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  constructor() {
    // Follows the bound session: a new session (e.g. after a reload) shows its own messages.
    effect(onCleanup => {
      const session = this.session();
      this.messages.set(session.messages);
      onCleanup(session.on('change', () => this.messages.set(session.messages)));
    });

    // Keeps the newest message in view.
    afterRenderEffect(() => {
      this.messages();
      const panel = this.host.parentElement;
      panel?.scrollTo({ top: panel.scrollHeight, behavior: 'smooth' });
    });
  }
}
