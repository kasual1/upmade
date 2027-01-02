import type { DevSource } from '../src/dev/protocol.js';
import type { Refusal, Report } from './reports.js';

export type LogLevel = 'error' | 'warning' | 'console' | 'message';

export interface LogEntry {
  time: Date;
  /** Who it is about, e.g. the board. */
  origin: string;
  level: LogLevel;
  title: string;
  detail?: string;
  /** Where an error comes from, once the server has found it. */
  source?: DevSource['lines'];
  /** How often it happened in a row. */
  count: number;
  /** Goes up with every change. */
  revision: number;
}

const MAX_ENTRIES = 500;
/** In characters. */
const MAX_DETAIL = 20_000;
/** More updates than this within a second are more steps than a person wants to undo. */
const MAX_UPDATES = 8;

const PACKAGE_ADVICE = 'Everything a widget runs has to be in its package.';
const FILE_ADVICE = 'Put the file into the package and import it, or get it with fetch() from an approved server.';
const FILES: Record<string, { name: string; advice: string }> = {
  'font-src': { name: 'The font', advice: FILE_ADVICE },
  'frame-src': { name: 'The page', advice: "A widget can't show other pages." },
  'img-src': { name: 'The image', advice: FILE_ADVICE },
  'media-src': { name: 'The sound or video', advice: FILE_ADVICE },
  'script-src-elem': { name: 'The script', advice: PACKAGE_ADVICE },
  'style-src-elem': { name: 'The stylesheet', advice: PACKAGE_ADVICE },
  'worker-src': { name: 'The worker', advice: PACKAGE_ADVICE },
};

/** Explains what a browser refuses to a widget, and what to do instead. */
export function explainRefusal(refusal: Refusal, detail: string, declaredHosts: readonly string[] = []): string {
  switch (refusal) {
    case 'dialog':
      return `${detail} does nothing in a widget. Ask in the widget itself.`;
    case 'window':
      return `A widget can't open windows${detail && `, such as ${detail}`}.`;
    case 'link':
      return `The link to ${detail} doesn't work, because a widget can't open other pages. Show the address as text that can be copied.`;
    case 'form':
      return 'Browsers don\'t submit forms in a widget. Handle the click and the Enter key, and use <button type="button">.';
    case 'connect-src': {
      const host = URL.canParse(detail) ? new URL(detail).host : detail;
      return declaredHosts.includes(host)
        ? `The widget can't reach ${host}, because nothing approves it. Add it to "network" in widget.dev.ts.`
        : `The widget can't reach ${host}. Declare it in "permissions.network" and approve it in widget.dev.ts.`;
    }
    case 'script-src':
      return detail === 'eval'
        ? "eval() and new Function() don't work in a widget."
        : `The script ${detail} can't be loaded. ${PACKAGE_ADVICE}`;
    default: {
      const file = FILES[refusal];
      return file
        ? `${file.name} ${detail} can't be loaded. ${file.advice}`
        : `The browser refused ${detail || 'something'} because of its rule "${refusal}".`;
    }
  }
}

/** Names the place where authors do what the board tells apps to do. `null` if it has nothing to do with widgets. */
export const explainWarning = (text: string): string | null =>
  text.includes('asset storage provider')
    ? null
    : text.replace('[Upmade] ', '').replace(/\nTo .*register the widget as [^]*/, '\nwidget.dev.ts can provide them.');

/** What to do about an error that only happens in widgets. */
export function explainError(message: string): string | undefined {
  return /localStorage|sessionStorage|indexedDB|cookie/i.test(message)
    ? 'A widget has no storage of its own. Keep what everybody shares in widget.data and everything else in variables.'
    : undefined;
}

/** What happened since the page was opened. */
export class Log {
  entries: LogEntry[] = [];
  /** Problems since the log was looked at. */
  unseen = 0;
  private readonly listeners = new Set<() => void>();
  /** The requests that have no answer yet. */
  private readonly open = new Map<string, LogEntry>();
  private updates: number[] = [];
  private hasWarnedOfUpdates = false;

  add(entry: Pick<LogEntry, 'detail' | 'level' | 'origin' | 'title'>): LogEntry {
    const last = this.entries.at(-1);
    const isRepeated =
      last?.title === entry.title &&
      last.origin === entry.origin &&
      (entry.level === 'message' ? entry.title.endsWith('upmade/input') : last.detail === entry.detail);
    if (entry.level === 'error' || entry.level === 'warning') {
      this.unseen++;
    }
    if (isRepeated) {
      this.change(last, { count: last.count + 1, detail: entry.detail, time: new Date() });
      return last;
    }
    const added = { ...entry, count: 1, revision: 0, time: new Date() };
    if (this.entries.length === MAX_ENTRIES) {
      // Messages go first, or many of them would push out the error that explains them.
      const oldest = Math.max(0, this.entries.findIndex(({ level }) => level === 'message'));
      this.entries = this.entries.filter((_, index) => index !== oldest);
    }
    this.entries = [...this.entries, added];
    this.changed();
    return added;
  }

  change(entry: LogEntry, changes: Partial<Pick<LogEntry, 'count' | 'detail' | 'source' | 'time' | 'title'>>): void {
    Object.assign(entry, changes, { revision: entry.revision + 1 });
    this.changed();
  }

  clear(): void {
    this.entries = [];
    this.unseen = 0;
    this.changed();
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  private changed(): void {
    this.listeners.forEach(listener => listener());
  }

  /** The widget was loaded again, so nothing of the last page is answered any more. */
  forgetPage(origin: string): void {
    [...this.open.keys()].filter(key => key.startsWith(origin)).forEach(key => this.open.delete(key));
    this.hasWarnedOfUpdates = false;
  }

  /** Adds a message between a widget and its board. */
  addMessage(origin: string, { direction, text, files }: Extract<Report, { kind: 'message' }>): void {
    const message = JSON.parse(text) as {
      id?: number;
      method?: string;
      params?: { group?: string; history?: boolean };
      result?: { isError?: boolean; message?: string };
      error?: { message: string };
    };
    const { id, method, params, result, error } = message;
    const suffix = files ? ` with ${files === 1 ? 'a file' : `${files} files`}` : '';
    if (method) {
      const arrow = direction === 'sent' ? 'Widget → board' : 'Board → widget';
      const title = `${arrow}: ${method}${suffix}`;
      const entry = this.add({ origin, level: 'message', title, detail: format(params) });
      if (id !== undefined) {
        this.open.set(`${origin} ${direction} ${id}`, entry);
      }
      if (method === 'upmade/data/update' && params?.group === undefined && params?.history !== false) {
        this.countUpdate(origin);
      }
      return;
    }
    const key = `${origin} ${direction === 'sent' ? 'received' : 'sent'} ${id}`;
    const request = this.open.get(key);
    if (!request) {
      return;
    }
    this.open.delete(key);
    const failure = error?.message ?? (result?.isError ? (result.message ?? 'It failed.') : undefined);
    const answer = failure ?? format(result);
    this.change(request, {
      title: `${request.title} (${failure === undefined ? '' : 'refused, '}${Date.now() - request.time.getTime()} ms${suffix})`,
      detail: [request.detail, answer && `Answer: ${answer}`].filter(Boolean).join('\n') || undefined,
    });
  }

  private countUpdate(origin: string): void {
    const now = performance.now();
    this.updates = [...this.updates.filter(time => now - time < 1000), now];
    if (this.updates.length > MAX_UPDATES && !this.hasWarnedOfUpdates) {
      this.hasWarnedOfUpdates = true;
      this.add({
        origin,
        level: 'warning',
        title: `The widget sent ${this.updates.length} updates within a second, and each is a step to undo. Give updates that belong together the same "group".`,
      });
    }
  }
}

function format(value: unknown): string | undefined {
  if (value === undefined || (typeof value === 'object' && value !== null && !Object.keys(value).length)) {
    return undefined;
  }
  const text = JSON.stringify(value, null, 2);
  return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL)}\n… and ${text.length - MAX_DETAIL} characters more` : text;
}
