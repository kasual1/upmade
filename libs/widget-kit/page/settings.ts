import type { Delay } from './network.js';

/** A widget as it was on the board. */
export interface StoredWidget {
  data: object;
  dataVersion: number;
  width: number;
  height: number;
  name?: string;
}

export interface Settings {
  widget?: string;
  theme: 'light' | 'dark';
  locale: string;
  tab: string;
  hasSecondBoard: boolean;
  /** `null` is offline, because JSON has no `Infinity`. */
  delay: Delay | null;
  /** By the id of the widget. */
  widgets: Record<string, StoredWidget>;
}

/** In milliseconds. Data can change with every key. */
const WRITE_DELAY = 500;

const DEFAULTS: Settings = {
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  locale: 'en',
  tab: 'data',
  hasSecondBoard: false,
  delay: 0,
  widgets: {},
};

/** What the page remembers when it is loaded again, apart for every package. */
export class SettingsStore {
  readonly values: Settings;
  private readonly key: string;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(root: string) {
    this.key = `upmade-widget-dev:${root}`;
    this.values = { ...DEFAULTS, ...JSON.parse(sessionStorage.getItem(this.key) ?? '{}') };
    window.addEventListener('pagehide', () => this.write());
  }

  set(changes: Partial<Settings>): void {
    Object.assign(this.values, changes);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.write(), WRITE_DELAY);
  }

  private write(): void {
    try {
      sessionStorage.setItem(this.key, JSON.stringify(this.values));
    } catch {
      // Too much data for the browser. The page works without it.
      sessionStorage.removeItem(this.key);
    }
  }
}
