import {
  filterAgentMentionItems,
  filterAgentMentionMenu,
  findAgentMentionTrigger,
  UPMADE_AGENT_MENTION_MAX_QUERY_LENGTH,
} from './chat-agent-mention.helper';
import type { UpmadeChatBoxAgentMentionItem } from '../interfaces/chat-box.interface';

describe('chat mention helpers', () => {
  describe('findAgentMentionTrigger', () => {
    it('finds an @ at the start of the text and after whitespace', () => {
      expect(findAgentMentionTrigger('@', 1)).toEqual({ start: 0, query: '' });
      expect(findAgentMentionTrigger('make @tim', 9)).toEqual({ start: 5, query: 'tim' });
      expect(findAgentMentionTrigger('line\n@ti', 8)).toEqual({ start: 5, query: 'ti' });
      expect(findAgentMentionTrigger('tab\t@x', 6)).toEqual({ start: 4, query: 'x' });
    });

    it('also starts at a full-width ＠, as Japanese and Chinese input methods type it', () => {
      expect(findAgentMentionTrigger('＠ti', 3)).toEqual({ start: 0, query: 'ti' });
      expect(findAgentMentionTrigger('make ＠', 6)).toEqual({ start: 5, query: '' });
      expect(findAgentMentionTrigger('me＠host', 7)).toBeNull();
    });

    it('follows the caret, not the end of the text', () => {
      expect(findAgentMentionTrigger('make @tim red', 8)).toEqual({ start: 5, query: 'ti' });
      expect(findAgentMentionTrigger('make @tim red', 5)).toBeNull();
    });

    it('ignores an @ inside a word, such as an e-mail address', () => {
      expect(findAgentMentionTrigger('mail me@host', 12)).toBeNull();
    });

    it('keeps single spaces in the query but stops at two, at a leading space and at a line break', () => {
      expect(findAgentMentionTrigger('@pomodoro ti', 12)).toEqual({ start: 0, query: 'pomodoro ti' });
      expect(findAgentMentionTrigger('@pomodoro  ti', 13)).toBeNull();
      expect(findAgentMentionTrigger('@ hello', 7)).toBeNull();
      expect(findAgentMentionTrigger('@pomo\ndoro', 10)).toBeNull();
    });

    it('gives up on queries longer than the limit and on carets out of range', () => {
      const long = `@${'a'.repeat(UPMADE_AGENT_MENTION_MAX_QUERY_LENGTH + 1)}`;
      expect(findAgentMentionTrigger(long, long.length)).toBeNull();
      expect(findAgentMentionTrigger('@a', 0)).toBeNull();
      expect(findAgentMentionTrigger('@a', 5)).toBeNull();
    });
  });

  describe('filterAgentMentionItems', () => {
    const items: UpmadeChatBoxAgentMentionItem[] = [
      { id: 'note', label: 'Meeting notes', keywords: ['Text'] },
      { id: 'timer', label: 'Pomodoro Timer', keywords: ['Embed'] },
      { id: 'shape', label: 'Shape', keywords: ['Shape'] },
      { id: 'tim', label: 'Tim', keywords: ['Text'] },
      { id: 'cafe', label: 'Café menu', keywords: ['Text'] },
    ];
    const ids = (list: UpmadeChatBoxAgentMentionItem[]) => list.map(item => item.id);

    it('returns every item in order for an empty query', () => {
      expect(ids(filterAgentMentionItems(items, ''))).toEqual(['note', 'timer', 'shape', 'tim', 'cafe']);
    });

    it('ranks label prefixes, then word prefixes, then substrings, then keywords', () => {
      expect(ids(filterAgentMentionItems(items, 'tim'))).toEqual(['tim', 'timer']);
      expect(ids(filterAgentMentionItems(items, 'me'))).toEqual(['note', 'cafe', 'timer']);
      expect(ids(filterAgentMentionItems(items, 'text'))).toEqual(['note', 'tim', 'cafe']);
    });

    it('matches across spaces and ignores case and diacritics', () => {
      expect(ids(filterAgentMentionItems(items, 'POMODORO ti'))).toEqual(['timer']);
      expect(ids(filterAgentMentionItems(items, 'cafe'))).toEqual(['cafe']);
      expect(ids(filterAgentMentionItems(items, 'pomodoro  x'))).toEqual([]);
    });

    it('follows a label that changed on the same item', () => {
      const item: UpmadeChatBoxAgentMentionItem = { id: 'x', label: 'Before' };
      expect(ids(filterAgentMentionItems([item], 'bef'))).toEqual(['x']);
      item.label = 'After';
      expect(ids(filterAgentMentionItems([item], 'bef'))).toEqual([]);
      expect(ids(filterAgentMentionItems([item], 'aft'))).toEqual(['x']);
    });

    it('stops matching a one-word label once the query has a trailing space', () => {
      expect(ids(filterAgentMentionItems(items, 'shape '))).toEqual([]);
      expect(ids(filterAgentMentionItems(items, 'pomodoro '))).toEqual(['timer']);
    });
  });

  describe('filterAgentMentionMenu', () => {
    const pink = { id: 'pink', label: 'Pink' };
    const green = { id: 'green', label: 'Green' };
    const newAgent = { id: 'new', label: 'New Agent', children: [pink, green] };
    const grace = { id: 'grace', label: 'Grace' };
    const menu = [newAgent, grace];

    it('keeps every item in its order for an empty query', () => {
      expect(filterAgentMentionMenu(menu, '')).toEqual(menu);
    });

    it('lists matching items first, then entries with children that keep only their matching children', () => {
      expect(filterAgentMentionMenu(menu, 'gr')).toEqual([grace, { ...newAgent, children: [green] }]);
      expect(filterAgentMentionMenu(menu, 'pi')).toEqual([{ ...newAgent, children: [pink] }]);
    });

    it('keeps an entry whose own label matches with all its children, and drops one left without children', () => {
      expect(filterAgentMentionMenu(menu, 'new')).toEqual([newAgent]);
      expect(filterAgentMentionMenu(menu, 'zz')).toEqual([]);
    });
  });
});
