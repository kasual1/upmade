import {
  filterMentionItems,
  findMentionTrigger,
  getMentionText,
  isMentionIntact,
  rankMentionCandidates,
  updateMentionsForEdit,
  UPMADE_MENTION_MAX_QUERY_LENGTH,
} from './chat-mention.helper';
import type { UpmadeChatBoxMention, UpmadeChatBoxMentionItem } from '../interfaces/chat-box.interface';

/** A mention of `label` at `start`, as the chat box records it. */
const mention = (id: string, label: string, start: number): UpmadeChatBoxMention => ({ id, label, start, end: start + label.length + 1 });

describe('chat mention helpers', () => {
  describe('findMentionTrigger', () => {
    it('finds an @ at the start of the text and after whitespace', () => {
      expect(findMentionTrigger('@', 1)).toEqual({ start: 0, query: '' });
      expect(findMentionTrigger('make @tim', 9)).toEqual({ start: 5, query: 'tim' });
      expect(findMentionTrigger('line\n@ti', 8)).toEqual({ start: 5, query: 'ti' });
      expect(findMentionTrigger('tab\t@x', 6)).toEqual({ start: 4, query: 'x' });
    });

    it('also starts at a full-width ＠, as Japanese and Chinese input methods type it', () => {
      expect(findMentionTrigger('＠ti', 3)).toEqual({ start: 0, query: 'ti' });
      expect(findMentionTrigger('make ＠', 6)).toEqual({ start: 5, query: '' });
      expect(findMentionTrigger('me＠host', 7)).toBeNull();
    });

    it('follows the caret, not the end of the text', () => {
      expect(findMentionTrigger('make @tim red', 8)).toEqual({ start: 5, query: 'ti' });
      expect(findMentionTrigger('make @tim red', 5)).toBeNull();
    });

    it('ignores an @ inside a word, such as an e-mail address', () => {
      expect(findMentionTrigger('mail me@host', 12)).toBeNull();
    });

    it('keeps single spaces in the query but stops at two, at a leading space and at a line break', () => {
      expect(findMentionTrigger('@pomodoro ti', 12)).toEqual({ start: 0, query: 'pomodoro ti' });
      expect(findMentionTrigger('@pomodoro  ti', 13)).toBeNull();
      expect(findMentionTrigger('@ hello', 7)).toBeNull();
      expect(findMentionTrigger('@pomo\ndoro', 10)).toBeNull();
    });

    it('does not trigger inside or right after an existing mention', () => {
      const mentions = [mention('t', 'Timer', 0)];
      expect(findMentionTrigger('@Timer', 3, mentions)).toBeNull();
      expect(findMentionTrigger('@Timer', 6, mentions)).toBeNull();
      expect(findMentionTrigger('@Timer @s', 9, mentions)).toEqual({ start: 7, query: 's' });
    });

    it('gives up on queries longer than the limit and on carets out of range', () => {
      const long = `@${'a'.repeat(UPMADE_MENTION_MAX_QUERY_LENGTH + 1)}`;
      expect(findMentionTrigger(long, long.length)).toBeNull();
      expect(findMentionTrigger('@a', 0)).toBeNull();
      expect(findMentionTrigger('@a', 5)).toBeNull();
    });
  });

  describe('filterMentionItems', () => {
    const items: UpmadeChatBoxMentionItem[] = [
      { id: 'note', label: 'Meeting notes', keywords: ['Text'] },
      { id: 'timer', label: 'Pomodoro Timer', keywords: ['Embed'] },
      { id: 'shape', label: 'Shape', keywords: ['Shape'] },
      { id: 'tim', label: 'Tim', keywords: ['Text'] },
      { id: 'cafe', label: 'Café menu', keywords: ['Text'] },
    ];
    const ids = (list: UpmadeChatBoxMentionItem[]) => list.map(item => item.id);

    it('returns every item in order for an empty query', () => {
      expect(ids(filterMentionItems(items, ''))).toEqual(['note', 'timer', 'shape', 'tim', 'cafe']);
    });

    it('ranks label prefixes, then word prefixes, then substrings, then keywords', () => {
      expect(ids(filterMentionItems(items, 'tim'))).toEqual(['tim', 'timer']);
      expect(ids(filterMentionItems(items, 'me'))).toEqual(['note', 'cafe', 'timer']);
      expect(ids(filterMentionItems(items, 'text'))).toEqual(['note', 'tim', 'cafe']);
    });

    it('matches across spaces and ignores case and diacritics', () => {
      expect(ids(filterMentionItems(items, 'POMODORO ti'))).toEqual(['timer']);
      expect(ids(filterMentionItems(items, 'cafe'))).toEqual(['cafe']);
      expect(ids(filterMentionItems(items, 'pomodoro  x'))).toEqual([]);
    });

    it('follows a label that changed on the same item', () => {
      const item: UpmadeChatBoxMentionItem = { id: 'x', label: 'Before' };
      expect(ids(filterMentionItems([item], 'bef'))).toEqual(['x']);
      item.label = 'After';
      expect(ids(filterMentionItems([item], 'bef'))).toEqual([]);
      expect(ids(filterMentionItems([item], 'aft'))).toEqual(['x']);
    });

    it('stops matching a one-word label once the query has a trailing space', () => {
      expect(ids(filterMentionItems(items, 'shape '))).toEqual([]);
      expect(ids(filterMentionItems(items, 'pomodoro '))).toEqual(['timer']);
    });
  });

  describe('updateMentionsForEdit', () => {
    const timer = mention('t', 'Timer', 5);
    const text = 'make @Timer red';

    it('keeps mentions before an edit and moves mentions after it', () => {
      expect(updateMentionsForEdit(text, `${text}!`, [timer], text.length + 1)).toEqual([timer]);
      expect(updateMentionsForEdit(text, `now ${text}`, [timer], 4)).toEqual([{ ...timer, start: 9, end: 15 }]);
      expect(updateMentionsForEdit(text, text.slice(1), [timer], 0)).toEqual([{ ...timer, start: 4, end: 10 }]);
    });

    it('keeps a mention when typing right after it or right before its @', () => {
      expect(updateMentionsForEdit(text, 'make @Timers red', [timer], 12)).toEqual([timer]);
      expect(updateMentionsForEdit(text, 'make x@Timer red', [timer], 6)).toEqual([{ ...timer, start: 6, end: 12 }]);
    });

    it('drops a mention that an edit touches inside', () => {
      expect(updateMentionsForEdit(text, 'make @Tiimer red', [timer], 8)).toEqual([]);
      expect(updateMentionsForEdit(text, 'make @Time red', [timer], 10)).toEqual([]);
      expect(updateMentionsForEdit(text, 'make Timer red', [timer], 5)).toEqual([]);
      expect(updateMentionsForEdit(text, 'make it red', [timer], 7)).toEqual([]);
    });

    it('uses the caret to place an edit among repeated letters', () => {
      const ab = mention('a', 'Ab', 0);
      // Typing "b" inside "@Ab" and right after it gives the same text; the caret tells which it was.
      expect(updateMentionsForEdit('@Ab', '@Abb', [ab], 3)).toEqual([]);
      expect(updateMentionsForEdit('@Ab', '@Abb', [ab], 4)).toEqual([ab]);
    });

    it('handles replacements without a caret and several mentions at once', () => {
      const a = mention('a', 'A', 0);
      const b = mention('b', 'B', 5);
      expect(updateMentionsForEdit('@A x @B', '@A yy @B', [a, b])).toEqual([a, { ...b, start: 6, end: 8 }]);
      expect(updateMentionsForEdit('@A x @B', '', [a, b])).toEqual([]);
    });

    it('drops mentions whose text no longer matches, also without an edit', () => {
      expect(updateMentionsForEdit('@Timer', '@Timer', [mention('t', 'Clock', 0)])).toEqual([]);
    });
  });

  describe('isMentionIntact and getMentionText', () => {
    it('checks the exact @label at the mention position', () => {
      expect(getMentionText('Pomodoro Timer')).toBe('@Pomodoro Timer');
      expect(isMentionIntact('x @Pomodoro Timer', mention('t', 'Pomodoro Timer', 2))).toBe(true);
      expect(isMentionIntact('x @Pomodoro Time', mention('t', 'Pomodoro Timer', 2))).toBe(false);
      expect(isMentionIntact('@A', { id: 'a', label: 'A', start: -1, end: 1 })).toBe(false);
    });
  });

  describe('rankMentionCandidates', () => {
    it('puts selected objects first, then those in view, topmost first within each group', () => {
      const objects = [
        { id: 'a', zIndex: 1 },
        { id: 'b', zIndex: 5 },
        { id: 'c', zIndex: 3 },
        { id: 'd', zIndex: 2 },
        { id: 'e', zIndex: 2 },
      ];
      const ranked = rankMentionCandidates(objects, new Set(['c']), new Set(['a', 'd']));
      expect(ranked.map(object => object.id)).toEqual(['c', 'd', 'a', 'b', 'e']);
    });
  });
});
