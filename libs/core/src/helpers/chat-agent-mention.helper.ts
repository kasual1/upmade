import type { UpmadeChatBoxAgentMentionItem } from '../interfaces/chat-box.interface';

/** An `@` the caret is typing a mention after, and what was typed after it. */
export interface UpmadeAgentMentionTrigger {
  /** Index of the `@`. */
  start: number;
  /** The text between the `@` and the caret. */
  query: string;
}

/** Longest query a mention menu follows; a longer one is ordinary text. */
export const UPMADE_AGENT_MENTION_MAX_QUERY_LENGTH = 60;

const WHITESPACE = /\s/;

/** Characters that start a mention: `@`, and the full-width `＠` Japanese and Chinese input methods type. */
const AGENT_MENTION_TRIGGERS = new Set(['@', '\uFF20']);

/**
 * Finds the mention the caret is typing: an `@` (or a full-width `＠`) at the start of the text or after whitespace,
 * followed by the caret on the same line. The query may contain single spaces ("@pomodoro ti"); a space right after
 * the `@`, two spaces in a row, an `@` inside a word (an e-mail address) or an `@` of an existing mention end it.
 */
export function findAgentMentionTrigger(
  text: string,
  caret: number,
): UpmadeAgentMentionTrigger | null {
  if (caret < 1 || caret > text.length) {
    return null;
  }
  const lowest = Math.max(0, caret - UPMADE_AGENT_MENTION_MAX_QUERY_LENGTH - 1);
  for (let index = caret - 1; index >= lowest; index--) {
    const char = text[index];
    if (char === '\n' || char === '\r') {
      return null;
    }
    if (!AGENT_MENTION_TRIGGERS.has(char)) {
      continue;
    }
    if (index > 0 && !WHITESPACE.test(text[index - 1])) {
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
interface UpmadeNormalizedAgentMentionItem {
  source: string;
  label: string;
  words: string[];
  keywords: string[];
}

/** Normalized items, so filtering a long list on every keystroke does not normalize each label again. */
const normalizedItems = new WeakMap<UpmadeChatBoxAgentMentionItem, UpmadeNormalizedAgentMentionItem>();

function getNormalizedItem(item: UpmadeChatBoxAgentMentionItem): UpmadeNormalizedAgentMentionItem {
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
function matchRank(item: UpmadeChatBoxAgentMentionItem, query: string): number | null {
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
export function filterAgentMentionItems<T extends UpmadeChatBoxAgentMentionItem>(items: readonly T[], query: string): T[] {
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

/**
 * Filters a menu of items with children by a query, level by level: first the items without children it matches, best
 * first (see `filterAgentMentionItems`), then the items with children, in their order, either whole when their own
 * label matches or with the children that match. An item with children left without any goes. An empty query keeps
 * every item in its order.
 */
export function filterAgentMentionMenu<T extends UpmadeChatBoxAgentMentionItem>(items: readonly T[], query: string): T[] {
  const normalized = normalize(query);
  if (normalized.trim().length === 0) {
    return [...items];
  }
  const hasChildren = (item: T) => (item.children?.length ?? 0) > 0;
  const leaves = filterAgentMentionItems(items.filter(item => !hasChildren(item)), query);
  const parents = items.filter(hasChildren).flatMap(parent => {
    if (matchRank(parent, normalized) !== null) {
      return [parent];
    }
    const children = filterAgentMentionMenu(parent.children as T[], query);
    return children.length > 0 ? [{ ...parent, children }] : [];
  });
  return [...leaves, ...parents];
}
