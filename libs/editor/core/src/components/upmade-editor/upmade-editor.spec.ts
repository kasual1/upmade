import { UpmadeEditor } from './upmade-editor';
import { UpmadeBaseObject, UpmadeSelectionBox, UpmadeSelectionGroup } from '@upmade/core';
import { UpmadeWorkspace } from '@upmade/core';
import { UpmadeFontRegistry } from '@upmade/core';
import { UpmadeIconRegistry } from '@upmade/core';
import { UpmadeKeyboardHelper } from '@upmade/core';
import { DEFAULT_TEXT_TOOL_AVAILABLE_FONTS } from '@upmade/core';
import { UPMADE_CHAT_BOX_MENU_SELECTION_ITEM, UPMADE_CHAT_BOX_MENU_AGENT_ITEMS, UPMADE_CHAT_BOX_AGENT_SHAPES, UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS } from '../../utils/chat/chat-box.interface';
import { agentFaceMarkup } from '../../helpers/agent-face';

// Simple mock for decorators
jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Event: () => () => {},
  Method: () => () => {},
  Listen: () => () => {},
  Element: () => () => {},
}));

describe('UpmadeEditor', () => {
  let component: UpmadeEditor;
  let mockEngine: any;

  beforeEach(() => {
    component = new UpmadeEditor();
    component.host = {
      style: {
        setProperty: jest.fn(),
      },
    } as any;
    
    // Mock the engine ref
    mockEngine = {
      getObjectById: jest.fn().mockResolvedValue(null),
      addObject: jest.fn().mockResolvedValue(null),
      updateObject: jest.fn().mockResolvedValue(null),
      removeObject: jest.fn().mockResolvedValue(null),
      getSelectedObjects: jest.fn().mockResolvedValue([]),
      selectObjects: jest.fn().mockResolvedValue(undefined),
      selectAllObjectsInViewport: jest.fn().mockResolvedValue(undefined),
      clearSelection: jest.fn().mockReturnValue(undefined),
      centerObjectInViewport: jest.fn().mockResolvedValue(undefined),
      centerObjects: jest.fn().mockResolvedValue(true),
      backToContent: jest.fn().mockResolvedValue(true),
      centerAllObjects: jest.fn().mockResolvedValue(true),
      setViewport: jest.fn().mockResolvedValue(undefined),
      panTo: jest.fn().mockResolvedValue(undefined),
      zoomTo: jest.fn().mockResolvedValue(undefined),
      getViewport: jest.fn().mockResolvedValue({ x: 0, y: 0, scale: 1 }),
      screenToWorld: jest.fn().mockResolvedValue({ x: 0, y: 0 }),
      worldToScreen: jest.fn().mockResolvedValue({ x: 0, y: 0 }),
      setActiveWorkspace: jest.fn().mockResolvedValue(undefined),
      createWorkspace: jest.fn().mockResolvedValue(null),
      updateWorkspace: jest.fn().mockResolvedValue(undefined),
      deleteWorkspace: jest.fn().mockResolvedValue(undefined),
      getWorkspaces: jest.fn().mockResolvedValue([]),
      getActiveWorkspace: jest.fn().mockResolvedValue({ id: '1', name: 'Test' }),
      loadSharedWorkspace: jest.fn().mockResolvedValue(undefined),
      reinitSync: jest.fn().mockResolvedValue(undefined),
      registerTool: jest.fn().mockResolvedValue(null),
      setActiveTool: jest.fn().mockResolvedValue(undefined),
      disable: jest.fn().mockResolvedValue(undefined),
      enable: jest.fn().mockResolvedValue(undefined),
      copy: jest.fn().mockResolvedValue(undefined),
      cut: jest.fn().mockResolvedValue(undefined),
      paste: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
      bringForward: jest.fn().mockResolvedValue(undefined),
      sendBackward: jest.fn().mockResolvedValue(undefined),
      bringToFront: jest.fn().mockResolvedValue(undefined),
      sendToBack: jest.fn().mockResolvedValue(undefined),
      alignObjects: jest.fn().mockResolvedValue(undefined),
      group: jest.fn().mockResolvedValue(undefined),
      ungroup: jest.fn().mockResolvedValue(undefined),
      undo: jest.fn().mockResolvedValue(undefined),
      redo: jest.fn().mockResolvedValue(undefined),
      getScreenshot: jest.fn().mockResolvedValue(null),
      exportViewportAsPng: jest.fn().mockResolvedValue(undefined),
      exportViewportAsSvg: jest.fn().mockResolvedValue(undefined),
      getSelectedObjectSupportedExportFormats: jest.fn().mockResolvedValue([]),
      canExportSelectedObjectAs: jest.fn().mockResolvedValue(false),
      exportSelectedObject: jest.fn().mockResolvedValue(undefined),
      downloadAsJson: jest.fn().mockResolvedValue(undefined),
      importFromFile: jest.fn().mockResolvedValue(undefined),
      loadObjectsFromJson: jest.fn().mockResolvedValue(0),
      getObjectsTotalCount: jest.fn().mockResolvedValue(0),
      getAllObjects: jest.fn().mockResolvedValue([]),
      hasObjects: jest.fn().mockResolvedValue(false),
      findObjects: jest.fn().mockResolvedValue([]),
      getObjectsInViewport: jest.fn().mockResolvedValue([]),
      hideContextMenu: jest.fn().mockResolvedValue(undefined),
      triggerSelectionChange: jest.fn().mockResolvedValue(undefined),
      beginSceneBootstrap: jest.fn().mockResolvedValue(undefined),
      endSceneBootstrap: jest.fn().mockResolvedValue(undefined),
      getDisplayableShortcuts: jest.fn().mockResolvedValue([]),
      getIsPublic: jest.fn().mockResolvedValue(false),
      getLocale: jest.fn().mockResolvedValue('en'),
      setLocale: jest.fn().mockResolvedValue(undefined),
      configureLocales: jest.fn().mockResolvedValue(undefined),
      getResolvedTerms: jest.fn().mockResolvedValue({}),
      getAvailableLocaleOptions: jest.fn().mockResolvedValue([{ code: 'en', label: 'English' }]),
      saveSettings: jest.fn().mockResolvedValue(undefined),
      addAgent: jest.fn((agent: any) => Promise.resolve(agent)),
      removeAgent: jest.fn().mockResolvedValue(true),
      getAgent: jest.fn().mockResolvedValue(null),
      getAgents: jest.fn().mockResolvedValue([]),
      getRegisteredWidgets: jest.fn().mockResolvedValue([]),
    };

    component.engineRef = mockEngine as any;
  });

  /** Puts chips into the editor's own chip state, as `addChatReferences()` does. */
  const setAppChips = (chips: { id: string; label: string; objectId?: string }[]) => {
    (component as any).chatReferencesChange ??= { emit: jest.fn() };
    (component as any).chatChipsState.addChips(chips, 'api');
    return component.chatChips;
  };

  describe('Agents', () => {
    it('forwards the agent methods to the engine', async () => {
      const agent = { id: 'planner' } as any;

      await expect(component.addAgent(agent)).resolves.toBe(agent);
      await expect(component.removeAgent('planner')).resolves.toBe(true);
      await component.getAgent('planner');
      await component.getAgents();

      expect(mockEngine.addAgent).toHaveBeenCalledWith(agent);
      expect(mockEngine.removeAgent).toHaveBeenCalledWith('planner', {});
      expect(mockEngine.getAgent).toHaveBeenCalledWith('planner');
      expect(mockEngine.getAgents).toHaveBeenCalled();
    });

    it('ships the chat box "+" menu with the selection, file, mention and widgets items: agents are added from the agents row and the @ menu', () => {
      expect(component.chatBoxMenuItems.map(item => [item.id, item.label, item.icon])).toEqual([
        ['selection', 'chatBox.menu.selection', 'mousePointer'],
        ['file', 'chatBox.menu.file', 'file'],
        ['mention', 'chatBox.menu.mention', 'atSign'],
        ['widgets', 'toolbar.widgets', 'layoutTemplate'],
      ]);
      expect(component.chatBoxMenuItems.every(item => !item.action && !item.children)).toBe(true);
    });

    it('shows "Mention" only while @ mentions are on', () => {
      const shownIds = () => (component as any).getRenderedChatBoxMenuItems().map((item: any) => item.id);
      expect(shownIds()).toEqual(['selection', 'file', 'mention']);
      component.chatContext = { agentMentions: false };
      expect(shownIds()).toEqual(['selection', 'file']);
    });

    describe('picking agents and chat box menu items', () => {
      const pick = (item: any, parent: any = null) => (component as any).handleChatBoxMenuItemSelect({ item, parent });
      /** A default agent picked in the chat box (the agents row's picker or the `@` menu), by its colour. */
      const pickAgent = (color: string) => {
        const item = (component as any).getChatAgentMentionItems().find((entry: any) => entry.id.startsWith(`upmade-chat-box-agent-${color}`));
        (component as any).handleAgentMentionItemSelect({ item, parent: null });
      };
      const chips = () => (component as any).getRenderedChatBoxChips();
      /** The agent the chat box's prompts are addressed to, which the chat box shows apart from the chips. */
      const agent = () => (component as any).getChatBoxAgentChip();
      let emit: jest.Mock;

      beforeEach(() => {
        emit = jest.fn();
        Object.defineProperty(component, 'chatBoxMenuItemSelect', { value: { emit }, configurable: true });
        Object.defineProperty(component, 'chatBoxAgentChipChange', { value: { emit: jest.fn() }, configurable: true });
        component.resolvedTerms = { 'chatBox.menu.agent.green': 'Grün' };
      });

      it('keeps the agent out of the chips, and leaves out an app chip of its ID', () => {
        const page = { id: 'page', label: 'Page' };
        const appChips = setAppChips([page, { id: 'upmade-chat-box-agent-green', label: 'Copy' }]);
        expect(chips()).toBe(appChips);
        pickAgent('green');
        expect(chips().map((chip: any) => chip.label)).toEqual(['Page']);
      });

      it('adds no agent for a "+" menu item, not even a default agent item given as one, and emits it', () => {
        pick(component.chatBoxMenuItems[0]);
        const [first] = UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS;
        pick({ id: first.id, label: first.label, value: first.color });
        expect(agent()).toBeNull();
        expect(chips()).toEqual([]);
        expect(emit).toHaveBeenCalledTimes(2);
      });

      it('types "@" into the chat box for "Mention", then emits it', () => {
        const startMention = jest.fn().mockResolvedValue(undefined);
        (component as any).chatBoxElement = { startMention };
        const mention = component.chatBoxMenuItems.find(item => item.id === 'mention');
        pick(mention);
        expect(startMention).toHaveBeenCalledTimes(1);
        expect(emit).toHaveBeenCalledWith({ item: mention, parent: null });
      });

      it('only emits "File", for the app to handle', () => {
        const file = component.chatBoxMenuItems.find(item => item.id === 'file');
        pick(file);
        expect(emit).toHaveBeenCalledWith({ item: file, parent: null });
        expect(agent()).toBeNull();
        expect(chips()).toEqual([]);
      });

      describe('chatBoxAgentId', () => {
        beforeEach(() => {
          component.isChatBoxVisible = true;
          (component as any).isEngineReady = true;
          component.resolvedTerms = { 'chatBox.menu.agent.pink': 'Pink', 'chatBox.menu.agent.green': 'Green' };
        });

        it('starts with a default agent selected, which joins the board as when it is picked', async () => {
          component.chatBoxAgentId = 'pink';
          component.onChatBoxAgentIdChange();
          expect(agent()).toMatchObject({ id: 'upmade-chat-box-agent-pink', agentId: 'upmade-chat-box-agent-pink', color: '#FF6AB5' });
          expect((component as any).getChatBoxAgents().map((entry: any) => entry.id)).toEqual(['upmade-chat-box-agent-pink']);
          await Promise.resolve();
          await Promise.resolve();
          expect(mockEngine.addAgent).toHaveBeenCalledWith(expect.objectContaining({ id: 'upmade-chat-box-agent-pink', color: '#FF6AB5' }));

          // The user lets go of it: it stays so, also when the locale changes.
          (component as any).clearChatBoxAgentChip();
          component.resolvedTerms = { ...component.resolvedTerms };
          component.onResolvedTermsChange();
          expect(agent()).toBeNull();

          // When the chat box shows again, the same agent is selected instead of adding "Pink 2".
          (component as any).setChatBoxElement({ value: '' });
          await Promise.resolve();
          expect(agent().id).toBe('upmade-chat-box-agent-pink');
          expect((component as any).getChatBoxAgents()).toHaveLength(1);
        });

        it('waits for the engine and the terms of the locale, and names the agent in it', () => {
          (component as any).isEngineReady = false;
          component.resolvedTerms = {};
          component.chatBoxAgentId = 'green';
          component.onChatBoxAgentIdChange();
          expect(agent()).toBeNull();

          (component as any).isEngineReady = true;
          component.onIsEngineReady(true);
          expect(agent()).toBeNull();

          component.resolvedTerms = { 'chatBox.menu.agent.green': 'Grün' };
          component.onResolvedTermsChange();
          expect(agent()).toMatchObject({ id: 'upmade-chat-box-agent-green', label: 'Grün' });
        });

        it('selects an agent on the board by its ID, and ignores unknown IDs', () => {
          component.agentPresences = [{ id: 'planner', name: 'Planner', color: '#123456' } as any];
          component.chatBoxAgentId = 'nobody';
          component.onChatBoxAgentIdChange();
          expect(agent()).toBeNull();

          component.chatBoxAgentId = 'planner';
          component.onChatBoxAgentIdChange();
          expect(agent()).toMatchObject({ id: 'planner', label: 'Planner', color: '#123456' });
        });
      });

      it('lets go of the agent with its remove button among the agents, without chatReferenceRemove', () => {
        const remove = jest.fn();
        (component as any).chatReferenceRemove = { emit: remove };
        const appChips = setAppChips([{ id: 'page', label: 'Page' }]);
        pickAgent('pink');

        (component as any).handleChatBoxAgentRemove({ id: agent().id, label: agent().label });

        expect(agent()).toBeNull();
        expect(remove).not.toHaveBeenCalled();
        expect(chips()).toBe(appChips);
        component.handleChatChipRemove({ detail: appChips[0], stopPropagation: jest.fn() } as any);
        expect(remove).toHaveBeenCalledWith(appChips[0]);
      });
    });

    it('makes the chat box the home of agents while it shows', async () => {
      const chatBox = document.createElement('div');
      (component as any).setChatBoxElement(chatBox);
      await Promise.resolve();
      expect((component as any).chatBoxElement).toBe(chatBox);

      (component as any).setChatBoxElement(undefined);
      await Promise.resolve();
      expect((component as any).chatBoxElement).toBeUndefined();
    });

    it('re-emits agentsChange from the engine without letting it bubble', () => {
      component.agentsChange = { emit: jest.fn() } as any;
      const detail = { agents: [] };
      const event = { detail, stopPropagation: jest.fn() } as any;

      component.handleAgentsChange(event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(component.agentsChange.emit).toHaveBeenCalledWith(detail);
    });
  });

  describe('chatBoxAgentItems, the agents property and chatBoxAgentId', () => {
    const PREFIX = 'upmade-chat-box-agent-';
    const flush = () => new Promise(resolve => setTimeout(resolve, 0));
    /** An agent on the board, as the engine reports it; a collaborator's with `isRemote`. */
    const presence = (id: string, name: string, color: string, isRemote = false) => ({ id, kind: 'agent', name, displayName: name, color, isRemote }) as any;
    const agentsChange = (agents: any[]) => component.handleAgentsChange({ detail: { agents }, stopPropagation: jest.fn() } as any);
    const offered = () => (component as any).getChatAgentMentionItems();
    const shown = () => (component as any).getChatBoxAgents();
    const agentChip = () => (component as any).getChatBoxAgentChip();
    const pick = (item: any) => (component as any).handleAgentMentionItemSelect({ item, parent: null });
    const designer = { id: 'designer', label: 'Designer', color: '#123456', shape: 'pill' as const };
    const writer = { id: 'writer', label: 'Writer', color: '#654321' };

    beforeEach(() => {
      (component as any).agentsChange = { emit: jest.fn() };
      Object.defineProperty(component, 'chatBoxAgentChipChange', { value: { emit: jest.fn() }, configurable: true });
      component.resolvedTerms = { 'chatBox.menu.agent.pink': 'Rosa', 'chatBox.menu.agent.green': 'Grün', 'chatBox.menu.agent.yellow': 'Gelb' };
    });

    describe('chatBoxAgentItems', () => {
      it('defaults to a copy of the frozen pink, green and yellow items, as the deprecated constants describe them', () => {
        expect(Object.isFrozen(UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS)).toBe(true);
        expect(UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS.every(item => Object.isFrozen(item))).toBe(true);
        expect(component.chatBoxAgentItems).toEqual(UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS);
        expect(component.chatBoxAgentItems).not.toBe(UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS);
        expect(UPMADE_DEFAULT_CHAT_BOX_AGENT_ITEMS.map(item => [item.id, item.label, item.color, item.shape])).toEqual(
          UPMADE_CHAT_BOX_MENU_AGENT_ITEMS.map(item => [item.id, item.label, item.value, UPMADE_CHAT_BOX_AGENT_SHAPES[item.id]]),
        );
        expect(offered()).toEqual([
          { id: `${PREFIX}pink`, label: 'Rosa', mentionLabel: 'Rosa', icon: 'bot', color: '#FF6AB5', shape: 'squircle' },
          { id: `${PREFIX}green`, label: 'Grün', mentionLabel: 'Grün', icon: 'bot', color: '#4ADE80', shape: 'circle' },
          { id: `${PREFIX}yellow`, label: 'Gelb', mentionLabel: 'Gelb', icon: 'bot', color: '#FFD60A', shape: 'triangle' },
        ]);
      });

      it('offers a custom list instead of the defaults, in "Add agent" and the @ menu', () => {
        component.chatBoxAgentItems = [designer, writer];
        expect(offered()).toEqual([
          { id: `${PREFIX}designer`, label: 'Designer', mentionLabel: 'Designer', icon: 'bot', color: '#123456', shape: 'pill' },
          // No shape: a squircle.
          { id: `${PREFIX}writer`, label: 'Writer', mentionLabel: 'Writer', icon: 'bot', color: '#654321', shape: 'squircle' },
        ]);
      });

      it('names agents by a term of the locale, plain text as written, and an editor term by its id before the terms are there', () => {
        component.resolvedTerms = { 'chatBox.menu.agent.green': 'Grün', 'my.app.designer': 'Gestalter' } as any;
        component.chatBoxAgentItems = [
          { id: 'helper', label: 'chatBox.menu.agent.green', color: '#4ADE80' },
          { id: 'designer', label: 'my.app.designer', color: '#123456' },
          { id: 'writer', label: 'Writer of texts', color: '#654321' },
          { id: 'sun', label: 'chatBox.menu.agent.yellow', color: '#FFD60A' },
        ];
        expect(offered().map((item: any) => item.label)).toEqual(['Grün', 'Gestalter', 'Writer of texts', 'sun']);
      });

      it('numbers a new agent while its name and ID are taken: "Designer 2" with the ID "-2"', () => {
        component.chatBoxAgentItems = [designer];
        component.agentPresences = [presence(`${PREFIX}designer`, 'Designer', '#123456')];
        const [item] = offered();
        expect([item.id, item.label, item.mentionLabel]).toEqual([`${PREFIX}designer-2`, 'Designer', 'Designer 2']);

        pick(item);
        expect(agentChip()).toMatchObject({ id: `${PREFIX}designer-2`, label: 'Designer 2', color: '#123456' });
        expect(offered()[0].mentionLabel).toBe('Designer 3');
      });

      it('offers nothing with [] (the chat box then hides "Add agent"); agents on the board can still be mentioned', () => {
        component.chatBoxAgentItems = [];
        component.isChatBoxAddAgentVisible = true;
        agentsChange([presence('planner', 'Planner', '#123456')]);
        expect(offered()).toEqual([]);
        expect((component as any).getChatMentionItems().map((item: any) => item.label)).toEqual(['Planner']);
        expect(shown().map((agent: any) => agent.id)).toEqual(['planner']);
      });

      it('keeps the first of items with the same id, with one warning', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
          component.chatBoxAgentItems = [designer, { ...designer, label: 'Other' }, writer, { ...writer, color: '#000000' }, { ...designer, label: 'Third' }];
          expect(offered().map((item: any) => [item.label, item.color])).toEqual([['Designer', '#123456'], ['Writer', '#654321']]);
          // Read again, e.g. when the agents change: no new warning for the same array.
          component.agentPresences = [presence('planner', 'Planner', '#123456')];
          offered();
          shown();
          (component as any).getChatMentionItems();
          // A new array with the same repeated ids, e.g. an inline array on every render: no new warning either.
          component.chatBoxAgentItems = [designer, { ...designer, label: 'Other' }, writer, { ...writer, color: '#000000' }];
          offered();
          expect(warn).toHaveBeenCalledTimes(1);
          expect(warn.mock.calls[0][0]).toMatch(/^\[UpmadeEditor\]/);
        } finally {
          warn.mockRestore();
        }
      });

      it('refreshes the picker for a new array at once, but keeps its items for the same array', () => {
        const items = offered();
        expect(offered()).toBe(items);
        component.chatBoxAgentItems = [designer];
        component.onChatBoxAgentItemsChange();
        const designers = offered();
        expect(designers).not.toBe(items);
        expect(designers.map((item: any) => item.label)).toEqual(['Designer']);
        // A change inside the array is not seen; a new array is.
        component.chatBoxAgentItems.push(writer);
        expect(offered()).toBe(designers);
        component.chatBoxAgentItems = [...component.chatBoxAgentItems];
        expect(offered().map((item: any) => item.label)).toEqual(['Designer', 'Writer']);
      });

      it('keeps the name, colour and face of agents picked or on the board when the list changes', async () => {
        component.chatBoxAgentItems = [designer];
        pick(offered()[0]);
        await flush();
        expect(shown()).toEqual([{ id: `${PREFIX}designer`, label: 'Designer', color: '#123456', shape: 'pill' }]);

        // The list changes while it waits to join the board, then it joins.
        component.chatBoxAgentItems = [writer];
        expect(shown()).toEqual([{ id: `${PREFIX}designer`, label: 'Designer', color: '#123456', shape: 'pill' }]);
        expect(agentChip()).toMatchObject({ id: `${PREFIX}designer`, label: 'Designer', color: '#123456' });
        agentsChange([presence(`${PREFIX}designer`, 'Designer', '#123456')]);
        expect(shown()).toEqual([{ id: `${PREFIX}designer`, label: 'Designer', color: '#123456', shape: 'pill' }]);
        expect((component as any).getChatMentionItems()[0]).toMatchObject({ label: 'Designer', color: '#123456', shape: 'pill' });

        component.chatBoxAgentItems = [];
        expect(shown()[0].shape).toBe('pill');
        expect(agentChip()).toMatchObject({ id: `${PREFIX}designer`, label: 'Designer', color: '#123456' });
      });

      it('keeps the face an agent was picked with when two items share a colour', async () => {
        component.chatBoxAgentItems = [
          { id: 'round', label: 'Round', color: '#123456', shape: 'circle' },
          { id: 'pointy', label: 'Pointy', color: '#123456', shape: 'triangle' },
        ];
        pick(offered()[1]);
        await flush();
        const [added] = mockEngine.addAgent.mock.calls[0];
        expect(added.cursorIcon).toBe(agentFaceMarkup('triangle', '#123456'));

        agentsChange([presence(`${PREFIX}pointy`, 'Pointy', '#123456')]);
        expect(shown()[0].shape).toBe('triangle');
        expect((component as any).getChatMentionItems()[0].shape).toBe('triangle');
      });

      it('gives agents it did not pick the face of the item with the longest matching ID, else of the item in their colour, else none', () => {
        component.chatBoxAgentItems = [
          { id: 'design', label: 'Design', color: '#111111', shape: 'circle' },
          { id: 'designer', label: 'Designer', color: '#222222', shape: 'bullet' },
          { id: 'writer', label: 'Writer', color: '#333333' },
        ];
        agentsChange([
          presence(`${PREFIX}designer-2`, 'Designer 2', '#999999'),
          presence('by-colour', 'By colour', '#111111'),
          presence('plain', 'Plain', '#abcdef'),
          presence(`${PREFIX}writer`, 'Writer', '#333333'),
        ]);
        expect(shown().map((agent: any) => [agent.id, agent.shape])).toEqual([
          [`${PREFIX}designer-2`, 'bullet'],
          ['by-colour', 'circle'],
          ['plain', undefined],
          [`${PREFIX}writer`, 'squircle'],
        ]);
      });

      it.each(['rebeccapurple', 'rgb(10, 20, 30)', 'hsl(200 50% 40%)'])('draws the face of an agent in %s without falling back to pink', async color => {
        component.chatBoxAgentItems = [{ id: 'odd', label: 'Odd', color, shape: 'circle' }];
        pick(offered()[0]);
        await flush();
        const [added] = mockEngine.addAgent.mock.calls[0];
        expect(added.color).toBe(color);
        expect(added.cursorIcon).toContain(`fill="${color}"`);
        expect(added.cursorIcon).not.toContain('#FF6AB5');
        expect(agentFaceMarkup('circle', color)).toContain(`fill="${color}"`);
      });

      it('draws hex colours as before', () => {
        expect(agentFaceMarkup('squircle', '#4ADE80')).toContain('fill="#4ADE80"');
        expect(agentFaceMarkup('squircle', '#4ADE80')).not.toContain('#FF6AB5');
      });
    });

    describe('the agents property', () => {
      let board: Map<string, any>;
      const helper = { id: 'helper', name: 'Helper', color: '#123456' } as any;
      const planner = { id: 'planner', name: 'Planner', color: '#654321' } as any;
      const reviewer = { id: 'reviewer', name: 'Reviewer', color: '#abcdef' } as any;
      const setAgents = (agents: any[] | undefined) => {
        component.agents = agents;
        component.onAgentsChange();
      };
      const added = () => mockEngine.addAgent.mock.calls.map(([agent]: any) => agent.id);
      const removed = () => mockEngine.removeAgent.mock.calls.map(([id]: any) => id);

      beforeEach(() => {
        board = new Map();
        mockEngine.getAgent.mockImplementation(async (id: string) => board.get(id) ?? null);
        mockEngine.addAgent.mockImplementation(async (agent: any) => {
          board.set(agent.id, agent);
          return agent;
        });
        mockEngine.removeAgent.mockImplementation(async (agent: any) => board.delete(typeof agent === 'string' ? agent : agent.id));
      });

      it('waits for the engine, then adds the agents that are not on the board', async () => {
        board.set('planner', planner);
        setAgents([helper, planner]);
        await flush();
        expect(mockEngine.addAgent).not.toHaveBeenCalled();

        (component as any).isEngineReady = true;
        component.onIsEngineReady(true);
        await flush();
        expect(added()).toEqual(['helper']);
        expect(mockEngine.addAgent).toHaveBeenCalledWith(helper);
        expect([...board.keys()]).toEqual(['planner', 'helper']);
      });

      it('removes only the agents it added when a new array leaves them out, as removeAgent() does', async () => {
        (component as any).isEngineReady = true;
        board.set('planner', planner);
        setAgents([helper, planner, reviewer]);
        await flush();
        expect(added()).toEqual(['helper', 'reviewer']);

        setAgents([reviewer]);
        await flush();
        // The flight home: no options.
        expect(mockEngine.removeAgent.mock.calls).toEqual([['helper']]);
        expect([...board.keys()].sort()).toEqual(['planner', 'reviewer']);

        setAgents(undefined);
        await flush();
        expect(removed()).toEqual(['helper', 'reviewer']);
        expect([...board.keys()]).toEqual(['planner']);
      });

      it('never removes agents added with addAgent() or picked by the user', async () => {
        (component as any).isEngineReady = true;
        component.chatBoxAgentItems = [designer];
        await component.addAgent(planner);
        pick(offered()[0]);
        await flush();
        const picked = board.get(`${PREFIX}designer`);
        expect(picked).toBeTruthy();

        setAgents([planner, picked, helper]);
        await flush();
        expect(added()).toEqual(['planner', `${PREFIX}designer`, 'helper']);

        setAgents([]);
        await flush();
        expect(removed()).toEqual(['helper']);
        expect([...board.keys()].sort()).toEqual(['planner', `${PREFIX}designer`].sort());

        // Also not when addAgent() comes after the array dropped an agent it put there.
        setAgents([helper]);
        await flush();
        await component.addAgent(reviewer);
        setAgents([]);
        await flush();
        expect(board.has('reviewer')).toBe(true);
      });

      // An agent the property added that left the board otherwise is no longer the property's: one of the same ID that
      // the app put back with addAgent() is never removed by it.
      it('does not remove an agent put back with addAgent() after the one the property added left the board', async () => {
        (component as any).isEngineReady = true;
        setAgents([helper]);
        await flush();
        // The engine reports it on the board.
        agentsChange([presence('helper', 'Helper', '#123456')]);
        // The user removes it, e.g. with the "X" on its cursor; the engine reports it gone.
        board.delete('helper');
        agentsChange([]);
        // The app puts it back itself.
        await component.addAgent(helper);
        agentsChange([presence('helper', 'Helper', '#123456')]);

        setAgents([]);
        await flush();
        expect(removed()).toEqual([]);
        expect(board.has('helper')).toBe(true);
      });

      it('still removes an agent it added that the engine had not reported yet when another change came', async () => {
        (component as any).isEngineReady = true;
        setAgents([helper]);
        await flush();
        // A change reported before helper's presence: helper was never among the presences, so it stays the property's.
        agentsChange([]);
        setAgents([]);
        await flush();
        expect(removed()).toEqual(['helper']);
      });

      it('applies one array at a time, and the latest that came in meanwhile after it', async () => {
        (component as any).isEngineReady = true;
        let release!: () => void;
        const gate = new Promise<void>(resolve => (release = resolve));
        let running = 0;
        let mostRunning = 0;
        mockEngine.addAgent.mockImplementation(async (agent: any) => {
          running++;
          mostRunning = Math.max(mostRunning, running);
          if (agent.id === 'helper') await gate;
          board.set(agent.id, agent);
          running--;
          return agent;
        });

        setAgents([helper]);
        await flush();
        setAgents([planner]);
        setAgents([reviewer]);
        await flush();
        expect(added()).toEqual(['helper']);

        release();
        await flush();
        await flush();
        expect(mostRunning).toBe(1);
        // [planner] was replaced before it ran: only the latest array is applied.
        expect(added()).toEqual(['helper', 'reviewer']);
        expect(removed()).toEqual(['helper']);
        expect([...board.keys()]).toEqual(['reviewer']);
      });

      it('logs a failed add or remove and goes on with the others', async () => {
        (component as any).isEngineReady = true;
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        try {
          mockEngine.addAgent.mockRejectedValueOnce(new Error('nope'));
          setAgents([helper, planner]);
          await flush();
          expect(board.has('planner')).toBe(true);
          expect(error).toHaveBeenCalledTimes(1);
          expect(error.mock.calls[0][0]).toMatch(/^\[UpmadeEditor\]/);

          mockEngine.removeAgent.mockRejectedValueOnce(new Error('nope'));
          setAgents([]);
          await flush();
          expect(error).toHaveBeenCalledTimes(2);
          expect(error.mock.calls[1][0]).toMatch(/^\[UpmadeEditor\]/);
        } finally {
          error.mockRestore();
        }
      });

      it('leaves agentsChange as it is: it reports the presences, collaborators\' agents too', () => {
        const detail = { agents: [presence('helper', 'Helper', '#123456'), presence('theirs', 'Theirs', '#000000', true)] };
        component.handleAgentsChange({ detail, stopPropagation: jest.fn() } as any);
        expect((component as any).agentsChange.emit).toHaveBeenCalledWith(detail);
        expect(component.agentPresences).toBe(detail.agents);
      });
    });

    describe('chatBoxAgentId', () => {
      const setChatBoxAgentId = (id: string | undefined) => {
        component.chatBoxAgentId = id;
        component.onChatBoxAgentIdChange();
      };

      beforeEach(() => {
        component.isChatBoxVisible = true;
        (component as any).isEngineReady = true;
      });

      it('adds a new agent of an item of chatBoxAgentItems, with its name, colour and face', async () => {
        component.chatBoxAgentItems = [designer];
        setChatBoxAgentId('designer');
        expect(agentChip()).toMatchObject({ id: `${PREFIX}designer`, label: 'Designer', color: '#123456' });
        expect(shown()).toEqual([{ id: `${PREFIX}designer`, label: 'Designer', color: '#123456', shape: 'pill' }]);
        await flush();
        const [added] = mockEngine.addAgent.mock.calls[0];
        expect([added.id, added.name, added.color]).toEqual([`${PREFIX}designer`, 'Designer', '#123456']);
        expect(added.cursorIcon).toBe(agentFaceMarkup('pill', '#123456'));
      });

      it('selects an agent on the board by its ID', () => {
        component.chatBoxAgentItems = [designer];
        agentsChange([presence('planner', 'Planner', '#123456')]);
        setChatBoxAgentId('planner');
        expect(agentChip()).toMatchObject({ id: 'planner', label: 'Planner' });
        expect(mockEngine.addAgent).not.toHaveBeenCalled();
      });

      it('waits for an item id until chatBoxAgentItems has it', () => {
        setChatBoxAgentId('designer');
        expect(agentChip()).toBeNull();
        component.chatBoxAgentItems = [designer];
        component.onChatBoxAgentItemsChange();
        expect(agentChip()).toMatchObject({ id: `${PREFIX}designer`, label: 'Designer' });
      });

      it('selects an agent of the agents property set before it is on the board, once it joins, and only once', async () => {
        (component as any).isEngineReady = false;
        const board = new Map<string, any>();
        mockEngine.getAgent.mockImplementation(async (id: string) => board.get(id) ?? null);
        mockEngine.addAgent.mockImplementation(async (agent: any) => {
          board.set(agent.id, agent);
          return agent;
        });
        const helper = { id: 'helper', name: 'Helper', color: '#123456' } as any;

        component.agents = [helper];
        component.onAgentsChange();
        setChatBoxAgentId('helper');
        expect(agentChip()).toBeNull();

        (component as any).isEngineReady = true;
        component.onIsEngineReady(true);
        await flush();
        expect(mockEngine.addAgent).toHaveBeenCalledWith(helper);
        // Not on the board until the engine reports it.
        expect(agentChip()).toBeNull();

        agentsChange([presence('helper', 'Helper', '#123456')]);
        expect(agentChip()).toMatchObject({ id: 'helper', agentId: 'helper', label: 'Helper', color: '#123456' });

        // The user lets go of it: it stays so when the agents, the list or the agents property change.
        (component as any).clearChatBoxAgentChip();
        agentsChange([presence('helper', 'Helper', '#123456'), presence('planner', 'Planner', '#654321')]);
        component.chatBoxAgentItems = [designer];
        component.onChatBoxAgentItemsChange();
        component.agents = [helper];
        component.onAgentsChange();
        await flush();
        expect(agentChip()).toBeNull();
        expect(mockEngine.addAgent).toHaveBeenCalledTimes(1);

        // A new value is applied again.
        setChatBoxAgentId('planner');
        expect(agentChip()).toMatchObject({ id: 'planner' });
      });

      it('waits for a collaborator\'s agent, which is not this editor\'s to select', () => {
        agentsChange([presence('theirs', 'Theirs', '#000000', true)]);
        setChatBoxAgentId('theirs');
        expect(agentChip()).toBeNull();
      });
    });
  });

  describe('Component Initialization', () => {
    it('should be created correctly', () => {
      expect(component).toBeTruthy();
    });

    it('should emit logout when the current user dialog requests it', () => {
      component.logout = { emit: jest.fn() } as any;

      (component as unknown as { handleCurrentUserLogout: () => void }).handleCurrentUserLogout();

      expect(component.logout.emit).toHaveBeenCalledTimes(1);
    });
  });

  describe('Chat Box', () => {
    const createObject = (id: string, props: Record<string, unknown> = {}) =>
      Object.assign(Object.create(UpmadeBaseObject.prototype), { id, __class__: 'UpmadeShape', ...props }) as UpmadeBaseObject;

    const selectObjects = (objects: UpmadeBaseObject[]) => {
      (component as any).objectsSelectionChange = { emit: jest.fn() };
      component.handleObjectsSelectionChange({ detail: objects, stopPropagation: jest.fn() } as any);
    };

    const pickElement = (objectId: string, selector: string, shiftKey = false) => {
      (component as any).objectElementPick = { emit: jest.fn() };
      const element = { selector, tagName: 'button', upmadeId: selector.slice(1), classList: [] };
      component.handleObjectElementPick({ detail: { objectId, element, shiftKey, ctrlKey: false, altKey: false, metaKey: false }, stopPropagation: jest.fn() } as any);
    };

    let chipsChange: jest.Mock;
    let chipRemove: jest.Mock;
    let selectionReferencedChange: jest.Mock;

    /** Sets `chatContext` and `isSelectionReferenced` as the editor starts with them. */
    const startWith = (chatContext: any, isSelectionReferenced = false) => {
      (component as any).hasAppliedChatContext = false;
      component.chatContext = chatContext;
      component.isSelectionReferenced = isSelectionReferenced;
      (component as any).applyChatContext();
    };

    /** Sets `isSelectionReferenced` from outside, as a binding does, and runs its watcher. */
    const referenceSelection = (isSelectionReferenced: boolean) => {
      component.isSelectionReferenced = isSelectionReferenced;
      component.onIsSelectionReferencedChange();
    };

    beforeEach(() => {
      chipsChange = jest.fn();
      chipRemove = jest.fn(() => ({ defaultPrevented: false }));
      selectionReferencedChange = jest.fn();
      (component as any).chatReferencesChange = { emit: chipsChange };
      (component as any).chatReferenceRemove = { emit: chipRemove };
      (component as any).isSelectionReferencedChange = { emit: selectionReferencedChange };
      // Selected objects are referenced, as most of these tests need.
      startWith(undefined, true);
    });

    describe('chatBoxValue', () => {
      /** Lets the editor take a chat box element, as its ref does when the chat box renders. */
      const showChatBox = async (element: any) => {
        (component as any).setChatBoxElement(element);
        await Promise.resolve();
      };

      it('puts its text in the chat box when the chat box appears', async () => {
        component.chatBoxValue = 'Please add a rectangle';
        const chatBox: any = { value: '' };
        await showChatBox(chatBox);
        expect(chatBox.value).toBe('Please add a rectangle');
      });

      it('replaces the text when it changes, and leaves it alone when unset', async () => {
        const chatBox: any = { value: 'typed by the user' };
        await showChatBox(chatBox);
        expect(chatBox.value).toBe('typed by the user');

        component.chatBoxValue = 'A suggestion';
        component.onChatBoxValueChange();
        expect(chatBox.value).toBe('A suggestion');

        component.chatBoxValue = '';
        component.onChatBoxValueChange();
        expect(chatBox.value).toBe('');
      });

      it('does nothing while the chat box is hidden', () => {
        component.chatBoxValue = 'A suggestion';
        expect(() => component.onChatBoxValueChange()).not.toThrow();
      });

      it('does not put the text back when the same chat box renders again', async () => {
        component.chatBoxValue = 'A suggestion';
        const chatBox: any = { value: '' };
        await showChatBox(chatBox);
        chatBox.value = '';
        await showChatBox(chatBox);
        expect(chatBox.value).toBe('');
      });
    });

    describe('"Objects" in the "+" menu', () => {
      const shownSelectionItem = () => (component as any).getRenderedChatBoxMenuItems().find((item: any) => item.id === 'selection');
      const pickSelectionItem = () => (component as any).handleChatBoxMenuItemSelect({ item: shownSelectionItem(), parent: null });
      let menuSelect: jest.Mock;

      beforeEach(() => {
        menuSelect = jest.fn();
        (component as any).chatBoxMenuItemSelect = { emit: menuSelect };
        startWith(undefined);
      });

      it('starts off: selected objects get no chips, and the item shows unchecked', () => {
        selectObjects([createObject('a')]);

        expect(component.chatChips).toEqual([]);
        expect(shownSelectionItem()).toEqual({ ...UPMADE_CHAT_BOX_MENU_SELECTION_ITEM, isChecked: false });
        // The configured items stay as they are.
        expect(component.chatBoxMenuItems).toContain(UPMADE_CHAT_BOX_MENU_SELECTION_ITEM);
      });

      it('turns chips for the selected objects on and off when picked, and emits the configured item', () => {
        selectObjects([createObject('a'), createObject('b')]);

        pickSelectionItem();
        expect(component.chatChips.map(chip => [chip.id, chip.source])).toEqual([
          ['a', 'selection'],
          ['b', 'selection'],
        ]);
        expect(shownSelectionItem().isChecked).toBe(true);
        expect(component.isSelectionReferenced).toBe(true);
        expect(selectionReferencedChange).toHaveBeenLastCalledWith(true);
        expect(menuSelect).toHaveBeenCalledWith({ item: UPMADE_CHAT_BOX_MENU_SELECTION_ITEM, parent: null });

        pickSelectionItem();
        expect(component.chatChips).toEqual([]);
        expect(shownSelectionItem().isChecked).toBe(false);
        expect(component.isSelectionReferenced).toBe(false);
        expect(selectionReferencedChange).toHaveBeenLastCalledWith(false);
        expect(menuSelect).toHaveBeenCalledTimes(2);
      });

      it('keeps the app\'s chips while it switches', () => {
        selectObjects([createObject('a')]);
        (component as any).chatChipsState.addObjects([createObject('m')], 'api');

        pickSelectionItem();
        pickSelectionItem();

        expect(component.chatChips.map(chip => [chip.id, chip.source])).toEqual([['m', 'api']]);
      });

      it('follows isSelectionReferenced set from outside, also after the user switched it', () => {
        referenceSelection(true);
        selectObjects([createObject('a')]);
        expect(component.chatChips.map(chip => chip.id)).toEqual(['a']);
        expect(shownSelectionItem().isChecked).toBe(true);

        // The user turns it off; setting it on again from outside turns it back on.
        pickSelectionItem();
        expect(component.chatChips).toEqual([]);
        referenceSelection(true);
        expect(component.chatChips.map(chip => chip.id)).toEqual(['a']);
        expect(shownSelectionItem().isChecked).toBe(true);

        referenceSelection(false);
        expect(component.chatChips).toEqual([]);
        // Set from outside, it emits no change event: only the user's switch does.
        expect(selectionReferencedChange).toHaveBeenCalledTimes(1);
      });

      it('applies isSelectionReferenced set after componentWillLoad without its watcher, as Angular does, before the next render', () => {
        // Angular sets inputs after componentWillLoad but before Stencil runs @Watch handlers, so only a render follows.
        selectObjects([createObject('a')]);
        component.isSelectionReferenced = true;
        component.componentWillRender();

        expect(component.chatChips.map(chip => chip.id)).toEqual(['a']);
        expect(shownSelectionItem().isChecked).toBe(true);
      });

      it('keeps what the user picked when a new chatContext is set', () => {
        referenceSelection(true);
        selectObjects([createObject('a')]);
        pickSelectionItem();

        component.chatContext = { agentMentions: true };
        component.onChatContextChange();
        component.componentWillRender();
        expect(component.chatChips).toEqual([]);
        expect(component.isSelectionReferenced).toBe(false);
      });
    });

    it('shows a chip with the title and type icon for every selected object', () => {
      selectObjects([createObject('a', { name: 'Page' }), createObject('b')]);

      expect(component.chatChips).toEqual([
        { id: 'a', label: 'Page', detail: undefined, icon: 'shapes', objectId: 'a', selector: undefined, source: 'selection' },
        { id: 'b', label: 'Shape', detail: undefined, icon: 'shapes', objectId: 'b', selector: undefined, source: 'selection' },
      ]);
      expect(chipsChange).toHaveBeenCalledTimes(1);
      expect(chipsChange.mock.calls[0][0].added).toHaveLength(2);
    });

    it('leaves out objects that objectConfig.isReferenceable rejects', () => {
      component.objectConfig = { isReferenceable: object => object.id === 'a' };
      selectObjects([createObject('a'), createObject('b')]);

      expect(component.chatChips.map(chip => chip.id)).toEqual(['a']);
    });

    it('applies chatContext.chip and lets it leave objects out', () => {
      component.chatContext = { chip: ({ object, title }) => (object.id === 'b' ? null : { label: `${title}!`, icon: 'cursor' }) };
      component.onChatContextChange();
      selectObjects([createObject('a'), createObject('b')]);

      expect(component.chatChips).toEqual([expect.objectContaining({ id: 'a', label: 'Shape!', icon: 'cursor' })]);
    });

    it('replaces the object chip with element chips for picks in a selected object', () => {
      selectObjects([createObject('a', { name: 'Page' })]);
      pickElement('a', '#play');
      pickElement('a', '#next', true);

      expect(component.chatChips.map(chip => [chip.label, chip.detail, chip.selector, chip.source])).toEqual([
        ['Page', 'play', '#play', 'element'],
        ['Page', 'next', '#next', 'element'],
      ]);
    });

    it('removes a closed chip and re-emits the removal once, stopping the chat box event', () => {
      selectObjects([createObject('a')]);
      const event = { detail: component.chatChips[0], stopPropagation: jest.fn() } as any;

      component.handleChatChipRemove(event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(chipRemove).toHaveBeenCalledTimes(1);
      expect(chipRemove).toHaveBeenCalledWith(event.detail);
      expect(component.chatChips).toEqual([]);
    });

    it('keeps a closed chip when a chatReferenceRemove listener prevents it', () => {
      chipRemove.mockReturnValue({ defaultPrevented: true });
      selectObjects([createObject('a')]);

      component.handleChatChipRemove({ detail: component.chatChips[0], stopPropagation: jest.fn() } as any);

      expect(component.chatChips).toHaveLength(1);
    });

    it('drops the chips of deleted objects', () => {
      selectObjects([createObject('a'), createObject('b')]);
      (component as any).objectsRemoved = { emit: jest.fn() };

      component.handleObjectsRemoved({ detail: { objects: [createObject('a')] }, stopPropagation: jest.fn() } as any);

      expect(component.chatChips.map(chip => chip.id)).toEqual(['b']);
    });

    it('adds, removes and clears references through its methods', async () => {
      mockEngine.getObjectById.mockImplementation((id: string) => Promise.resolve(id === 'c' ? createObject('c') : null));
      selectObjects([createObject('a')]);

      await component.addChatReferences(['c', 'missing', { id: 'note', label: 'Note' }]);
      expect((await component.getChatReferences()).map(chip => [chip.id, chip.source])).toEqual([
        ['a', 'selection'],
        ['c', 'api'],
        ['note', 'api'],
      ]);

      await component.removeChatReferences(['c']);
      expect(component.chatChips.map(chip => chip.id)).toEqual(['a', 'note']);

      await component.clearChatReferences();
      expect(component.chatChips).toEqual([]);
    });

    it('adds references for objects passed as instances, looked up by ID', async () => {
      const current = createObject('c', { name: 'Current' });
      mockEngine.getObjectById.mockImplementation((id: string) => Promise.resolve(id === 'c' ? current : null));

      await component.addChatReferences([createObject('c', { name: 'Stale' }), createObject('gone')]);

      expect(component.chatChips.map(chip => [chip.id, chip.label, chip.source])).toEqual([['c', 'Current', 'api']]);
    });

    it('replaces only the added references with setChatReferences', async () => {
      mockEngine.getObjectById.mockImplementation((id: string) => Promise.resolve(createObject(id)));
      selectObjects([createObject('a')]);
      (component as any).chatChipsState.addObjects([createObject('m')], 'mention');
      await component.addChatReferences(['c', { id: 'note', label: 'Note' }]);

      await component.setChatReferences(['d']);
      expect(component.chatChips.map(chip => [chip.id, chip.source])).toEqual([
        ['a', 'selection'],
        ['m', 'mention'],
        ['d', 'api'],
      ]);

      await component.setChatReferences([]);
      expect(component.chatChips.map(chip => chip.id)).toEqual(['a', 'm']);
    });

    describe('mentions', () => {
      const flush = async () => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
      };
      const PINK = 'upmade-chat-box-agent-pink';
      const GREEN = 'upmade-chat-box-agent-green';
      /** An agent picked in the chat box's `@` menu, as `agentMentionItemSelect` reports it. */
      const pickAgent = (item: { id: string; label: string; mentionLabel?: string; color?: string }, parent: { id: string; label: string } | null = null) =>
        (component as any).handleAgentMentionItemSelect({ item, parent });
      const pink = { id: 'upmade-chat-box-agent-pink', label: 'Rosa', color: '#FF6AB5' };
      const green = { id: 'upmade-chat-box-agent-green', label: 'Grün', color: '#4ADE80' };
      const agentChip = () => (component as any).getChatBoxAgentChip();
      /** An agent on the board, as the engine reports it; a collaborator's with `isRemote`. */
      const presence = (id: string, name: string, color: string, isRemote = false) => ({ id, kind: 'agent', name, displayName: name, color, isRemote }) as any;
      let chatBox: { setFocus: jest.Mock };
      let agentChipChange: jest.Mock;

      beforeEach(() => {
        chatBox = { setFocus: jest.fn().mockResolvedValue(undefined) };
        (component as any).chatBoxElement = chatBox;
        agentChipChange = jest.fn();
        Object.defineProperty(component, 'chatBoxAgentChipChange', { value: { emit: agentChipChange }, configurable: true });
        component.resolvedTerms = { 'chatBox.menu.agent.pink': 'Rosa', 'chatBox.menu.agent.green': 'Grün', 'chatBox.menu.agent.yellow': 'Gelb' };
      });

      describe('what is on the board, in the @ menu', () => {
        const openMention = async (objects: UpmadeBaseObject[]) => {
          mockEngine.findObjects.mockResolvedValue(objects);
          await (component as any).handleChatMentionQueryChange('');
        };
        const mentionItems = () => (component as any).getChatMentionItems();
        const pickMention = (label: string) => {
          const item = mentionItems().find((entry: any) => entry.label === label);
          (component as any).handleChatMentionItemSelect({ item, parent: null });
        };

        it("offers this editor's agents, then the objects, read when the menu opens", async () => {
          component.agentPresences = [presence(PINK, 'Rosa', '#FF6AB5'), presence('theirs', 'Theirs', '#123456', true)];
          expect(mentionItems().map((item: any) => item.label)).toEqual(['Rosa']);

          await openMention([createObject('page', { name: 'Page' })]);

          expect(mockEngine.findObjects).toHaveBeenCalledTimes(1);
          expect(mentionItems().map((item: any) => [item.label, item.icon])).toEqual([
            ['Rosa', 'bot'],
            ['Page', expect.anything()],
          ]);
          expect(mentionItems()[0]).toMatchObject({ color: '#FF6AB5', shape: 'squircle' });
          // Not read again while it stays open.
          await (component as any).handleChatMentionQueryChange('pa');
          expect(mockEngine.findObjects).toHaveBeenCalledTimes(1);
        });

        it('leaves the addressed agent alone for a mentioned agent, and adds a mention chip for an object', async () => {
          component.isChatBoxVisible = true;
          component.agentPresences = [presence(PINK, 'Rosa', '#FF6AB5')];
          await openMention([createObject('page', { name: 'Page' })]);

          pickMention('Rosa');
          expect(agentChip()).toBeNull();
          expect((component as any).chatChipsState.chips).toEqual([]);

          pickMention('Page');
          expect((component as any).chatChipsState.chips).toEqual([expect.objectContaining({ id: 'page', label: 'Page', source: 'mention' })]);
        });

        it('brings back the chip of an object whose mention is pasted back in, looked up by its ID, and none once it is gone', async () => {
          const page = createObject('page', { name: 'Page' });
          mockEngine.getObjectById.mockImplementation(async (id: string) => (id === 'page' ? page : null));
          // The `@` menu is closed: it lists no objects.
          await (component as any).handleChatMentionItemSelect({ item: { id: 'object:gone', label: 'Gone' }, parent: null });
          expect((component as any).chatChipsState.chips).toEqual([]);

          await (component as any).handleChatMentionItemSelect({ item: { id: 'object:page', label: 'Page' }, parent: null });
          expect(mockEngine.getObjectById).toHaveBeenCalledWith('page');
          expect((component as any).chatChipsState.chips).toEqual([expect.objectContaining({ id: 'page', source: 'mention' })]);
        });

        it('offers nothing with mentions off', async () => {
          component.agentPresences = [presence(PINK, 'Rosa', '#FF6AB5')];
          await openMention([createObject('page', { name: 'Page' })]);
          component.chatContext = { agentMentions: false };
          expect(mentionItems()).toEqual([]);
        });
      });

      it('offers every default agent, named and coloured like its chip', () => {
        expect((component as any).getChatAgentMentionItems()).toEqual([
          { id: PINK, label: 'Rosa', mentionLabel: 'Rosa', icon: 'bot', color: '#FF6AB5', shape: 'squircle' },
          { id: GREEN, label: 'Grün', mentionLabel: 'Grün', icon: 'bot', color: '#4ADE80', shape: 'circle' },
          { id: 'upmade-chat-box-agent-yellow', label: 'Gelb', mentionLabel: 'Gelb', icon: 'bot', color: '#FFD60A', shape: 'triangle' },
        ]);
      });

      it('offers each default agent as a new one, numbered while its name is taken, and not the agents on the board', () => {
        // A collaborator's agent's name is taken too.
        component.agentPresences = [presence(PINK, 'Rosa', '#FF6AB5'), presence('planner', 'Planner', '#123456'), presence('theirs', 'Grün', '#4ADE80', true)];

        const items = (component as any).getChatAgentMentionItems();

        expect(items.map((item: any) => [item.id, item.label, item.mentionLabel])).toEqual([
          [`${PINK}-2`, 'Rosa', 'Rosa 2'],
          [GREEN, 'Grün', 'Grün 2'],
          ['upmade-chat-box-agent-yellow', 'Gelb', 'Gelb'],
        ]);
        // The same items until the agents or the locale change, so an open menu keeps its highlight.
        expect((component as any).getChatAgentMentionItems()).toBe(items);

        // The next free counter, also when an earlier agent left a gap.
        component.agentPresences = [presence(PINK, 'Rosa', '#FF6AB5'), presence(`${PINK}-2`, 'Rosa 2', '#FF6AB5'), presence(`${PINK}-4`, 'Rosa 4', '#FF6AB5')];
        const [pink] = (component as any).getChatAgentMentionItems();
        expect([pink.id, pink.mentionLabel]).toEqual([`${PINK}-3`, 'Rosa 3']);
      });

      it('keeps every agent picked in the menu above the chat box until it joins the board, numbering them apart', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        const items = () => (component as any).getChatAgentMentionItems();
        pickAgent(items()[0]);
        // The waiting Pink takes its name: the next one is numbered.
        expect([items()[0].id, items()[0].mentionLabel]).toEqual([`${PINK}-2`, 'Rosa 2']);
        pickAgent(items()[0]);
        pickAgent(items()[1]);

        expect((component as any).getChatBoxAgents().map((agent: any) => agent.label)).toEqual(['Rosa', 'Rosa 2', 'Grün']);
        expect(agentChip().label).toBe('Grün');
        expect(mockEngine.addAgent).not.toHaveBeenCalled();

        // Rosa 2 joins the board: it keeps its place; the others still wait.
        component.handleAgentsChange({ detail: { agents: [presence(`${PINK}-2`, 'Rosa 2', '#FF6AB5')] }, stopPropagation: jest.fn() } as any);
        expect((component as any).getChatBoxAgents().map((agent: any) => agent.label)).toEqual(['Rosa', 'Rosa 2', 'Grün']);
        expect((component as any).pendingChatBoxAgents.map((agent: any) => agent.label)).toEqual(['Rosa', 'Grün']);
        // Then Grün and Rosa, in another order than they were picked: the order stays as it was picked.
        component.handleAgentsChange({
          detail: { agents: [presence(GREEN, 'Grün', '#4ADE80'), presence(PINK, 'Rosa', '#FF6AB5'), presence(`${PINK}-2`, 'Rosa 2', '#FF6AB5')] },
          stopPropagation: jest.fn(),
        } as any);
        expect((component as any).getChatBoxAgents().map((agent: any) => agent.label)).toEqual(['Rosa', 'Rosa 2', 'Grün']);
        // An agent that left the board goes; one that comes onto the board otherwise goes last.
        component.handleAgentsChange({ detail: { agents: [presence('planner', 'Planner', '#123456'), presence(GREEN, 'Grün', '#4ADE80'), presence(PINK, 'Rosa', '#FF6AB5')] }, stopPropagation: jest.fn() } as any);
        expect((component as any).getChatBoxAgents().map((agent: any) => agent.label)).toEqual(['Rosa', 'Grün', 'Planner']);
      });

      it('drops a waiting agent from the chat box when it is removed there, leaving the board alone', () => {
        const items = () => (component as any).getChatAgentMentionItems();
        pickAgent(items()[0]);
        pickAgent(items()[1]);

        (component as any).handleChatBoxAgentRemove({ id: PINK, label: 'Rosa' });

        expect((component as any).getChatBoxAgents().map((agent: any) => agent.label)).toEqual(['Grün']);
        expect(agentChip().label).toBe('Grün');
        expect(mockEngine.removeAgent).not.toHaveBeenCalled();
      });

      it('offers nothing while chatContext.agentMentions is false', () => {
        component.chatContext = { agentMentions: false };
        expect((component as any).getChatAgentMentionItems()).toEqual([]);
      });

      it('adds a new agent picked in the menu to the board at once, with its numbered name', async () => {
        component.agentPresences = [presence(GREEN, 'Grün', '#4ADE80')];
        const greenTwo = (component as any).getChatAgentMentionItems()[1];
        expect([greenTwo.id, greenTwo.mentionLabel]).toEqual([`${GREEN}-2`, 'Grün 2']);

        // Picked: its chip shows at once, and it joins the board without a prompt.
        pickAgent(greenTwo);
        expect(agentChip()).toEqual({ id: `${GREEN}-2`, agentId: `${GREEN}-2`, label: 'Grün 2', icon: 'bot', color: '#4ADE80' });
        await flush();

        expect(mockEngine.getAgent).toHaveBeenCalledWith(`${GREEN}-2`);
        expect(mockEngine.addAgent).toHaveBeenCalledTimes(1);
        const [agent] = mockEngine.addAgent.mock.calls[0];
        expect([agent.id, agent.name, agent.color]).toEqual([`${GREEN}-2`, 'Grün 2', '#4ADE80']);
        // Its cursor label shows its face (the green circle, with hands and no cheeks) in place of the dot.
        expect(agent.cursorIcon).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
        expect(agent.cursorIcon).toContain('A19 19 0 0 1');
        expect(agent.cursorIcon).toContain('fill="#4ADE80"');
        expect(agent.cursorIcon).not.toContain('<ellipse');
      });

      it('addresses a new agent picked in the menu with its numbered name', () => {
        pickAgent({ id: `${PINK}-2`, label: 'Rosa', mentionLabel: 'Rosa 2', color: '#FF6AB5' });

        expect(agentChip()).toEqual({ id: `${PINK}-2`, agentId: `${PINK}-2`, label: 'Rosa 2', icon: 'bot', color: '#FF6AB5' });
        expect(agentChipChange).toHaveBeenCalledTimes(1);
        expect(agentChipChange).toHaveBeenCalledWith(agentChip());
      });

      it('addresses an agent on the board picked in the menu', () => {
        pickAgent({ id: 'planner', label: 'Planner', color: '#123456' });

        expect(agentChip()).toEqual({ id: 'planner', agentId: 'planner', label: 'Planner', icon: 'bot', color: '#123456' });
      });

      it('switches to the agent picked last, and stays on the same one when it is picked again', () => {
        pickAgent(pink);
        pickAgent(green);
        expect(agentChip().id).toBe(GREEN);
        pickAgent(green);
        expect(agentChipChange).toHaveBeenCalledTimes(2);
      });

      it('lets go of an agent not on the board yet when it is removed from the chat box, leaving the board alone', () => {
        pickAgent(pink);

        (component as any).handleChatBoxAgentRemove({ id: PINK, label: 'Rosa' });

        expect(agentChip()).toBeNull();
        expect(agentChipChange).toHaveBeenLastCalledWith(null);
        expect(mockEngine.removeAgent).not.toHaveBeenCalled();
      });

      it('removes an agent from the board with its remove button above the chat box, as the "X" on its cursor does', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        component.handleAgentsChange({ detail: { agents: [presence('planner', 'Planner', '#123456'), presence('helper', 'Helper', '#654321')] }, stopPropagation: jest.fn() } as any);
        pickAgent({ id: 'planner', label: 'Planner', color: '#123456' });

        // Another agent than the addressed one: the addressed one stays.
        (component as any).handleChatBoxAgentRemove({ id: 'helper', label: 'Helper' });
        expect(mockEngine.removeAgent).toHaveBeenLastCalledWith('helper');
        expect(agentChip().id).toBe('planner');

        (component as any).handleChatBoxAgentRemove({ id: 'planner', label: 'Planner' });
        expect(mockEngine.removeAgent).toHaveBeenLastCalledWith('planner');
      });

      it('selects the next agent above the chat box when the selected one is removed, or the one before it when it was the last', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        const items = () => (component as any).getChatAgentMentionItems();
        const shown = () => (component as any).getChatBoxAgents().map((agent: any) => agent.label);
        const remove = (label: string) => {
          const agent = (component as any).getChatBoxAgents().find((candidate: any) => candidate.label === label);
          (component as any).handleChatBoxAgentRemove(agent);
        };
        pickAgent(items()[0]);
        pickAgent(items()[1]);
        pickAgent(items()[2]);
        expect(shown()).toEqual(['Rosa', 'Grün', 'Gelb']);

        // The selected agent goes: the one after it takes over, or the one before it when it was the last.
        (component as any).handleChatBoxAgentSelect((component as any).getChatBoxAgents()[1]);
        remove('Grün');
        expect(agentChip().label).toBe('Gelb');
        remove('Gelb');
        expect(agentChip().label).toBe('Rosa');
        remove('Rosa');
        expect(agentChip()).toBeNull();
      });

      it('selects the next agent when the selected one leaves the board otherwise, e.g. with the "X" on its cursor', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        const agentsChange = (agents: any[]) => component.handleAgentsChange({ detail: { agents }, stopPropagation: jest.fn() } as any);
        const planner = presence('planner', 'Planner', '#123456');
        const helper = presence('helper', 'Helper', '#654321');
        agentsChange([planner, helper]);
        pickAgent({ id: 'planner', label: 'Planner', color: '#123456' });

        agentsChange([helper]);

        expect(agentChip()).toEqual({ id: 'helper', agentId: 'helper', label: 'Helper', icon: 'bot', color: '#654321' });
      });

      it('shows this editor\'s agents above the chat box, then an agent picked that has not joined yet', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        const agentsChange = (agents: any[]) => component.handleAgentsChange({ detail: { agents }, stopPropagation: jest.fn() } as any);
        agentsChange([presence('planner', 'Planner', '#123456'), presence('theirs', 'Theirs', '#000000', true)]);
        expect((component as any).getChatBoxAgents()).toEqual([{ id: 'planner', label: 'Planner', color: '#123456' }]);

        pickAgent({ id: `${PINK}-2`, label: 'Rosa', mentionLabel: 'Rosa 2', color: '#FF6AB5' });
        expect((component as any).getChatBoxAgents().map((agent: any) => [agent.id, agent.label])).toEqual([
          ['planner', 'Planner'],
          [`${PINK}-2`, 'Rosa 2'],
        ]);
        // Once it joins, it shows once, in its place.
        agentsChange([presence('planner', 'Planner', '#123456'), presence(`${PINK}-2`, 'Rosa 2', '#FF6AB5')]);
        expect((component as any).getChatBoxAgents().map((agent: any) => agent.id)).toEqual(['planner', `${PINK}-2`]);
      });

      it('addresses an agent clicked above the chat box, and lets go of it when it is clicked again or with Backspace', () => {
        component.agentPresences = [presence('planner', 'Planner', '#123456'), presence('helper', 'Helper', '#654321')];
        const select = (agent: any) => (component as any).handleChatBoxAgentSelect(agent);

        select({ id: 'planner', label: 'Planner', color: '#123456' });
        expect(agentChip()).toEqual({ id: 'planner', agentId: 'planner', label: 'Planner', icon: 'bot', color: '#123456' });
        select({ id: 'helper', label: 'Helper', color: '#654321' });
        expect(agentChip().id).toBe('helper');
        select({ id: 'helper', label: 'Helper', color: '#654321' });
        expect(agentChip()).toBeNull();

        select({ id: 'planner', label: 'Planner', color: '#123456' });
        select(null);
        expect(agentChip()).toBeNull();
        expect(mockEngine.removeAgent).not.toHaveBeenCalled();
      });

      it('keeps the picked agent addressed after sending', () => {
        (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
        pickAgent(pink);

        (component as any).handleChatSubmit('Hello');

        expect(agentChip().id).toBe(PINK);
        expect(agentChipChange).toHaveBeenCalledTimes(1);
      });

      it('lets go of an addressed agent once it leaves the board, but keeps one that has not joined yet', () => {
        (component as any).agentsChange = { emit: jest.fn() };
        const agentsChange = (agents: any[]) => component.handleAgentsChange({ detail: { agents }, stopPropagation: jest.fn() } as any);
        pickAgent(pink);
        agentsChange([presence('planner', 'Planner', '#123456')]);
        expect(agentChip().id).toBe(PINK);

        agentsChange([presence(PINK, 'Rosa', '#FF6AB5')]);
        expect(agentChip().id).toBe(PINK);
        agentsChange([]);
        expect(agentChip()).toBeNull();
        expect(agentChipChange).toHaveBeenLastCalledWith(null);
      });

      it('selects an agent above the chat box and focuses the input when the label of its cursor is clicked', () => {
        (component as any).cursorLabelClick = { emit: jest.fn() };
        (component as any).cursorLabelAction = { emit: jest.fn() };
        component.isChatBoxVisible = true;
        component.agentPresences = [presence('planner', 'Planner', '#123456')];

        // A button on the label, e.g. its "X", selects nothing.
        component.handleCursorLabelAction({ detail: { actionId: 'remove', cursorKind: 'agent', agentId: 'planner' }, stopPropagation: jest.fn() } as any);
        expect(agentChip()).toBeNull();

        const click = { detail: { cursorKind: 'agent', agentId: 'planner' }, stopPropagation: jest.fn() } as any;
        component.handleCursorLabelClick(click);
        expect(agentChip()).toEqual({ id: 'planner', agentId: 'planner', label: 'Planner', icon: 'bot', color: '#123456' });
        expect((chatBox as any).setFocus).toHaveBeenCalled();
        expect(click.stopPropagation).toHaveBeenCalled();
        expect((component as any).cursorLabelClick.emit).toHaveBeenCalledWith(click.detail);
      });

      it('adds its agents with only the "X" that removes them on their cursor', async () => {
        (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
        pickAgent(pink);

        (component as any).handleChatSubmit('Hello');
        await flush();

        const [agent] = mockEngine.addAgent.mock.calls[0];
        expect(agent.cursorActions.map((action: any) => action.id)).toEqual(['remove']);
      });

      it('drops the app\'s own chips of objects that are not on the new board', async () => {
        const objects = { old: createObject('old', { workspaceId: 'w1' }), here: createObject('here', { workspaceId: 'w2' }) };
        mockEngine.getObjectById.mockImplementation(async (id: string) => objects[id as keyof typeof objects] ?? null);
        setAppChips([
          { id: 'custom-old', label: 'Old', objectId: 'old' },
          { id: 'custom-here', label: 'Here', objectId: 'here' },
          { id: 'custom-gone', label: 'Gone', objectId: 'gone' },
          { id: 'note', label: 'No object' },
        ]);

        component.onActiveWorkspaceChange({ id: 'w2' } as any, { id: 'w1' } as any);
        await flush();

        expect(component.chatChips.map(chip => chip.id)).toEqual(['custom-here', 'note']);
      });

      it('drops the selection chips of the previous board when the workspace changes', () => {
        selectObjects([createObject('s', { name: 'Old selection', workspaceId: 'w1' }), createObject('n', { workspaceId: 'w2' })]);

        component.onActiveWorkspaceChange({ id: 'w2' } as any, { id: 'w1' } as any);

        expect(component.chatChips.map(chip => chip.id)).toEqual(['n']);
      });
    });

    describe('with a chat session', () => {
      const createSession = () => {
        const listeners = new Map<string, Set<(payload?: any) => void>>();
        const emit = (event: string, payload?: any) => listeners.get(event)?.forEach(listener => listener(payload));
        const idleWaiters: (() => void)[] = [];
        const session: any = {
          [Symbol.for('upmade.chatSession')]: true,
          running: false,
          agentSessions: [],
          send: jest.fn(() => {
            session.running = true;
            emit('change');
            return Promise.resolve({ status: 'completed' });
          }),
          stop: jest.fn(),
          on: jest.fn((event: string, listener: (payload?: any) => void) => {
            if (!listeners.has(event)) listeners.set(event, new Set());
            listeners.get(event).add(listener);
            return () => listeners.get(event).delete(listener);
          }),
          emit,
          finish: () => {
            session.running = false;
            emit('change');
            idleWaiters.splice(0).forEach(resolve => resolve());
          },
          whenIdle: () => (session.running ? new Promise<void>(resolve => idleWaiters.push(resolve)) : Promise.resolve()),
          /** Listeners of `'change'`, or of every event with `'all'`. */
          listenerCount: (event = 'change') =>
            event === 'all' ? Array.from(listeners.values()).reduce((sum, set) => sum + set.size, 0) : (listeners.get(event)?.size ?? 0),
        };
        return session;
      };

      it('sends the prompt with the chips, tracks running and stops the session', () => {
        const session = createSession();
        selectObjects([createObject('obj-1', { name: 'Page' })]);
        const chips = component.chatChips;
        component.chatSession = session;
        component.onChatSessionChange();
        (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
        (component as any).chatStop = { emit: jest.fn() };

        (component as any).handleChatSubmit('Make it red');
        expect(session.send).toHaveBeenCalledWith({ text: 'Make it red', chips });
        expect(component.isChatSessionRunning).toBe(true);

        (component as any).handleChatStop();
        expect((component as any).chatStop.emit).toHaveBeenCalled();
        expect(session.stop).toHaveBeenCalled();

        session.finish();
        expect(component.isChatSessionRunning).toBe(false);
      });

      it('picks up a session set while @Watch handlers are not active yet, before the next render', () => {
        const session = createSession();
        component.componentWillLoad();
        // Set without the watcher, as Angular does while the element loads.
        component.chatSession = session;
        component.componentWillRender();
        expect(session.listenerCount()).toBe(1);
        component.componentWillRender();
        expect(session.listenerCount()).toBe(1);
        expect(session.on).toHaveBeenCalledTimes(2); // 'change' and 'agent-session'
      });

      it('lets a chatSubmit listener opt out with preventDefault', () => {
        const session = createSession();
        component.chatSession = session;
        component.onChatSessionChange();
        (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: true })) };

        (component as any).handleChatSubmit('Mine');
        expect(session.send).not.toHaveBeenCalled();
      });

      it('keeps the chips after a prompt by default, and clears the sources in clearOnSubmit', async () => {
        const session = createSession();
        component.chatSession = session;
        component.onChatSessionChange();
        (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
        selectObjects([createObject('a')]);
        (component as any).chatChipsState.addObjects([createObject('m')], 'api');
        expect(component.chatChips.map(chip => chip.id)).toEqual(['a', 'm']);

        (component as any).handleChatSubmit('Go');
        expect(session.send.mock.calls[0][0].chips.map((chip: { id: string }) => chip.id)).toEqual(['a', 'm']);
        expect(component.chatChips.map(chip => chip.id)).toEqual(['a', 'm']);

        component.chatContext = { clearOnSubmit: ['api'] };
        (component as any).handleChatSubmit('Again');
        expect(component.chatChips.map(chip => chip.id)).toEqual(['a']);
      });

      describe('that replaces one still running a prompt', () => {
        let first: any;
        let second: any;
        const settle = () => new Promise(resolve => setTimeout(resolve));

        beforeEach(() => {
          first = createSession();
          second = createSession();
          (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
          (component as any).chatStop = { emit: jest.fn() };
          component.chatSession = first;
          component.onChatSessionChange();
          (component as any).handleChatSubmit('One');
          component.chatSession = second;
          component.onChatSessionChange();
        });

        it('holds the next prompt until the old one is done, and shows it as running', async () => {
          (component as any).handleChatSubmit('Two');
          expect(second.send).not.toHaveBeenCalled();
          expect((component as any).isChatBoxBusy()).toBe(true);

          first.finish();
          await settle();
          expect(second.send).toHaveBeenCalledTimes(1);
          expect(second.send).toHaveBeenCalledWith(expect.objectContaining({ text: 'Two' }));
          second.finish();
          expect((component as any).isChatBoxBusy()).toBe(false);
        });

        it('drops the waiting prompt when the user stops it', async () => {
          (component as any).handleChatSubmit('Two');
          (component as any).handleChatStop();
          expect((component as any).isChatBoxBusy()).toBe(false);
          first.finish();
          await settle();
          expect(second.send).not.toHaveBeenCalled();
        });

        it('sends the newest prompt when an earlier waiting one was stopped', async () => {
          (component as any).handleChatSubmit('Two');
          (component as any).handleChatStop();
          (component as any).handleChatSubmit('Three');
          first.finish();
          await settle();
          expect(second.send).toHaveBeenCalledTimes(1);
          expect(second.send).toHaveBeenCalledWith(expect.objectContaining({ text: 'Three' }));
        });

        it('sends the waiting prompt to the session bound by then, when it is replaced again', async () => {
          (component as any).handleChatSubmit('Two');
          const third = createSession();
          component.chatSession = third;
          component.onChatSessionChange();
          expect((component as any).isChatBoxBusy()).toBe(true);

          first.finish();
          await settle();
          expect(second.send).not.toHaveBeenCalled();
          expect(third.send).toHaveBeenCalledTimes(1);
          expect(third.send).toHaveBeenCalledWith(expect.objectContaining({ text: 'Two' }));
        });

        describe('with both working as the same agent', () => {
          beforeEach(() => {
            first.agent = second.agent = { id: 'pink' };
          });

          it.each([
            ['addressed', { id: 'pink', name: 'Pink' }],
            ['not addressed', null],
          ])('shows the waiting prompt as running and stops it, the agent %s', async (_name, chatBoxAgent) => {
            (component as any).chatBoxAgent = chatBoxAgent;
            (component as any).sendToChatSession(second, 'Two', []);
            expect(second.send).not.toHaveBeenCalled();
            expect((component as any).isChatBoxBusy()).toBe(true);

            (component as any).handleChatStop();
            expect((component as any).isChatBoxBusy()).toBe(false);
            first.finish();
            await settle();
            expect(second.send).not.toHaveBeenCalled();
          });
        });

        it('forgets the old one once it is done', async () => {
          first.finish();
          await settle();
          // Bound to another editor by now, say.
          first.running = true;
          (component as any).handleChatSubmit('Two');
          expect(second.send).toHaveBeenCalledTimes(1);
        });

        it('sends right away once the old one is done', () => {
          first.finish();
          (component as any).handleChatSubmit('Two');
          expect(second.send).toHaveBeenCalledTimes(1);
        });

        it('sends right away when the new session works as an agent', () => {
          second.agent = { id: 'pink' };
          (component as any).handleChatSubmit('Two');
          expect(second.send).toHaveBeenCalledTimes(1);
        });
      });

      it('subscribes once per session and unsubscribes on swap and disconnect', () => {
        const first = createSession();
        component.chatSession = first;
        component.onChatSessionChange();
        expect(mockEngine.chatSession).toBe(first);
        component.onChatSessionChange();
        expect(first.on).toHaveBeenCalledTimes(2); // 'change' and 'agent-session'

        const second = createSession();
        component.chatSession = second;
        component.onChatSessionChange();
        // The engine has it before the next render, so a prompt sent right away finds it bound.
        expect(mockEngine.chatSession).toBe(second);
        expect(first.listenerCount('all')).toBe(0);
        expect(second.listenerCount()).toBe(1);
        expect(second.listenerCount('agent-session')).toBe(1);

        component.disconnectedCallback();
        expect(second.listenerCount('all')).toBe(0);
      });

      describe('and the agent chip', () => {
        const flush = async () => {
          for (let i = 0; i < 5; i++) await Promise.resolve();
        };
        /** A default agent picked in the chat box (the agents row's picker or the `@` menu), by its colour. */
        const pickDefaultAgent = (color: string) => {
          const item = (component as any).getChatAgentMentionItems().find((entry: any) => entry.id.startsWith(`upmade-chat-box-agent-${color}`));
          (component as any).handleAgentMentionItemSelect({ item, parent: null });
        };
        let session: any;
        let agentSession: any;
        const appChips = [{ id: 'a', label: 'Page', objectId: 'obj-1' }];
        const sentChips = appChips.map(chip => ({ ...chip, source: 'api' }));

        beforeEach(async () => {
          session = createSession();
          agentSession = createSession();
          agentSession.agent = { id: 'upmade-chat-box-agent-pink' };
          session.forAgent = jest.fn(() => {
            if (!session.agentSessions.includes(agentSession)) {
              session.agentSessions = [agentSession];
              session.emit('agent-session', agentSession);
            }
            return agentSession;
          });
          setAppChips(appChips);
          component.chatSession = session;
          component.onChatSessionChange();
          (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: false })) };
          (component as any).chatStop = { emit: jest.fn() };
          (component as any).chatBoxMenuItemSelect = { emit: jest.fn() };
          (component as any).chatBoxAgentChipChange = { emit: jest.fn() };
          component.resolvedTerms = { 'chatBox.menu.agent.pink': 'Rosa' };
          pickDefaultAgent('pink');
          // Picked, the agent joins the board at once; the tests below count what sending does.
          await flush();
          mockEngine.addAgent.mockClear();
          mockEngine.getAgent.mockClear();
        });

        it('adds the missing agent, then runs the prompt as it with only the app chips', async () => {
          (component as any).handleChatSubmit('Draw a cat');
          await flush();

          expect((component as any).chatSubmit.emit).toHaveBeenCalledWith('Draw a cat');
          expect(mockEngine.getAgent).toHaveBeenCalledWith('upmade-chat-box-agent-pink');
          const [agent] = mockEngine.addAgent.mock.calls[0];
          expect([agent.id, agent.name, agent.color]).toEqual(['upmade-chat-box-agent-pink', 'Rosa', '#FF6AB5']);
          expect(session.forAgent).toHaveBeenCalledWith(agent);
          expect(agentSession.send).toHaveBeenCalledWith({ text: 'Draw a cat', chips: sentChips });
          expect(session.send).not.toHaveBeenCalled();
          expect(mockEngine.addAgent.mock.invocationCallOrder[0]).toBeLessThan(agentSession.send.mock.invocationCallOrder[0]);
        });

        it('keeps the agent addressed after a prompt, so a follow-up goes to it too', async () => {
          (component as any).chatBoxAgentChipChange.emit.mockClear();

          (component as any).handleChatSubmit('Draw a cat');
          await flush();
          expect(agentSession.send).toHaveBeenCalledWith({ text: 'Draw a cat', chips: sentChips });
          expect((component as any).getChatBoxAgentChip()?.id).toBe('upmade-chat-box-agent-pink');
          expect((component as any).chatBoxAgentChipChange.emit).not.toHaveBeenCalled();

          (component as any).handleChatSubmit('And a dog');
          await flush();
          expect(agentSession.send).toHaveBeenCalledWith({ text: 'And a dog', chips: sentChips });
          expect(session.send).not.toHaveBeenCalled();
        });

        it('keeps the agent chip when a listener prevents the prompt', async () => {
          (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: true })) };
          (component as any).chatBoxAgentChipChange.emit.mockClear();
          (component as any).handleChatSubmit('Draw a cat');
          await flush();
          expect((component as any).getChatBoxAgentChip()?.id).toBe('upmade-chat-box-agent-pink');
          expect((component as any).chatBoxAgentChipChange.emit).not.toHaveBeenCalled();
          expect(mockEngine.addAgent).not.toHaveBeenCalled();
        });

        it('reuses an agent that is on the board, adding it again so that one on its way home stays', async () => {
          const onBoard = { id: 'upmade-chat-box-agent-pink' };
          mockEngine.getAgent.mockResolvedValueOnce(onBoard);
          (component as any).handleChatSubmit('Again');
          await flush();
          expect(mockEngine.addAgent).toHaveBeenCalledTimes(1);
          expect(mockEngine.addAgent).toHaveBeenCalledWith(onBoard);
          expect(session.forAgent).toHaveBeenCalledWith(onBoard);
          expect(agentSession.send).toHaveBeenCalled();
        });

        it('follows the agent session next to the main session: running state and stop', async () => {
          (component as any).handleChatSubmit('Draw');
          await flush();
          expect(component.isChatSessionRunning).toBe(true);
          expect(session.listenerCount()).toBe(1);
          expect(agentSession.listenerCount()).toBe(1);
          // Rendering keeps the subscriptions.
          component.componentWillRender();
          expect(session.listenerCount()).toBe(1);
          expect(agentSession.listenerCount()).toBe(1);

          // Stop stops the addressed agent only; the bound session's own prompt would keep running.
          (component as any).handleChatStop();
          expect((component as any).chatStop.emit).toHaveBeenCalled();
          expect(agentSession.stop).toHaveBeenCalled();
          expect(session.stop).not.toHaveBeenCalled();
          agentSession.finish();
          expect(component.isChatSessionRunning).toBe(false);

          (component as any).chatBoxAgent = null;
          (component as any).handleChatSubmit('Plain');
          expect(session.send).toHaveBeenCalledWith({ text: 'Plain', chips: sentChips });
          expect(component.isChatSessionRunning).toBe(true);
        });

        it('still shows and stops runs of the main session after a prompt went to the agent session', async () => {
          (component as any).handleChatSubmit('Draw');
          await flush();
          agentSession.finish();
          expect(component.isChatSessionRunning).toBe(false);

          // The app runs the main session itself; without an agent addressed, the chat box shows and stops it.
          session.send({ text: 'From the app' });
          expect(component.isChatSessionRunning).toBe(true);
          (component as any).chatBoxAgent = null;
          expect((component as any).isChatBoxBusy()).toBe(true);
          (component as any).handleChatStop();
          expect(session.stop).toHaveBeenCalled();
          session.finish();
          expect(component.isChatSessionRunning).toBe(false);
        });

        it('stops following a replaced agent session', async () => {
          (component as any).handleChatSubmit('Draw');
          await flush();
          const replacement = createSession();
          session.agentSessions = [replacement];
          session.emit('agent-session', replacement);
          expect(agentSession.listenerCount()).toBe(0);
          expect(replacement.listenerCount()).toBe(1);
          expect(component.isChatSessionRunning).toBe(false);
        });

        it('emits chatBoxAgentChipChange when the agent chip is picked, replaced and removed', () => {
          const change = (component as any).chatBoxAgentChipChange.emit;
          expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ agentId: 'upmade-chat-box-agent-pink', label: 'Rosa' }));
          expect(change).toHaveBeenCalledTimes(1);
          pickDefaultAgent('green');
          expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ agentId: 'upmade-chat-box-agent-green' }));
          // Removing Green selects Pink, the agent before it; removing Pink then leaves none.
          (component as any).handleChatBoxAgentRemove({ id: 'upmade-chat-box-agent-green', label: 'Green' });
          expect(change).toHaveBeenLastCalledWith(expect.objectContaining({ agentId: 'upmade-chat-box-agent-pink' }));
          (component as any).handleChatBoxAgentRemove({ id: 'upmade-chat-box-agent-pink', label: 'Rosa' });
          expect(change).toHaveBeenLastCalledWith(null);
          expect(change).toHaveBeenCalledTimes(4);
        });

        describe('with two agents working at once', () => {
          let greenSession: any;

          beforeEach(() => {
            greenSession = createSession();
            greenSession.agent = { id: 'upmade-chat-box-agent-green' };
            session.forAgent = jest.fn((agent: any) => {
              const target = agent.id === 'upmade-chat-box-agent-green' ? greenSession : agentSession;
              if (!session.agentSessions.includes(target)) {
                session.agentSessions = [...session.agentSessions, target];
                session.emit('agent-session', target);
              }
              return target;
            });
          });

          const pickGreen = () => pickDefaultAgent('green');

          it('counts an agent as working from the send on, also while it joins the board', async () => {
            (component as any).handleChatSubmit('Draw a cat');
            // Not on the board yet, its session not running yet: still working, so the chat box takes no second prompt.
            expect(component.runningChatAgentIds).toEqual(['upmade-chat-box-agent-pink']);
            expect((component as any).isChatBoxBusy()).toBe(true);
            await flush();
            expect(component.runningChatAgentIds).toEqual(['upmade-chat-box-agent-pink']);
            agentSession.finish();
            expect(component.runningChatAgentIds).toEqual([]);
            expect((component as any).isChatBoxBusy()).toBe(false);
          });

          it('takes a prompt for another agent while one works, and runs both at once', async () => {
            (component as any).handleChatSubmit('Draw a cat');
            await flush();
            pickGreen();
            expect((component as any).isChatBoxBusy()).toBe(false);

            (component as any).handleChatSubmit('Draw a dog');
            await flush();

            expect(agentSession.send).toHaveBeenCalledWith({ text: 'Draw a cat', chips: sentChips });
            expect(greenSession.send).toHaveBeenCalledWith({ text: 'Draw a dog', chips: sentChips });
            expect([...component.runningChatAgentIds].sort()).toEqual(['upmade-chat-box-agent-green', 'upmade-chat-box-agent-pink']);
            expect((component as any).isChatBoxBusy()).toBe(true);
          });

          it('stops only the addressed agent, and shows the busy state of whichever agent is selected', async () => {
            (component as any).handleChatSubmit('Draw a cat');
            await flush();
            pickGreen();
            (component as any).handleChatSubmit('Draw a dog');
            await flush();

            (component as any).handleChatStop();
            expect(greenSession.stop).toHaveBeenCalled();
            expect(agentSession.stop).not.toHaveBeenCalled();
            greenSession.finish();
            expect((component as any).isChatBoxBusy()).toBe(false);

            // Back to Pink, still working: the chat box shows its run.
            (component as any).handleChatBoxAgentSelect({ id: 'upmade-chat-box-agent-pink', label: 'Rosa', color: '#FF6AB5' });
            expect((component as any).isChatBoxBusy()).toBe(true);
          });
        });

        it('drops the agent session when the chat session changes', async () => {
          (component as any).handleChatSubmit('Draw');
          await flush();
          const next = createSession();
          component.chatSession = next;
          component.onChatSessionChange();
          expect(agentSession.listenerCount()).toBe(0);
          expect(session.listenerCount('all')).toBe(0);
          expect(next.listenerCount()).toBe(1);
          expect(component.isChatSessionRunning).toBe(false);
          (component as any).chatBoxAgent = null;
          (component as any).handleChatStop();
          expect(next.stop).toHaveBeenCalled();
          expect(agentSession.stop).not.toHaveBeenCalled();
        });

        it('only adds the agent without a chat session', async () => {
          component.chatSession = null;
          component.onChatSessionChange();
          (component as any).handleChatSubmit('Hi');
          await flush();
          expect(mockEngine.addAgent).toHaveBeenCalledTimes(1);
          expect(session.forAgent).not.toHaveBeenCalled();
        });

        it('does nothing when a chatSubmit listener calls preventDefault', async () => {
          (component as any).chatSubmit = { emit: jest.fn(() => ({ defaultPrevented: true })) };
          (component as any).handleChatSubmit('Mine');
          await flush();
          expect(mockEngine.getAgent).not.toHaveBeenCalled();
          expect(mockEngine.addAgent).not.toHaveBeenCalled();
          expect(agentSession.send).not.toHaveBeenCalled();
        });

        it('logs and sends nothing when adding the agent fails', async () => {
          const error = jest.spyOn(console, 'error').mockImplementation(() => {});
          mockEngine.addAgent.mockRejectedValueOnce(new Error('nope'));
          (component as any).handleChatSubmit('Hi');
          await flush();
          expect(error).toHaveBeenCalled();
          expect(session.forAgent).not.toHaveBeenCalled();
          expect(agentSession.send).not.toHaveBeenCalled();
          error.mockRestore();
        });
      });
    });
  });

  describe('Object Titlebar', () => {
    it('re-emits titlebar actions once, stopping the engine event', () => {
      const emit = jest.fn();
      (component as any).objectTitlebarAction = { emit };
      const detail = { elementId: 'play', section: 'left', objectId: 'a', objectType: 'UpmadeShape', workspaceId: 'w', anchorRect: {} };
      const event = { detail, stopPropagation: jest.fn() } as any;

      component.handleObjectTitlebarAction(event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(detail);
    });

    it('re-emits object element hovers, clicks and picks, stopping the engine events', () => {
      const element = { selector: '#run', tagName: 'button', classList: [], attributes: {}, rect: { x: 0, y: 0, width: 1, height: 1 } };
      const modifiers = { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
      const cases = [
        { field: 'objectElementHover', handler: 'handleObjectElementHover', detail: { objectId: 'a', element, isPicking: true } },
        { field: 'objectElementClick', handler: 'handleObjectElementClick', detail: { objectId: 'a', element, ...modifiers } },
        { field: 'objectElementPick', handler: 'handleObjectElementPick', detail: { objectId: 'a', element, ...modifiers } },
      ];

      for (const { field, handler, detail } of cases) {
        const emit = jest.fn();
        (component as any)[field] = { emit };
        const event = { detail, stopPropagation: jest.fn() } as any;

        (component as any)[handler](event);

        expect(event.stopPropagation).toHaveBeenCalled();
        expect(emit).toHaveBeenCalledWith(detail);
      }
    });

    it('forwards the object element methods to the engine', async () => {
      const engineRef = {
        setObjectElementPicking: jest.fn().mockResolvedValue(undefined),
        highlightObjectElements: jest.fn().mockResolvedValue(undefined),
        clearObjectElementHighlights: jest.fn().mockResolvedValue(undefined),
        queryObjectElements: jest.fn().mockResolvedValue([]),
      };
      (component as any).engineRef = engineRef;

      await component.setObjectElementPicking('a', true, { selector: 'button' });
      await component.highlightObjectElements('a', [{ selector: 'p' }]);
      await component.clearObjectElementHighlights();
      await component.queryObjectElements('a', 'p', 2);

      expect(engineRef.setObjectElementPicking).toHaveBeenCalledWith('a', true, { selector: 'button' });
      expect(engineRef.highlightObjectElements).toHaveBeenCalledWith('a', [{ selector: 'p' }]);
      expect(engineRef.clearObjectElementHighlights).toHaveBeenCalledWith(undefined);
      expect(engineRef.queryObjectElements).toHaveBeenCalledWith('a', 'p', 2);
    });

    it('tracks the open titlebar menu', () => {
      const open = { isVisible: true, objectId: 'a', elementId: 'more', section: 'right', anchor: {} as HTMLElement, items: [{ id: 'copy', label: 'Copy' }] };
      const event = (detail: any) => ({ detail, stopPropagation: jest.fn() }) as any;

      const openEvent = event(open);
      component.handleObjectTitlebarMenuStateChange(openEvent);

      expect(openEvent.stopPropagation).toHaveBeenCalled();
      expect(component.objectTitlebarMenuState).toBe(open);

      component.handleObjectTitlebarMenuStateChange(event({ isVisible: false, items: [] }));

      expect(component.objectTitlebarMenuState).toBeUndefined();
    });
  });

  describe('Custom Icons', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('registers initial icons before child components render', () => {
      const svg = '<svg viewBox="0 0 24 24"><path d="M2 2L22 22"/></svg>';
      component.customSvgIcons = { 'editor-initial-icon': svg };

      component.componentWillLoad();

      expect(UpmadeIconRegistry.get('editor-initial-icon')).toBe(svg);
    });

    it('registers and replaces icons supplied after initialization', () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      component.componentWillLoad();
      component.onCustomSvgIconsChange({ 'editor-late-icon': '<svg/>' });
      expect(UpmadeIconRegistry.get('editor-late-icon')).toBe('<svg/>');

      const replacement = '<svg><path d="M1 1L2 2"/></svg>';
      component.onCustomSvgIconsChange({ 'editor-late-icon': replacement });
      expect(UpmadeIconRegistry.get('editor-late-icon')).toBe(replacement);
    });

    it('accepts undefined custom icons without removing existing registry entries', () => {
      component.onCustomSvgIconsChange({ 'editor-retained-icon': '<svg/>' });

      expect(() => component.onCustomSvgIconsChange(undefined)).not.toThrow();
      expect(UpmadeIconRegistry.get('editor-retained-icon')).toBe('<svg/>');
    });

    it('registers upgrade-time inputs before rendering even when the watcher did not run', () => {
      component.componentWillLoad();
      const register = jest.spyOn(UpmadeIconRegistry, 'registerIcons');
      component.customSvgIcons = { 'editor-upgrade-icon': '<svg/>' };

      component.componentWillRender();
      component.componentWillRender();

      expect(UpmadeIconRegistry.get('editor-upgrade-icon')).toBe('<svg/>');
      expect(register).toHaveBeenCalledTimes(1);
    });
  });

  describe('Object Manipulation Methods', () => {
    it('should call getObjectById on engine', async () => {
      await component.getObjectById('123');
      expect(mockEngine.getObjectById).toHaveBeenCalledWith('123');
    });

    it('should call beginSceneBootstrap on engine', async () => {
      await component.beginSceneBootstrap();
      expect(mockEngine.beginSceneBootstrap).toHaveBeenCalledTimes(1);
    });

    it('should call endSceneBootstrap on engine', async () => {
      await component.endSceneBootstrap();
      expect(mockEngine.endSceneBootstrap).toHaveBeenCalledTimes(1);
    });

    it('should call addObject on engine', async () => {
      const obj = { id: '1' } as any;
      await component.addObject(obj);
      expect(mockEngine.addObject).toHaveBeenCalledWith(obj);
    });

    it('should call updateObject on engine', async () => {
      const obj = { id: '1' } as any;
      await component.updateObject(obj, { name: 'test' });
      expect(mockEngine.updateObject).toHaveBeenCalledWith(obj, { name: 'test' });
    });

    it('should call removeObject on engine', async () => {
      const obj = { id: '1' } as any;
      await component.removeObject(obj);
      expect(mockEngine.removeObject).toHaveBeenCalledWith(obj);
    });
  });

  describe('Widgets', () => {
    const widget = { id: 'acme.checklist' } as any;

    it('gives new widgets to the engine at once', () => {
      component.widgets = [widget];
      component.onWidgetsChange();
      expect(mockEngine.widgets).toEqual([widget]);
    });

    describe('insert menus', () => {
      const checklist = { id: 'acme.checklist', title: 'Checklist', description: 'Tasks', icon: 'layoutTemplate', size: { width: 320, height: 400 }, isInsertable: true };
      const poll = { ...checklist, id: 'acme.poll', title: 'Poll', icon: 'data:image/png;base64,AA==' };
      const hidden = { ...checklist, id: 'acme.hidden', isInsertable: false };
      const register = async (...widgets: any[]) => {
        mockEngine.getRegisteredWidgets.mockResolvedValue(widgets);
        component.onWidgetsChange();
        await new Promise(resolve => setTimeout(resolve));
      };
      const chatItems = () => (component as any).getRenderedChatBoxMenuItems().slice(3);

      it('follow the registered widgets, and change only if those look different', async () => {
        await register(checklist);
        const { registeredWidgets } = component;
        expect(registeredWidgets).toEqual([checklist]);
        await register({ ...checklist });
        expect(component.registeredWidgets).toBe(registeredWidgets);

        await register({ ...checklist, title: 'Liste' });
        expect(component.registeredWidgets[0].title).toBe('Liste');
      });

      it('offer one widget in the chat box as it is, several in a list and none not at all', async () => {
        await register(hidden);
        expect(chatItems()).toEqual([]);
        await register(hidden, checklist);
        expect(chatItems()).toMatchObject([{ id: 'acme.checklist', label: 'Checklist', icon: 'layoutTemplate' }]);
        await register(checklist, poll);
        expect(chatItems()).toMatchObject([{ id: 'widgets', children: [{ id: 'acme.checklist' }, { id: 'acme.poll', label: 'Poll', iconSrc: poll.icon }] }]);
      });

      it('add the widget to the middle of the board and select it', async () => {
        const added = { id: 'new' };
        mockEngine.addWidget = jest.fn().mockResolvedValue(added);
        mockEngine.getViewport.mockResolvedValue({ width: 1000, height: 600 });
        mockEngine.screenToWorld.mockImplementation(async (x: number, y: number) => ({ x: x + 10, y }));
        await register(checklist);
        const [item] = chatItems();
        item.action(item, null);
        await new Promise(resolve => setTimeout(resolve));

        expect(mockEngine.addWidget).toHaveBeenCalledWith('acme.checklist', { x: 350, y: 100 });
        expect(mockEngine.selectObjects).toHaveBeenCalledWith([added]);
      });
    });

    describe('context menu', () => {
      const item = (label: string) => component.objectContextMenuItems.filter(candidate => candidate.label === label).pop()!;
      const isVisible = (label: string, objects: any[]) => (item(label).isVisible as any)(null, objects);
      const createWidget = (props: any = {}) => ({
        __class__: 'UpmadeWidgetObject',
        definition: {},
        exports: [{ id: 'txt', title: 'Text' }, { id: 'csv', title: 'Table' }],
        isExporting: false,
        downloadExport: jest.fn(),
        session: { reload: jest.fn() },
        ...props,
      });

      it('exports a single widget', () => {
        const widget = createWidget();
        expect(isVisible('menu.export', [widget])).toBe(true);
        expect(isVisible('menu.export', [widget, widget])).toBe(false);
        expect(isVisible('menu.export', [createWidget({ exports: [] })])).toBe(false);
        expect(isVisible('menu.export', [{ __class__: 'UpmadeShape' }])).toBe(false);

        const children = item('menu.export').getChildren!([widget as any]);
        expect(children).toMatchObject([{ label: 'Text', isDisabled: false }, { label: 'Table', isDisabled: false }]);
        children[1].action!(null as any, [widget as any]);
        expect(widget.downloadExport.mock.calls).toEqual([['csv']]);
        expect(item('menu.export').getChildren!([createWidget({ isExporting: true }) as any])[0].isDisabled).toBe(true);
      });

      it('reloads a single widget that is registered', () => {
        const widget = createWidget();
        expect(isVisible('widget.reload', [widget])).toBe(true);
        expect(isVisible('widget.reload', [createWidget({ definition: undefined })])).toBe(false);
        expect(isVisible('widget.reload', [{ __class__: 'UpmadeShape' }])).toBe(false);
        item('widget.reload').action!(null as any, [widget as any]);
        expect(widget.session.reload).toHaveBeenCalledTimes(1);
      });
    });

    it('accepts widgets before there is an engine', () => {
      component.engineRef = undefined as any;
      component.widgets = [widget];
      expect(() => component.onWidgetsChange()).not.toThrow();
    });

    it('adds, updates, calls and exports widgets on the engine', async () => {
      const file = new File([], 'Checklist.txt');
      const signal = new AbortController().signal;
      Object.assign(mockEngine, {
        addWidget: jest.fn().mockResolvedValue({ id: '1' }),
        updateWidget: jest.fn().mockResolvedValue(undefined),
        callWidget: jest.fn().mockResolvedValue({ added: 1 }),
        exportWidget: jest.fn().mockResolvedValue(file),
      });

      expect(await component.addWidget(widget, { x: 10 })).toEqual({ id: '1' });
      expect(mockEngine.addWidget).toHaveBeenCalledWith(widget, { x: 10 });
      await component.updateWidget('1', { title: 'Trip' });
      expect(mockEngine.updateWidget).toHaveBeenCalledWith('1', { title: 'Trip' });
      expect(await component.callWidget('1', 'add_items', { texts: ['Pack'] }, { signal })).toEqual({ added: 1 });
      expect(mockEngine.callWidget).toHaveBeenCalledWith('1', 'add_items', { texts: ['Pack'] }, { signal });
      expect(await component.exportWidget('1', 'txt')).toBe(file);
      expect(mockEngine.exportWidget).toHaveBeenCalledWith('1', 'txt');
    });
  });

  describe('Workspace Methods', () => {
    it('should store provided workspaces separately from activeWorkspace', () => {
      const workspace = new UpmadeWorkspace({ id: 'workspace-1', name: 'Workspace 1' });
      component.workspaces = [workspace];

      expect(component.workspaces).toEqual([workspace]);
      expect(component.activeWorkspace).toBeUndefined();
    });

    it('should keep public workspaces separate from availableWorkspaces state', () => {
      const providedWorkspace = new UpmadeWorkspace({ id: 'provided-workspace', name: 'Provided Workspace' });
      const availableWorkspace = new UpmadeWorkspace({ id: 'available-workspace', name: 'Available Workspace' });
      const activeWorkspace = new UpmadeWorkspace({ id: 'active-workspace', name: 'Active Workspace' });
      component.workspaces = [providedWorkspace];
      component.availableWorkspaces = [availableWorkspace];
      component.activeWorkspace = activeWorkspace;

      expect(component.workspaces).toEqual([providedWorkspace]);
      expect(component.availableWorkspaces).toEqual([availableWorkspace]);
      expect(component.activeWorkspace).toBe(activeWorkspace);
    });

    it('should call setActiveWorkspace on engine', async () => {
      await component.setActiveWorkspace('ws-1');
      expect(mockEngine.setActiveWorkspace).toHaveBeenCalledWith('ws-1');
    });

    it('should switch the engine when workspace manager selects a workspace', async () => {
      const workspace = new UpmadeWorkspace({ id: 'ws-selected', name: 'Selected Workspace' });
      const event = { stopPropagation: jest.fn(), detail: workspace } as any;

      await component.handleWorkspaceManagerChange(event);

      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
      expect(component.activeWorkspace).toBe(workspace);
      expect(mockEngine.setActiveWorkspace).toHaveBeenCalledWith(workspace.id);
    });

    it('should clear the active workspace when workspace manager emits no workspace', async () => {
      component.activeWorkspace = new UpmadeWorkspace({ id: 'ws-active', name: 'Active Workspace' });
      const event = { stopPropagation: jest.fn(), detail: null } as any;

      await component.handleWorkspaceManagerChange(event);

      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
      expect(component.activeWorkspace).toBeUndefined();
      expect(mockEngine.setActiveWorkspace).not.toHaveBeenCalled();
    });

    it('should call createWorkspace on engine', async () => {
      const ws = { id: '1', name: 'ws' } as any;
      await component.createWorkspace(ws);
      expect(mockEngine.createWorkspace).toHaveBeenCalledWith(ws);
    });

    it('should pass configured workspace seed objects to the engine', async () => {
      const object = { id: 'seed-object' } as UpmadeBaseObject<any>;
      const workspace = new UpmadeWorkspace({ id: 'seeded-workspace', name: 'Seeded Workspace', objects: [object] });

      await component.createWorkspace(workspace);

      expect(mockEngine.createWorkspace).toHaveBeenCalledWith(workspace);
      expect(workspace.objects).toEqual([object]);
    });

    it('should call updateWorkspace on engine', async () => {
      const ws = { id: '1' } as any;
      await component.updateWorkspace(ws);
      expect(mockEngine.updateWorkspace).toHaveBeenCalledWith(ws);
    });

    it('should call deleteWorkspace on engine', async () => {
      const ws = { id: '1' } as any;
      await component.deleteWorkspace(ws);
      expect(mockEngine.deleteWorkspace).toHaveBeenCalledWith(ws);
    });

    it('should call getWorkspaces on engine', async () => {
      await component.getWorkspaces();
      expect(mockEngine.getWorkspaces).toHaveBeenCalled();
    });

    it('should open the workspace manager menu when visible', async () => {
      const open = jest.fn().mockResolvedValue(undefined);
      component.isWorkspaceManagerVisible = true;
      component.workspaceManagerRef = { open } as any;

      await component.openWorkspaceManagerMenu();

      expect(open).toHaveBeenCalledTimes(1);
    });

    it('should not open the workspace manager menu when hidden', async () => {
      const open = jest.fn().mockResolvedValue(undefined);
      component.isWorkspaceManagerVisible = false;
      component.workspaceManagerRef = { open } as any;

      await component.openWorkspaceManagerMenu();

      expect(open).not.toHaveBeenCalled();
    });

    it('should close the workspace manager menu', async () => {
      const close = jest.fn().mockResolvedValue(undefined);
      component.workspaceManagerRef = { close } as any;

      await component.closeWorkspaceManagerMenu();

      expect(close).toHaveBeenCalledTimes(1);
    });
  });

  describe('More Menu Methods', () => {
    it('should open the more menu when visible', async () => {
      const open = jest.fn().mockResolvedValue(undefined);
      component.isMoreMenuVisible = true;
      component.moreMenuRef = { open } as any;

      await component.openMoreMenu();

      expect(open).toHaveBeenCalledTimes(1);
    });

    it('should not open the more menu when hidden', async () => {
      const open = jest.fn().mockResolvedValue(undefined);
      component.isMoreMenuVisible = false;
      component.moreMenuRef = { open } as any;

      await component.openMoreMenu();

      expect(open).not.toHaveBeenCalled();
    });

    it('should close the more menu', async () => {
      const close = jest.fn().mockResolvedValue(undefined);
      component.moreMenuRef = { close } as any;

      await component.closeMoreMenu();

      expect(close).toHaveBeenCalledTimes(1);
    });
  });

  describe('Toolbar/Clipboard Methods', () => {
    it('should call copy on engine', async () => {
      await component.copy();
      expect(mockEngine.copy).toHaveBeenCalled();
    });

    it('should call cut on engine', async () => {
      await component.cut();
      expect(mockEngine.cut).toHaveBeenCalled();
    });

    it('should call paste on engine', async () => {
      await component.paste(10, 20);
      expect(mockEngine.paste).toHaveBeenCalledWith(10, 20);
    });

    it('should call delete on engine', async () => {
      await component.delete();
      expect(mockEngine.delete).toHaveBeenCalled();
    });

    it('should call undo and redo on engine', async () => {
      await component.undo();
      expect(mockEngine.undo).toHaveBeenCalled();

      await component.redo();
      expect(mockEngine.redo).toHaveBeenCalled();
    });
  });

  describe('Viewport and Settings Methods', () => {
    it('should call setViewport on engine', async () => {
      await component.setViewport(0, 0, 2);
      expect(mockEngine.setViewport).toHaveBeenCalledWith(0, 0, 2);
    });

    it('should call getViewport on engine', async () => {
      await component.getViewport();
      expect(mockEngine.getViewport).toHaveBeenCalled();
    });
    
    it('should call panTo on engine', async () => {
      await component.panTo(10, 10);
      expect(mockEngine.panTo).toHaveBeenCalledWith(10, 10);
    });

    it('should call zoomTo on engine', async () => {
      await component.zoomTo(2, 50, 50);
      expect(mockEngine.zoomTo).toHaveBeenCalledWith(2, 50, 50);
    });

    it('should call centerObjects on engine', async () => {
      const objects = [{ id: 'obj-1' }] as unknown as UpmadeBaseObject[];
      await component.centerObjects(objects, false);
      expect(mockEngine.centerObjects).toHaveBeenCalledWith(objects, false);
    });

    it('should call getSelectedObjectSupportedExportFormats on engine', async () => {
      await component.getSelectedObjectSupportedExportFormats();
      expect(mockEngine.getSelectedObjectSupportedExportFormats).toHaveBeenCalledTimes(1);
    });

    it('should call canExportSelectedObjectAs on engine', async () => {
      await component.canExportSelectedObjectAs('png');
      expect(mockEngine.canExportSelectedObjectAs).toHaveBeenCalledWith('png');
    });

    it('should call exportSelectedObject on engine', async () => {
      await component.exportSelectedObject('svg');
      expect(mockEngine.exportSelectedObject).toHaveBeenCalledWith('svg');
    });
  });

  describe('Notification Methods', () => {
    afterEach(() => {
      component.disconnectedCallback();
    });

    it('should trigger notification with provided type', async () => {
      await component.triggerNotification({
        type: 'warning',
        message: 'Heads up',
      });

      expect(component.activeNotification).toEqual(
        expect.objectContaining({
          type: 'warning',
          message: 'Heads up',
        }),
      );
      expect(component.activeNotification?.id).toBeTruthy();
      expect(component.activeNotification?.timestamp).toBeInstanceOf(Date);
    });

    it('should preserve provided id and timestamp when triggering notification', async () => {
      const timestamp = new Date('2026-01-01T00:00:00.000Z');

      await component.triggerNotification({
        id: 'custom-id',
        type: 'error',
        message: 'Something failed',
        timestamp,
      });

      expect(component.activeNotification).toEqual({
        id: 'custom-id',
        type: 'error',
        message: 'Something failed',
        timestamp,
      });
    });

    it('should trigger notification of type info', async () => {
      await component.triggerNotification({
        type: 'info',
        message: 'Everything is up to date.',
      });

      expect(component.activeNotification).toEqual(
        expect.objectContaining({
          type: 'info',
          message: 'Everything is up to date.',
        }),
      );
    });
  });

  describe('Context Menu State Handling', () => {
    it('stores context menu state when menu is visible', () => {
      const event = {
        stopPropagation: jest.fn(),
        detail: {
          isVisible: true,
          isObjectMenu: false,
          items: [{ label: 'menu.copy', action: jest.fn() }],
          objects: [],
          position: { x: 10, y: 20 },
          worldPosition: { x: 100, y: 200 },
        },
      } as any;

      component.handleContextMenuStateChange(event);

      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
      expect(component.contextMenuState).toEqual(event.detail);
    });

    it('clears context menu state when menu is hidden', () => {
      (component as any).contextMenuState = {
        isVisible: true,
        isObjectMenu: false,
        items: [],
        objects: [],
        position: { x: 10, y: 20 },
        worldPosition: { x: 100, y: 200 },
      };

      const event = {
        stopPropagation: jest.fn(),
        detail: {
          isVisible: false,
          isObjectMenu: false,
          items: [],
          objects: [],
          position: { x: 0, y: 0 },
          worldPosition: { x: 0, y: 0 },
        },
      } as any;

      component.handleContextMenuStateChange(event);

      expect(component.contextMenuState).toBeUndefined();
    });

    it('executes context menu item action with emitted world coordinates and objects', async () => {
      const action = jest.fn();
      const objects = [{ id: 'obj-1' }] as any;
      (component as any).contextMenuState = {
        isVisible: true,
        isObjectMenu: true,
        items: [{ label: 'menu.delete', action }],
        objects,
        position: { x: 8, y: 12 },
        worldPosition: { x: 80, y: 120 },
      };

      const hideSpy = jest.spyOn(component, 'hideContextMenu').mockResolvedValue(undefined);

      (component as any).handleContextMenuActionSelected({
        detail: {
          label: 'menu.delete',
          action,
        },
      } as any);

      expect(action).toHaveBeenCalledWith({ x: 80, y: 120 }, objects);
      expect(hideSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Back to content button', () => {
    const viewportEvent = (objects: UpmadeBaseObject<Element>[]) =>
      ({ stopPropagation: jest.fn(), detail: objects }) as unknown as CustomEvent<UpmadeBaseObject<Element>[]>;

    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>(r => (resolve = r));
      return { promise, resolve };
    };

    it('shows the button when nothing is in the viewport but the board has objects', async () => {
      mockEngine.hasObjects.mockResolvedValue(true);
      const event = viewportEvent([]);

      await component.handleObjectsInViewportChange(event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(mockEngine.hasObjects).toHaveBeenCalledTimes(1);
      expect(mockEngine.getAllObjects).not.toHaveBeenCalled();
      expect(component.isBackToContentButtonVisible).toBe(true);
    });

    it('hides the button on an empty board', async () => {
      component.isBackToContentButtonVisible = true;
      mockEngine.hasObjects.mockResolvedValue(false);

      await component.handleObjectsInViewportChange(viewportEvent([]));

      expect(component.isBackToContentButtonVisible).toBe(false);
    });

    it('hides the button while objects are in the viewport, without asking the engine', async () => {
      component.isBackToContentButtonVisible = true;

      await component.handleObjectsInViewportChange(viewportEvent([new UpmadeBaseObject()]));

      expect(component.isBackToContentButtonVisible).toBe(false);
      expect(mockEngine.hasObjects).not.toHaveBeenCalled();
      expect(mockEngine.getAllObjects).not.toHaveBeenCalled();
    });

    it('does not count the selection UI as objects in the viewport', async () => {
      mockEngine.hasObjects.mockResolvedValue(true);
      const selectionGroup = Object.create(UpmadeSelectionGroup.prototype);
      const selectionBox = Object.create(UpmadeSelectionBox.prototype);

      await component.handleObjectsInViewportChange(viewportEvent([selectionGroup, selectionBox]));

      expect(component.isBackToContentButtonVisible).toBe(true);
    });

    it('ignores the answer to an older event that arrives after a newer one', async () => {
      const older = deferred<boolean>();
      const newer = deferred<boolean>();
      mockEngine.hasObjects.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);

      const olderHandled = component.handleObjectsInViewportChange(viewportEvent([]));
      const newerHandled = component.handleObjectsInViewportChange(viewportEvent([]));
      newer.resolve(false);
      await newerHandled;
      expect(component.isBackToContentButtonVisible).toBe(false);

      older.resolve(true);
      await olderHandled;
      expect(component.isBackToContentButtonVisible).toBe(false);
    });

    it('keeps the button hidden when objects came into the viewport before the engine answered', async () => {
      const older = deferred<boolean>();
      mockEngine.hasObjects.mockReturnValueOnce(older.promise);

      const olderHandled = component.handleObjectsInViewportChange(viewportEvent([]));
      await component.handleObjectsInViewportChange(viewportEvent([new UpmadeBaseObject()]));
      older.resolve(true);
      await olderHandled;

      expect(component.isBackToContentButtonVisible).toBe(false);
    });
  });

  describe('Watchers', () => {
    it('should update currentIsPublic when activeWorkspace changes', () => {
      component.isPublicChange = { emit: jest.fn() } as any;
      
      component.activeWorkspace = { id: '1', name: 'ws', isPublic: true } as any;
      
      // Simulate the watcher
      component.onActiveWorkspaceChange();
      
      expect(component.currentIsPublic).toBe(true);
      expect(component.isPublicChange.emit).toHaveBeenCalledWith({ isPublic: true, workspaceId: '1' });
    });

    it('should register custom fonts when the customFonts prop changes', () => {
      const spy = jest.spyOn(UpmadeFontRegistry, 'registerFonts').mockImplementation();
      const customFonts = {
        'editor-lora': {
          family: 'Lora',
          cssFontFamily: "'Lora', serif",
        },
      };

      component.onCustomFontsChange(customFonts);

      expect(spy).toHaveBeenCalledWith(customFonts);
    });

    it('should register custom fonts in componentDidLoad', () => {
      const spy = jest.spyOn(UpmadeFontRegistry, 'registerFonts').mockImplementation();
      const keyboardSpy = jest.spyOn(UpmadeKeyboardHelper, 'onKeyboardVisibleChanged').mockReturnValue(() => {});
      component.customFonts = {
        'editor-inter': {
          family: 'Inter',
          cssFontFamily: "'Inter', sans-serif",
        },
      };

      component.componentDidLoad();

      expect(spy).toHaveBeenCalledWith(component.customFonts);
      keyboardSpy.mockRestore();
    });

    it('should register custom fonts through the public method', async () => {
      const spy = jest.spyOn(UpmadeFontRegistry, 'registerFonts').mockImplementation();
      const runtimeFonts = {
        'editor-space-grotesk': {
          family: 'Space Grotesk',
          cssFontFamily: "'Space Grotesk', sans-serif",
        },
      };

      await component.registerFonts(runtimeFonts);

      expect(spy).toHaveBeenCalledWith(runtimeFonts);
    });

    it('should normalize toolbar entries with default text fonts when availableFonts is missing', () => {
      component.toolbarItems = [
        {
          name: 'text',
          type: 'tool',
          config: {
            color: { light: '#000', dark: '#fff' },
            size: 16,
            fontFamily: 'Arial',
            palette: [],
          } as any,
        } as any,
      ];

      const normalizedToolbar = (component as any).normalizeToolbar(component.toolbarItems);

      const normalizedConfig = normalizedToolbar[0].config;
      expect(normalizedConfig.availableFonts).toEqual(DEFAULT_TEXT_TOOL_AVAILABLE_FONTS);
    });

    it('should preserve explicitly configured text fonts in toolbar entries', () => {
      component.toolbarItems = [
        {
          name: 'text',
          type: 'tool',
          config: {
            color: { light: '#000', dark: '#fff' },
            size: 16,
            fontFamily: 'Lora',
            availableFonts: [
              {
                family: 'Lora',
                cssFontFamily: "'Lora', serif",
              },
            ],
            palette: [],
          } as any,
        } as any,
      ];

      const normalizedToolbar = (component as any).normalizeToolbar(component.toolbarItems);

      const normalizedConfig = normalizedToolbar[0].config;
      expect(normalizedConfig.availableFonts).toEqual([
        {
          family: 'Lora',
          cssFontFamily: "'Lora', serif",
        },
      ]);
    });

    it('should wait for custom fonts before emitting isReady', async () => {
      const deferred = (() => {
        let resolve!: () => void;
        const promise = new Promise<void>(res => {
          resolve = res;
        });
        return { promise, resolve };
      })();

      const customElementsSpy = jest.spyOn(customElements, 'whenDefined').mockResolvedValue(undefined as any);
      const waitForFontsSpy = jest.spyOn(UpmadeFontRegistry, 'waitForFonts').mockReturnValue(deferred.promise);
      const keyboardSpy = jest.spyOn(UpmadeKeyboardHelper, 'onKeyboardVisibleChanged').mockReturnValue(() => {});
      component.isReady = { emit: jest.fn() } as any;
      component.customFonts = {
        'editor-racing': {
          family: 'Racing Sans One',
          cssFontFamily: "'Racing Sans One', sans-serif",
        },
      };
      component.isEngineReady = true;
      component.isToolbarReady = true;
      component.isWorkspaceManagerReady = true;
      component.activeWorkspace = { id: 'workspace-1', name: 'Workspace 1', isPublic: false } as any;

      component.componentDidLoad();

      const readyPromise = component.checkIsReady();

      expect(waitForFontsSpy).toHaveBeenCalledWith(component.customFonts);
      expect(component.isReady.emit).not.toHaveBeenCalled();

      deferred.resolve();
      await readyPromise;

      expect(component.isEditorVisible).toBe(true);
      expect(component.isReady.emit).toHaveBeenCalled();

      customElementsSpy.mockRestore();
      waitForFontsSpy.mockRestore();
      keyboardSpy.mockRestore();
    });

    it('should reconfigure locales on the engine and refresh state when the locales prop changes after init', async () => {
      component.locale = 'en';
      component.localeChange = { emit: jest.fn() } as any;
      mockEngine.getLocale.mockResolvedValue('es');
      mockEngine.getAvailableLocaleOptions.mockResolvedValue([{ code: 'es', label: 'EspaÃ±ol' }]);

      const spanishLocale = { code: 'es', label: 'EspaÃ±ol', terms: {} };
      component.onLocalesChange([spanishLocale]);
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(mockEngine.configureLocales).toHaveBeenCalledWith([spanishLocale]);
      // Auto-selected because 'en' is no longer available once locales replaces the built-ins.
      expect(component.locale).toBe('es');
      expect(component.localeChange.emit).toHaveBeenCalledWith('es');
      expect(component.availableLocaleOptions).toEqual([{ code: 'es', label: 'EspaÃ±ol' }]);
    });
  });

  describe('moreMenuItems share item visibility', () => {
    it('should hide the share item when syncConfig has no providers', async () => {
      component.syncConfig = { providers: [] };
      (component as any).onSyncConfigChange();
      const shareItem = (component as any).resolvedMoreMenuItems.find((item: any) => item.id === 'share');
      expect(typeof shareItem.isVisible).toBe('function');
      await expect(shareItem.isVisible()).resolves.toBe(false);
    });

    it('should hide the share item when syncConfig is undefined', async () => {
      component.syncConfig = undefined;
      (component as any).onSyncConfigChange();
      const shareItem = (component as any).resolvedMoreMenuItems.find((item: any) => item.id === 'share');
      expect(typeof shareItem.isVisible).toBe('function');
      await expect(shareItem.isVisible()).resolves.toBe(false);
    });

    it('should hide the share item when only local providers are configured', async () => {
      const localFactory = {
        type: 'local' as const,
        create: jest.fn(),
      };
      component.syncConfig = { providers: [localFactory] };
      (component as any).onSyncConfigChange();
      const shareItem = (component as any).resolvedMoreMenuItems.find((item: any) => item.id === 'share');
      expect(typeof shareItem.isVisible).toBe('function');
      await expect(shareItem.isVisible()).resolves.toBe(false);
    });

    it('should show the share item when a network provider factory is configured', async () => {
      const networkFactory = {
        type: 'network' as const,
        create: jest.fn(),
      };
      component.syncConfig = { providers: [networkFactory] };
      (component as any).onSyncConfigChange();
      const shareItem = (component as any).resolvedMoreMenuItems.find((item: any) => item.id === 'share');
      expect(typeof shareItem.isVisible).toBe('function');
      await expect(shareItem.isVisible()).resolves.toBe(true);
    });

    it('should use custom moreMenuItems when provided', () => {
      const customItems = [{ id: 'custom', label: 'Custom' }];
      component.moreMenuItems = customItems as any;

      (component as any).onMoreMenuItemsChange();

      expect((component as any).resolvedMoreMenuItems).toStrictEqual(customItems);
    });
  });
});