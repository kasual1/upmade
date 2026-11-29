import type { UpmadeChatBoxMention, UpmadeChatBoxMentionItem } from '../interfaces/chat-box.interface';

/** An `@` the caret is typing a mention after, and what was typed after it. */
export interface UpmadeMentionTrigger {
  /** Index of the `@`. */
  start: number;
  /** The text between the `@` and the caret. */
  query: string;
}

/** Longest query a mention menu follows; a longer one is ordinary text. */
export const UPMADE_MENTION_MAX_QUERY_LENGTH = 60;

const WHITESPACE = /\s/;

/** Characters that start a mention: `@`, and the full-width `＠` Japanese and Chinese input methods type. */
const MENTION_TRIGGERS = new Set(['@', '\uFF20']);

/**
 * Finds the mention the caret is typing: an `@` (or a full-width `＠`) at the start of the text or after whitespace,
 * followed by the caret on the same line. The query may contain single spaces ("@pomodoro ti"); a space right after
 * the `@`, two spaces in a row, an `@` inside a word (an e-mail address) or an `@` of an existing mention end it.
 */
export function findMentionTrigger(
  text: string,
  caret: number,
  mentions: readonly UpmadeChatBoxMention[] = [],
): UpmadeMentionTrigger | null {
  if (caret < 1 || caret > text.length) {
    return null;
  }
  const lowest = Math.max(0, caret - UPMADE_MENTION_MAX_QUERY_LENGTH - 1);
  for (let index = caret - 1; index >= lowest; index--) {
    const char = text[index];
    if (char === '\n' || char === '\r') {
      return null;
    }
    if (!MENTION_TRIGGERS.has(char)) {
      continue;
    }
    if (index > 0 && !WHITESPACE.test(text[index - 1])) {
      return null;
    }
    if (mentions.some(mention => index >= mention.start && index < mention.end)) {
      return null;
    }
    const query = text.slice(index + 1, caret);
    if (query.startsWith(' ') || query.includes('  ')) {
      return null;
    }
    return { start: index, query };
  }
  return null;
}

/** Lower case without diacritics, so "zuruck" finds "Zurück". */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase();
}

/** An item's label, label words and keywords, normalized for matching. */
interface UpmadeNormalizedMentionItem {
  source: string;
  label: string;
  words: string[];
  keywords: string[];
}

/** Normalized items, so filtering a long list on every keystroke does not normalize each label again. */
const normalizedItems = new WeakMap<UpmadeChatBoxMentionItem, UpmadeNormalizedMentionItem>();

function getNormalizedItem(item: UpmadeChatBoxMentionItem): UpmadeNormalizedMentionItem {
  const source = `${item.label ?? ''}\u0000${(item.keywords ?? []).join('\u0000')}`;
  let normalized = normalizedItems.get(item);
  // Items are usually rebuilt rather than changed; comparing the source still catches a changed label.
  if (!normalized || normalized.source !== source) {
    const label = normalize(item.label ?? '');
    normalized = { source, label, words: label.split(/\s+/), keywords: (item.keywords ?? []).map(normalize) };
    normalizedItems.set(item, normalized);
  }
  return normalized;
}

/** How well an item matches; lower is better, `null` is no match. */
function matchRank(item: UpmadeChatBoxMentionItem, query: string): number | null {
  const { label, words, keywords } = getNormalizedItem(item);
  if (label.startsWith(query)) {
    return 0;
  }
  const trimmed = query.trimStart();
  if (words.some(word => word.startsWith(trimmed))) {
    return 1;
  }
  if (label.includes(query)) {
    return 2;
  }
  if (keywords.some(keyword => keyword.startsWith(query))) {
    return 3;
  }
  if (keywords.some(keyword => keyword.includes(query))) {
    return 4;
  }
  return null;
}

/**
 * The items a query matches, best matches first: labels that start with the query, then labels with a word that
 * does, then labels that contain it, then keywords. Items that match equally keep their order. An empty query
 * matches every item. Case and diacritics are ignored.
 */
export function filterMentionItems<T extends UpmadeChatBoxMentionItem>(items: readonly T[], query: string): T[] {
  const normalized = normalize(query);
  if (normalized.trim().length === 0) {
    return [...items];
  }
  return items
    .map((item, index) => ({ item, index, rank: matchRank(item, normalized) }))
    .filter((entry): entry is { item: T; index: number; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.item);
}

/** The text of a mention: `@` followed by its label. */
export function getMentionText(label: string): string {
  return `@${label}`;
}

/** Whether a mention still covers exactly its `@label` in the text. */
export function isMentionIntact(text: string, mention: UpmadeChatBoxMention): boolean {
  return mention.start >= 0 && mention.end <= text.length && text.slice(mention.start, mention.end) === getMentionText(mention.label);
}

/** The part of the text an edit replaced: `[start, previousEnd)` in the previous text is `[start, nextEnd)` now. */
interface UpmadeTextChange {
  start: number;
  previousEnd: number;
  nextEnd: number;
}

/**
 * Works out what an edit changed. With the caret after the edit, a plain insertion before the caret or a deletion at
 * it is recognized exactly, so typing inside a word of repeated letters is attributed to the right position.
 * Otherwise the longest common prefix and suffix are used.
 */
function findTextChange(previous: string, next: string, caret?: number): UpmadeTextChange {
  const delta = next.length - previous.length;
  if (caret !== undefined && caret >= 0 && caret <= next.length) {
    if (delta > 0) {
      const start = caret - delta;
      if (start >= 0 && previous.slice(0, start) === next.slice(0, start) && previous.slice(start) === next.slice(caret)) {
        return { start, previousEnd: start, nextEnd: caret };
      }
    } else if (delta < 0) {
      if (previous.slice(0, caret) === next.slice(0, caret) && previous.slice(caret - delta) === next.slice(caret)) {
        return { start: caret, previousEnd: caret - delta, nextEnd: caret };
      }
    }
  }

  const shorter = Math.min(previous.length, next.length);
  let prefix = 0;
  while (prefix < shorter && previous[prefix] === next[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (suffix < shorter - prefix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) {
    suffix++;
  }
  return { start: prefix, previousEnd: previous.length - suffix, nextEnd: next.length - suffix };
}

/**
 * Moves the mentions along with an edit of the text. Mentions before the edit stay, mentions after it move with the
 * text, and a mention the edit touched inside is dropped: editing `@Timer` turns it back into plain text. Text typed
 * right after a mention or right before its `@` leaves it intact. Mentions that no longer match their text are dropped.
 * @param caret - The caret after the edit, when known, to place the edit exactly.
 */
export function updateMentionsForEdit(
  previous: string,
  next: string,
  mentions: readonly UpmadeChatBoxMention[],
  caret?: number,
): UpmadeChatBoxMention[] {
  if (previous === next) {
    return mentions.filter(mention => isMentionIntact(next, mention));
  }
  const change = findTextChange(previous, next, caret);
  const shift = change.nextEnd - change.previousEnd;
  return mentions
    .flatMap(mention => {
      if (mention.end <= change.start) {
        return [mention];
      }
      // Starts where the edit ends (an insertion right before its `@` included): moves with the text.
      if (mention.start >= change.previousEnd) {
        return [{ ...mention, start: mention.start + shift, end: mention.end + shift }];
      }
      return [];
    })
    .filter(mention => isMentionIntact(next, mention));
}

/**
 * Orders mention candidates: selected objects first, then the ones in the viewport, then the rest. Within each
 * group the topmost object comes first; objects on the same layer keep their order.
 */
export function rankMentionCandidates<T extends { id: string; zIndex?: number }>(
  objects: readonly T[],
  selectedIds: ReadonlySet<string>,
  inViewportIds: ReadonlySet<string>,
): T[] {
  const group = (object: T) => (selectedIds.has(object.id) ? 0 : inViewportIds.has(object.id) ? 1 : 2);
  return objects
    .map((object, index) => ({ object, index, group: group(object), zIndex: object.zIndex ?? 0 }))
    .sort((a, b) => a.group - b.group || b.zIndex - a.zIndex || a.index - b.index)
    .map(entry => entry.object);
}
