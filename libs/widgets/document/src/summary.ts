import { sortByOrder } from '@upmade/widget/client';
import { findPageSize, PAGE_SIZE_TITLES } from './layout';
import type { DocumentData, DocumentPage } from './types';

const MAX_PAGES = 4;

/** What the document contains, in a few words for agents. */
export function describeDocument(data: DocumentData): string {
  const pages = sortByOrder(data.pages);
  const described = pages
    .slice(0, MAX_PAGES)
    .map(([id, page], index) => `Page ${index + 1} (${id}): ${describePage(page)}.`);
  const others = pages.length - described.length;
  return [
    `${count(pages.length, 'page')}.`,
    ...described,
    ...(others ? [`And ${count(others, 'more page')}.`] : []),
  ].join(' ');
}

function describePage(page: DocumentPage): string {
  const size = findPageSize(page);
  const kinds = { text: 0, image: 0, line: 0, rect: 0 };
  for (const { kind } of Object.values(page.elements)) {
    kinds[kind]++;
  }
  const contents = [
    ...(kinds.text ? [count(kinds.text, 'text')] : []),
    ...(kinds.image ? [count(kinds.image, 'image')] : []),
    ...(kinds.line + kinds.rect ? [count(kinds.line + kinds.rect, 'shape')] : []),
  ];
  return [
    size ? `${PAGE_SIZE_TITLES[size.name]}${size.landscape ? ' landscape' : ''}` : `${page.width} x ${page.height} mm`,
    ...(page.labels ? [`sheet of ${page.labels.columns} x ${page.labels.rows} labels`] : []),
    contents.join(', ') || 'empty',
  ].join(', ');
}

const count = (amount: number, noun: string) => `${amount} ${noun}${amount === 1 ? '' : 's'}`;
