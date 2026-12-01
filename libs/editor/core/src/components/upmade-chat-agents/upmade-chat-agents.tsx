import { Component, Event, EventEmitter, h, Host, Prop } from '@stencil/core';
import { UpmadeTermKey } from '@upmade/core';
import { renderAgentFace } from '../../helpers/agent-face';
import { UpmadeChatBoxAgent } from '../../utils/chat/chat-box.interface';

/**
 * The agents above the chat box, each a circle with a dot in the agent's colour, like the one on its cursor label (or
 * the agent's face with its round hands, for an agent with a `shape`, which smiles while hovered or selected); its name
 * is its tooltip. Only the
 * selected agent opens up into a pill with its name and a remove button. Clicking an agent selects it: the chat box's
 * prompts go to the selected agent. Nothing shows without agents.
 */
@Component({
  tag: 'upmade-chat-agents',
  styleUrl: 'upmade-chat-agents.css',
  shadow: true,
})
export class UpmadeChatAgents {
  /** The agents, in the order they show. */
  @Prop() agents: UpmadeChatBoxAgent[] = [];

  /** The ID of the selected agent, if any. */
  @Prop() selectedId?: string | null;

  /** IDs of the agents that are working on a prompt: their dot pulses, as on their cursor label. */
  @Prop() busyIds: string[] = [];

  /** Disables the buttons, e.g. while the chat box is disabled. */
  @Prop() disabled: boolean = false;

  /** Resolved localized strings keyed by term key. */
  @Prop() terms: Partial<Record<UpmadeTermKey, string>> = {};

  /** Emitted with the agent the user clicked. */
  @Event() chatAgentSelect!: EventEmitter<UpmadeChatBoxAgent>;

  /** Emitted with the agent whose remove button the user clicked. */
  @Event() chatAgentRemove!: EventEmitter<UpmadeChatBoxAgent>;

  /** Pressing an agent must not take the focus from the chat box's input. */
  private keepFocus = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private renderAgent(agent: UpmadeChatBoxAgent) {
    const isLeaving = !!agent.isLeaving;
    const isSelected = agent.id === this.selectedId;
    const isBusy = (this.busyIds ?? []).includes(agent.id);
    const removeLabel = this.terms['chatBox.removeAgent'] ?? 'Remove agent';
    const name = isBusy ? `${agent.label}, ${this.terms['chatBox.agentWorking'] ?? 'working'}` : agent.label;
    return (
      <div
        key={agent.id}
        class={{ agent: true, 'has-face': !!agent.shape, selected: isSelected, busy: isBusy, leaving: isLeaving }}
        style={agent.color ? { '--chat-agent-color': agent.color } : undefined}
        data-agent-id={agent.id}
        onMouseDown={this.keepFocus}
      >
        <button
          class="agent-button"
          type="button"
          aria-pressed={isSelected ? 'true' : 'false'}
          aria-label={name}
          title={name}
          disabled={this.disabled || isLeaving}
          onClick={() => this.chatAgentSelect.emit(agent)}
        >
          {agent.shape ? (
            <span class="agent-face" aria-hidden="true">
              {renderAgentFace(agent.shape, agent.color ?? '#71717a', agent.id, { hands: true, cheeks: false })}
            </span>
          ) : (
            <span class="agent-dot" aria-hidden="true"></span>
          )}
          <span class="agent-label">{agent.label}</span>
        </button>
        <button
          class="agent-remove"
          type="button"
          aria-label={`${removeLabel}: ${agent.label}`}
          title={removeLabel}
          disabled={this.disabled || isLeaving}
          onClick={() => this.chatAgentRemove.emit(agent)}
        >
          <upmade-icon name="x" size={14} aria-hidden="true"></upmade-icon>
        </button>
      </div>
    );
  }

  render() {
    const agents = this.agents ?? [];
    return (
      <Host>
        {agents.length > 0 && (
          <div class="agents" role="group" aria-label={this.terms['chatBox.menu.agent'] ?? 'Agents'}>
            {agents.map(agent => this.renderAgent(agent))}
            {/* E.g. the chat box's button that adds another agent, after the last one. */}
            <slot />
          </div>
        )}
      </Host>
    );
  }
}
