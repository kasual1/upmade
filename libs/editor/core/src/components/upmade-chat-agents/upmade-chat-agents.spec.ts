jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  Event: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (type: any, props: any, ...children: any[]) => ({ type, props, children }),
}));

import { UpmadeChatAgents } from './upmade-chat-agents';

/** The first node of a render tree that matches, depth first. */
function findNode(node: any, match: (node: any) => boolean): any {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findNode(child, match);
      if (found) return found;
    }
    return null;
  }
  if (match(node)) return node;
  return findNode(node.children, match);
}

function findNodes(node: any, match: (node: any) => boolean, found: any[] = []): any[] {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    node.forEach(child => findNodes(child, match, found));
    return found;
  }
  if (match(node)) found.push(node);
  return findNodes(node.children, match, found);
}

describe('upmade-chat-agents', () => {
  const pink = { id: 'pink', label: 'Pink', color: '#FF6AB5' };
  const planner = { id: 'planner', label: 'Planner' };
  let component: UpmadeChatAgents;
  let select: jest.Mock;
  let remove: jest.Mock;

  beforeEach(() => {
    component = new UpmadeChatAgents();
    select = jest.fn();
    remove = jest.fn();
    component.chatAgentSelect = { emit: select } as any;
    component.chatAgentRemove = { emit: remove } as any;
  });

  const agents = () => findNodes(component.render(), node => node?.props?.class?.agent === true);
  const byClass = (cls: string) => (node: any) => node?.props?.class === cls;

  it("shows an agent with a shape as its face in its colour instead of the dot", () => {
    component.agents = [{ id: 'pink-1', label: 'Pink', color: '#FF6AB5', shape: 'squircle' }, planner];
    const [first, second] = agents();
    expect(first.props.class['has-face']).toBe(true);
    const face = findNode(first, byClass('agent-face'));
    expect(face.props['aria-hidden']).toBe('true');
    expect(findNode(face, node => node?.type === 'path' && node.props?.fill === '#FF6AB5')).not.toBeNull();
    // Like the agents in the picker: round hands, the left one to lift, and no blushing cheeks.
    expect(findNode(face, node => node?.props?.class?.['chat-agent-hand-left'] === true)).not.toBeNull();
    expect(findNode(face, node => node?.type === 'ellipse')).toBeNull();
    expect(findNode(first, byClass('agent-dot'))).toBeNull();
    // Without a shape, the dot stays.
    expect(second.props.class['has-face']).toBe(false);
    expect(findNode(second, byClass('agent-dot'))).not.toBeNull();
  });

  it('shows nothing without agents', () => {
    expect(findNode(component.render(), byClass('agents'))).toBeNull();
  });

  it('shows each agent with a dot in its colour, named for assistive technology, the selected one marked', () => {
    component.agents = [pink, planner];
    component.selectedId = 'planner';
    component.terms = { 'chatBox.menu.agent': 'Agenten' };

    expect(findNode(component.render(), byClass('agents')).props).toMatchObject({ role: 'group', 'aria-label': 'Agenten' });
    const [first, second] = agents();
    expect(first.props.class).toEqual({ agent: true, 'has-face': false, selected: false, busy: false, leaving: false });
    expect(first.props.style).toEqual({ '--chat-agent-color': '#FF6AB5' });
    expect(findNode(first, byClass('agent-dot')).props['aria-hidden']).toBe('true');
    expect(findNode(first, node => node?.type === 'upmade-icon' && node.props?.name !== 'x')).toBeNull();
    expect(findNode(first, byClass('agent-button')).props).toMatchObject({ 'aria-pressed': 'false', 'aria-label': 'Pink' });
    expect(findNode(first, byClass('agent-label')).children).toEqual(['Pink']);

    expect(second.props.class).toEqual({ agent: true, 'has-face': false, selected: true, busy: false, leaving: false });
    expect(second.props.style).toBeUndefined();
    expect(findNode(second, byClass('agent-button')).props['aria-pressed']).toBe('true');
  });

  it('marks the agents working on a prompt, and names them as working for assistive technology', () => {
    component.agents = [pink, planner];
    component.busyIds = ['pink'];
    component.terms = { 'chatBox.agentWorking': 'arbeitet' };
    const [first, second] = agents();

    expect(first.props.class.busy).toBe(true);
    expect(findNode(first, byClass('agent-button')).props['aria-label']).toBe('Pink, arbeitet');
    expect(second.props.class.busy).toBe(false);
    expect(findNode(second, byClass('agent-button')).props['aria-label']).toBe('Planner');
  });

  it('emits chatAgentSelect when an agent is clicked, and chatAgentRemove from its remove button', () => {
    component.agents = [pink];
    component.terms = { 'chatBox.removeAgent': 'Agent entfernen' };
    const [agent] = agents();

    findNode(agent, byClass('agent-button')).props.onClick();
    const removeButton = findNode(agent, byClass('agent-remove'));
    removeButton.props.onClick();

    expect(select).toHaveBeenCalledWith(pink);
    expect(remove).toHaveBeenCalledWith(pink);
    expect(removeButton.props['aria-label']).toBe('Agent entfernen: Pink');
  });

  it('keeps the focus where it is when an agent is pressed, and disables its buttons when disabled', () => {
    component.agents = [pink];
    component.disabled = true;
    const [agent] = agents();
    const press = { preventDefault: jest.fn() };

    agent.props.onMouseDown(press);

    expect(press.preventDefault).toHaveBeenCalled();
    expect(findNodes(agent, node => node?.type === 'button').map(button => button.props.disabled)).toEqual([true, true]);
  });

  it('keeps an agent on its way out as it looks, selected if it was, with its buttons disabled', () => {
    component.agents = [{ ...pink, isLeaving: true }, planner];
    component.selectedId = 'pink';
    const [leaving, other] = agents();

    expect(leaving.props.class).toMatchObject({ leaving: true, selected: true });
    expect(findNodes(leaving, node => node?.type === 'button').map(button => button.props.disabled)).toEqual([true, true]);
    expect(other.props.class.leaving).toBe(false);
    expect(findNodes(other, node => node?.type === 'button').map(button => button.props.disabled)).toEqual([false, false]);
  });
});
